var capacitorCapacitorUpdater = (function (exports, core) {
    'use strict';

    const USER_CANCELLED_CODE = 'USER_CANCELLED';
    const CANCELLED_PATTERNS = [
        'access_denied',
        'access denied',
        'user_cancelled_authorize',
        'user_cancelled',
        'user cancelled',
        'user canceled',
        'login cancelled',
        'login canceled',
        'popup closed',
        'window was closed',
    ];
    function createUserCancelledError(message) {
        const error = new Error(message);
        error.code = USER_CANCELLED_CODE;
        return error;
    }
    /**
     * Detects cancellation-like messages and marks them with USER_CANCELLED.
     * Falls back to a regular Error when the message doesn't look like a user cancellation.
     */
    function inferUserCancelledError(message) {
        const normalized = message.toLowerCase();
        if (CANCELLED_PATTERNS.some((pattern) => normalized.includes(pattern))) {
            return createUserCancelledError(message);
        }
        return new Error(message);
    }

    class BaseSocialLogin extends core.WebPlugin {
        constructor() {
            super();
        }
        parseJwt(token) {
            const base64Url = token.split('.')[1];
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
            const jsonPayload = decodeURIComponent(atob(base64)
                .split('')
                .map((c) => {
                return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
            })
                .join(''));
            return JSON.parse(jsonPayload);
        }
        async loadScript(src) {
            return new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                script.onload = () => {
                    resolve();
                };
                script.onerror = reject;
                document.body.appendChild(script);
            });
        }
    }
    BaseSocialLogin.OAUTH_STATE_KEY = 'social_login_oauth_pending';

    /**
     * COOP-safe OAuth popup communication bridge.
     *
     * When Cross-Origin-Opener-Policy severs window.opener, postMessage and popup.closed
     * checks fail. This module uses localStorage + storage events and BroadcastChannel
     * as reliable fallbacks that work across same-origin popup windows.
     */
    const OAUTH_STATE_KEY = 'social_login_oauth_pending';
    const OAUTH_POPUP_SESSION_KEY = 'social_login_oauth_popup';
    const OAUTH_RESULT_KEY_PREFIX = 'social_login_oauth_result_';
    const OAUTH_DELIVERED_KEY = 'social_login_oauth_delivered';
    const POPUP_WINDOW_NAMES = new Set([
        'Google Sign In',
        'Authorization',
    ]);
    function getOAuthResultKey(nonce) {
        return `${OAUTH_RESULT_KEY_PREFIX}${nonce}`;
    }
    function getBroadcastChannelName(_provider, nonceOrState) {
        return `google_oauth_${nonceOrState}`;
    }
    function markOAuthPopup(nonce) {
        try {
            sessionStorage.removeItem(OAUTH_DELIVERED_KEY);
            sessionStorage.setItem(OAUTH_POPUP_SESSION_KEY, nonce);
        }
        catch (_a) {
            // sessionStorage may be unavailable in some contexts
        }
    }
    function clearOAuthPopupMarker() {
        try {
            sessionStorage.removeItem(OAUTH_POPUP_SESSION_KEY);
        }
        catch (_a) {
            // ignore
        }
    }
    function isOAuthPopupContext() {
        if (typeof window === 'undefined')
            return false;
        return !!window.opener || POPUP_WINDOW_NAMES.has(window.name) || !!sessionStorage.getItem(OAUTH_POPUP_SESSION_KEY);
    }
    function shouldAutoFinishOAuthRedirect() {
        if (!localStorage.getItem(OAUTH_STATE_KEY))
            return false;
        // Popup only. Same-window redirect (flow: 'redirect') must call handleRedirectCallback().
        return isOAuthPopupContext();
    }
    /**
     * Deliver OAuth result from popup to opener via all available channels.
     */
    function deliverOAuthResult(provider, nonceOrState, message) {
        // Prevent duplicate delivery when both eager handler and plugin constructor run
        try {
            if (sessionStorage.getItem(OAUTH_DELIVERED_KEY))
                return;
            sessionStorage.setItem(OAUTH_DELIVERED_KEY, '1');
        }
        catch (_a) {
            // sessionStorage unavailable
        }
        // postMessage when opener reference is still available
        try {
            if (window.opener) {
                window.opener.postMessage(message, window.location.origin);
            }
        }
        catch (_b) {
            // COOP may block opener access
        }
        // BroadcastChannel works across same-origin windows without opener
        if (nonceOrState) {
            try {
                const channel = new BroadcastChannel(getBroadcastChannelName(provider, nonceOrState));
                channel.postMessage(message);
                channel.close();
            }
            catch (_c) {
                // BroadcastChannel not supported
            }
        }
        // localStorage + storage event is the most COOP-resilient fallback
        if (nonceOrState) {
            try {
                localStorage.setItem(getOAuthResultKey(nonceOrState), JSON.stringify(Object.assign(Object.assign({}, message), { _ts: Date.now() })));
            }
            catch (_d) {
                // localStorage may be full or unavailable
            }
        }
    }
    /**
     * Listen for OAuth results from popup via postMessage, BroadcastChannel, and localStorage.
     * Returns a cleanup function.
     */
    function listenForOAuthResult(provider, nonceOrState, handlers) {
        const resultKey = getOAuthResultKey(nonceOrState);
        const channelName = getBroadcastChannelName(provider, nonceOrState);
        let broadcastChannel = null;
        try {
            broadcastChannel = new BroadcastChannel(channelName);
        }
        catch (_a) {
            // BroadcastChannel not supported
        }
        const processData = (data) => {
            if ((data === null || data === void 0 ? void 0 : data.source) && String(data.source).startsWith('angular'))
                return false;
            if ((data === null || data === void 0 ? void 0 : data.type) === 'oauth-response') {
                handlers.onResponse(data);
                return true;
            }
            if ((data === null || data === void 0 ? void 0 : data.type) === 'oauth-error') {
                handlers.onError(data.error || 'User cancelled the OAuth flow', data.code);
                return true;
            }
            return false;
        };
        const handleMessage = (event) => {
            if (event.origin !== window.location.origin)
                return;
            processData(event.data);
        };
        const handleStorage = (event) => {
            if (event.key !== resultKey || !event.newValue)
                return;
            try {
                const data = JSON.parse(event.newValue);
                localStorage.removeItem(resultKey);
                processData(data);
            }
            catch (_a) {
                // ignore parse errors
            }
        };
        const handleBroadcast = (event) => {
            processData(event.data);
        };
        window.addEventListener('message', handleMessage);
        window.addEventListener('storage', handleStorage);
        if (broadcastChannel) {
            broadcastChannel.onmessage = handleBroadcast;
        }
        // Poll localStorage as fallback when storage event is missed (e.g. same-window writes)
        const pollInterval = window.setInterval(() => {
            try {
                const raw = localStorage.getItem(resultKey);
                if (!raw)
                    return;
                localStorage.removeItem(resultKey);
                const data = JSON.parse(raw);
                processData(data);
            }
            catch (_a) {
                // ignore
            }
        }, 300);
        return () => {
            window.removeEventListener('message', handleMessage);
            window.removeEventListener('storage', handleStorage);
            clearInterval(pollInterval);
            if (broadcastChannel) {
                broadcastChannel.close();
            }
            try {
                localStorage.removeItem(resultKey);
            }
            catch (_a) {
                // ignore
            }
        };
    }

    const GOOGLE_OFFLINE_REFRESH_MESSAGE$1 = "Google refresh() is not available when using offline mode. Offline mode only returns serverAuthCode for backend token exchange. Send serverAuthCode to your backend and refresh tokens there, or switch google.mode to 'online' for client-side refresh.";
    class GoogleSocialLogin extends BaseSocialLogin {
        constructor() {
            super(...arguments);
            this.clientId = null;
            this.loginType = 'online';
            this.GOOGLE_TOKEN_REQUEST_URL = 'https://www.googleapis.com/oauth2/v3/tokeninfo';
            this.GOOGLE_STATE_KEY = 'capgo_social_login_google_state';
        }
        async initialize(clientId, mode, hostedDomain, redirectUrl) {
            this.clientId = clientId;
            if (mode) {
                this.loginType = mode;
            }
            this.hostedDomain = hostedDomain;
            this.redirectUrl = redirectUrl;
        }
        async login(options) {
            if (!this.clientId) {
                throw new Error('Google Client ID not set. Call initialize() first.');
            }
            let scopes = options.scopes || [];
            if (scopes.length > 0) {
                // If scopes are provided, directly use the traditional OAuth flow
                if (!scopes.includes('https://www.googleapis.com/auth/userinfo.email')) {
                    scopes.push('https://www.googleapis.com/auth/userinfo.email');
                }
                if (!scopes.includes('https://www.googleapis.com/auth/userinfo.profile')) {
                    scopes.push('https://www.googleapis.com/auth/userinfo.profile');
                }
                if (!scopes.includes('openid')) {
                    scopes.push('openid');
                }
            }
            else {
                scopes = [
                    'https://www.googleapis.com/auth/userinfo.email',
                    'https://www.googleapis.com/auth/userinfo.profile',
                    'openid',
                ];
            }
            const nonce = options.nonce || Math.random().toString(36).substring(2);
            // If scopes are provided, directly use the traditional OAuth flow
            return this.traditionalOAuth({
                scopes,
                nonce,
                hostedDomain: this.hostedDomain,
                prompt: options.prompt,
            });
        }
        async logout() {
            if (this.loginType === 'offline') {
                return Promise.reject("Offline login doesn't store tokens. logout is not available");
            }
            const state = this.getGoogleState();
            if (!state)
                return;
            await this.rawLogoutGoogle(state.accessToken);
        }
        async isLoggedIn() {
            if (this.loginType === 'offline') {
                return Promise.reject("Offline login doesn't store tokens. isLoggedIn is not available");
            }
            const state = this.getGoogleState();
            if (!state)
                return { isLoggedIn: false };
            try {
                const isValidAccessToken = await this.accessTokenIsValid(state.accessToken);
                const isValidIdToken = this.idTokenValid(state.idToken);
                if (isValidAccessToken && isValidIdToken) {
                    return { isLoggedIn: true };
                }
                else {
                    try {
                        await this.rawLogoutGoogle(state.accessToken, false);
                    }
                    catch (e) {
                        console.error('Access token is not valid, but cannot logout', e);
                    }
                    return { isLoggedIn: false };
                }
            }
            catch (e) {
                return Promise.reject(e);
            }
        }
        async getAuthorizationCode() {
            if (this.loginType === 'offline') {
                return Promise.reject("Offline login doesn't store tokens. getAuthorizationCode is not available");
            }
            const state = this.getGoogleState();
            if (!state)
                throw new Error('No Google authorization code available');
            try {
                const isValidAccessToken = await this.accessTokenIsValid(state.accessToken);
                const isValidIdToken = this.idTokenValid(state.idToken);
                if (isValidAccessToken && isValidIdToken) {
                    return { accessToken: state.accessToken, jwt: state.idToken };
                }
                else {
                    try {
                        await this.rawLogoutGoogle(state.accessToken, false);
                    }
                    catch (e) {
                        console.error('Access token is not valid, but cannot logout', e);
                    }
                    throw new Error('No Google authorization code available');
                }
            }
            catch (e) {
                return Promise.reject(e);
            }
        }
        async refresh() {
            if (this.loginType === 'offline') {
                console.warn(`[SocialLogin] ${GOOGLE_OFFLINE_REFRESH_MESSAGE$1}`);
                return Promise.reject(new Error(GOOGLE_OFFLINE_REFRESH_MESSAGE$1));
            }
            return Promise.reject(new Error('Google refresh is not implemented on web. Use login() again to obtain a new token.'));
        }
        handleOAuthRedirect(url) {
            const paramsRaw = url.searchParams;
            // Check for errors in search params first (for offline mode)
            const errorInParams = paramsRaw.get('error');
            if (errorInParams) {
                localStorage.removeItem(BaseSocialLogin.OAUTH_STATE_KEY);
                const errorDescription = paramsRaw.get('error_description') || errorInParams;
                return { error: errorDescription };
            }
            const code = paramsRaw.get('code');
            if (code && paramsRaw.has('scope')) {
                return {
                    provider: 'google',
                    result: {
                        serverAuthCode: code,
                        responseType: 'offline',
                    },
                };
            }
            const hash = url.hash.substring(1);
            if (!hash)
                return null;
            const params = new URLSearchParams(hash);
            // Check for error cases in hash (e.g., user cancelled)
            const error = params.get('error');
            if (error) {
                localStorage.removeItem(BaseSocialLogin.OAUTH_STATE_KEY);
                const errorDescription = params.get('error_description') || error;
                return { error: errorDescription };
            }
            const accessToken = params.get('access_token');
            const idToken = params.get('id_token');
            if (accessToken && idToken) {
                localStorage.removeItem(BaseSocialLogin.OAUTH_STATE_KEY);
                const profile = this.parseJwt(idToken);
                return {
                    provider: 'google',
                    result: {
                        accessToken: {
                            token: accessToken,
                        },
                        idToken,
                        profile: {
                            email: profile.email || null,
                            familyName: profile.family_name || null,
                            givenName: profile.given_name || null,
                            id: profile.sub || null,
                            name: profile.name || null,
                            imageUrl: profile.picture || null,
                        },
                        responseType: 'online',
                    },
                };
            }
            return null;
        }
        async accessTokenIsValid(accessToken) {
            const url = `${this.GOOGLE_TOKEN_REQUEST_URL}?access_token=${encodeURIComponent(accessToken)}`;
            try {
                // Make the GET request using fetch
                const response = await fetch(url);
                // Check if the response is successful
                if (!response.ok) {
                    console.log(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response not successful. Status code: ${response.status}. Assuming that the token is not valid`);
                    return false;
                }
                // Get the response body as text
                const responseBody = await response.text();
                if (!responseBody) {
                    console.error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response body is null`);
                    throw new Error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response body is null`);
                }
                // Parse the response body as JSON
                let jsonObject;
                try {
                    jsonObject = JSON.parse(responseBody);
                }
                catch (e) {
                    console.error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response body is not valid JSON. Error: ${e}`);
                    throw new Error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response body is not valid JSON. Error: ${e}`, { cause: e });
                }
                // Extract the 'expires_in' field
                const expiresInStr = jsonObject['expires_in'];
                if (expiresInStr === undefined || expiresInStr === null) {
                    console.error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response JSON does not include 'expires_in'.`);
                    throw new Error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. Response JSON does not include 'expires_in'.`);
                }
                // Parse 'expires_in' as an integer
                let expiresInInt;
                try {
                    expiresInInt = parseInt(expiresInStr, 10);
                    if (isNaN(expiresInInt)) {
                        throw new Error(`'expires_in' is not a valid integer`);
                    }
                }
                catch (e) {
                    console.error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. 'expires_in': ${expiresInStr} is not a valid integer. Error: ${e}`);
                    throw new Error(`Invalid response from ${this.GOOGLE_TOKEN_REQUEST_URL}. 'expires_in': ${expiresInStr} is not a valid integer. Error: ${e}`, { cause: e });
                }
                // Determine if the access token is valid based on 'expires_in'
                return expiresInInt > 5;
            }
            catch (error) {
                console.error(error);
                throw error;
            }
        }
        idTokenValid(idToken) {
            try {
                const parsed = this.parseJwt(idToken);
                const currentTime = Math.ceil(Date.now() / 1000) + 5; // Convert current time to seconds since epoch
                return parsed.exp && currentTime < parsed.exp;
            }
            catch (_a) {
                return false;
            }
        }
        async rawLogoutGoogle(accessToken, tokenValid = null) {
            if (tokenValid === null) {
                tokenValid = await this.accessTokenIsValid(accessToken);
            }
            if (tokenValid === true) {
                try {
                    await fetch(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(accessToken)}`);
                    this.clearStateGoogle();
                }
                catch (_a) {
                    // ignore
                }
                return;
            }
            else {
                this.clearStateGoogle();
                return;
            }
        }
        persistStateGoogle(accessToken, idToken) {
            try {
                window.localStorage.setItem(this.GOOGLE_STATE_KEY, JSON.stringify({ accessToken, idToken }));
            }
            catch (e) {
                console.error('Cannot persist state google', e);
            }
        }
        clearStateGoogle() {
            try {
                window.localStorage.removeItem(this.GOOGLE_STATE_KEY);
            }
            catch (e) {
                console.error('Cannot clear state google', e);
            }
        }
        getGoogleState() {
            try {
                const state = window.localStorage.getItem(this.GOOGLE_STATE_KEY);
                if (!state)
                    return null;
                const { accessToken, idToken } = JSON.parse(state);
                return { accessToken, idToken };
            }
            catch (e) {
                console.error('Cannot get state google', e);
                return null;
            }
        }
        async traditionalOAuth({ scopes, hostedDomain, nonce, prompt, }) {
            var _a;
            const uniqueScopes = [...new Set([...(scopes || []), 'openid'])];
            const params = new URLSearchParams(Object.assign(Object.assign({ client_id: (_a = this.clientId) !== null && _a !== void 0 ? _a : '', redirect_uri: this.redirectUrl || window.location.origin + window.location.pathname, response_type: this.loginType === 'offline' ? 'code' : 'token id_token', scope: uniqueScopes.join(' ') }, (nonce && { nonce })), { include_granted_scopes: 'true', state: 'popup' }));
            if (hostedDomain !== undefined) {
                params.append('hd', hostedDomain);
            }
            if (prompt !== undefined) {
                params.append('prompt', prompt);
            }
            const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
            const width = 500;
            const height = 600;
            const left = window.screenX + (window.outerWidth - width) / 2;
            const top = window.screenY + (window.outerHeight - height) / 2;
            localStorage.setItem(BaseSocialLogin.OAUTH_STATE_KEY, JSON.stringify({ provider: 'google', loginType: this.loginType, nonce }));
            markOAuthPopup(nonce);
            const popup = window.open(url, 'Google Sign In', `width=${width},height=${height},left=${left},top=${top},popup=1`);
            let popupClosedInterval;
            let timeoutHandle;
            let removeOAuthListener = null;
            // This may never return...
            return new Promise((resolve, reject) => {
                if (!popup) {
                    reject(new Error('Failed to open popup'));
                    return;
                }
                let settled = false;
                let coopErrorDetected = false;
                const cleanup = (shouldClose = false) => {
                    clearInterval(popupClosedInterval);
                    clearTimeout(timeoutHandle);
                    if (removeOAuthListener) {
                        removeOAuthListener();
                        removeOAuthListener = null;
                    }
                    if (shouldClose) {
                        try {
                            popup.close();
                        }
                        catch (_a) {
                            // Ignore cross-origin errors when closing the popup
                        }
                    }
                };
                const settle = (shouldClose, action) => {
                    if (settled)
                        return;
                    settled = true;
                    cleanup(shouldClose);
                    action();
                };
                const processOAuthResponse = (data) => {
                    if (this.loginType === 'online') {
                        const { accessToken, idToken } = data;
                        if (accessToken && idToken) {
                            const profile = this.parseJwt(idToken);
                            this.persistStateGoogle(accessToken.token, idToken);
                            settle(true, () => {
                                resolve({
                                    provider: 'google',
                                    result: {
                                        accessToken: {
                                            token: accessToken.token,
                                        },
                                        idToken,
                                        profile: {
                                            email: profile.email || null,
                                            familyName: profile.family_name || null,
                                            givenName: profile.given_name || null,
                                            id: profile.sub || null,
                                            name: profile.name || null,
                                            imageUrl: profile.picture || null,
                                        },
                                        responseType: 'online',
                                    },
                                });
                            });
                        }
                        else {
                            settle(true, () => {
                                reject(new Error('Invalid OAuth response: missing accessToken or idToken'));
                            });
                        }
                    }
                    else {
                        const { serverAuthCode } = data;
                        if (!serverAuthCode) {
                            settle(true, () => {
                                reject(new Error('Invalid OAuth response: missing serverAuthCode'));
                            });
                            return;
                        }
                        settle(true, () => {
                            resolve({
                                provider: 'google',
                                result: {
                                    responseType: 'offline',
                                    serverAuthCode,
                                },
                            });
                        });
                    }
                };
                // COOP-safe listener: postMessage + BroadcastChannel + localStorage storage events
                removeOAuthListener = listenForOAuthResult('google', nonce, {
                    onResponse: processOAuthResponse,
                    onError: (errorMessage) => {
                        settle(true, () => {
                            reject(inferUserCancelledError(errorMessage));
                        });
                    },
                });
                // Timeout after 5 minutes
                timeoutHandle = setTimeout(() => {
                    settle(true, () => {
                        reject(new Error('OAuth timeout'));
                    });
                }, 300000);
                popupClosedInterval = setInterval(() => {
                    if (coopErrorDetected)
                        return;
                    try {
                        if (popup.closed) {
                            settle(false, () => {
                                reject(createUserCancelledError('Popup closed'));
                            });
                        }
                    }
                    catch (_a) {
                        // COOP blocks popup.closed while on third-party origin — stop polling, rely on bridge
                        coopErrorDetected = true;
                    }
                }, 1000);
            });
        }
    }

    async function parseRedirectResult() {
        var _a;
        const url = new URL(window.location.href);
        const stateRaw = localStorage.getItem(OAUTH_STATE_KEY);
        let provider = null;
        let state;
        let nonce;
        if (stateRaw) {
            try {
                const parsed = JSON.parse(stateRaw);
                provider = (_a = parsed.provider) !== null && _a !== void 0 ? _a : null;
                state = parsed.state;
                nonce = parsed.nonce;
            }
            catch (_b) {
                provider = stateRaw === 'true' ? 'google' : null;
            }
        }
        const googleProvider = new GoogleSocialLogin();
        let result;
        switch (provider) {
            case 'google':
            default:
                result = googleProvider.handleOAuthRedirect(url);
                break;
        }
        return { provider, state, nonce, result };
    }
    function buildOAuthMessage(parsed) {
        const { result } = parsed;
        if (!result)
            return null;
        if ('error' in result) {
            const error = inferUserCancelledError(result.error);
            return Object.assign({ type: 'oauth-error', provider: parsed.provider, error: error.message }, (error.code ? { code: error.code } : null));
        }
        return Object.assign({ type: 'oauth-response', provider: result.provider }, result.result);
    }
    async function finishOAuthRedirectInPopup() {
        var _a, _b, _c, _d, _e;
        const parsed = await parseRedirectResult();
        const nonceOrState = (_a = parsed.nonce) !== null && _a !== void 0 ? _a : parsed.state;
        const message = buildOAuthMessage(parsed);
        if (!message) {
            // OAuth params may not be ready yet (SPA router). Retry briefly.
            if (shouldAutoFinishOAuthRedirect()) {
                await new Promise((resolve) => setTimeout(resolve, 100));
                const retryParsed = await parseRedirectResult();
                const retryMessage = buildOAuthMessage(retryParsed);
                if (retryMessage) {
                    deliverOAuthResult((_b = retryParsed.provider) !== null && _b !== void 0 ? _b : 'google', (_c = retryParsed.nonce) !== null && _c !== void 0 ? _c : retryParsed.state, retryMessage);
                }
                else {
                    deliverOAuthResult((_d = parsed.provider) !== null && _d !== void 0 ? _d : 'google', nonceOrState, {
                        type: 'oauth-error',
                        provider: parsed.provider,
                        error: 'OAuth redirect did not contain expected parameters.',
                    });
                }
            }
        }
        else {
            deliverOAuthResult((_e = parsed.provider) !== null && _e !== void 0 ? _e : 'google', nonceOrState, message);
        }
        clearOAuthPopupMarker();
        try {
            window.close();
        }
        catch (_f) {
            // Popup may not be allowed to close itself in some contexts
        }
    }
    function onHashChange() {
        if (!shouldAutoFinishOAuthRedirect())
            return;
        void finishOAuthRedirectInPopup();
    }
    function initOAuthPopupRedirectHandler() {
        if (typeof window === 'undefined')
            return;
        if (shouldAutoFinishOAuthRedirect()) {
            void finishOAuthRedirectInPopup();
        }
        // SPA routers may apply the OAuth hash after initial load
        window.addEventListener('hashchange', onHashChange);
    }
    // Auto-run on import so popup windows finish OAuth even before plugin lazy-load
    initOAuthPopupRedirectHandler();

    const GOOGLE_OFFLINE_REFRESH_MESSAGE = "Google refresh() is not available when using offline mode. Offline mode only returns serverAuthCode for backend token exchange. Send serverAuthCode to your backend and refresh tokens there, or switch google.mode to 'online' for client-side refresh.";
    const rawSocialLogin = core.registerPlugin('SocialLogin', {
        web: () => Promise.resolve().then(function () { return web; }).then((m) => new m.SocialLoginWeb()),
    });
    class SocialLoginClient {
        normalizeInitializeOptions(options) {
            let next = options;
            return next;
        }
        constructor() {
            this.initialize = this.initialize.bind(this);
            this.refresh = this.refresh.bind(this);
        }
        async initialize(options) {
            const normalized = this.normalizeInitializeOptions(options);
            await rawSocialLogin.initialize(normalized);
            this.initializeOptions = normalized;
        }
        async login(options) {
            return rawSocialLogin.login(options);
        }
        async logout(options) {
            return rawSocialLogin.logout(options);
        }
        async isLoggedIn(options) {
            return rawSocialLogin.isLoggedIn(options);
        }
        async getAuthorizationCode(options) {
            return rawSocialLogin.getAuthorizationCode(options);
        }
        async refresh(options) {
            var _a, _b;
            if (options.provider === 'google' && ((_b = (_a = this.initializeOptions) === null || _a === void 0 ? void 0 : _a.google) === null || _b === void 0 ? void 0 : _b.mode) === 'offline') {
                console.warn(`[SocialLogin] ${GOOGLE_OFFLINE_REFRESH_MESSAGE}`);
            }
            return rawSocialLogin.refresh(options);
        }
        async handleRedirectCallback() {
            const result = await rawSocialLogin.handleRedirectCallback();
            return result;
        }
        async decodeIdToken(options) {
            return rawSocialLogin.decodeIdToken(options);
        }
        async getAccessTokenExpirationDate(options) {
            return rawSocialLogin.getAccessTokenExpirationDate(options);
        }
        async isAccessTokenAvailable(options) {
            return rawSocialLogin.isAccessTokenAvailable(options);
        }
        async isAccessTokenExpired(options) {
            return rawSocialLogin.isAccessTokenExpired(options);
        }
        async isRefreshTokenAvailable(options) {
            return rawSocialLogin.isRefreshTokenAvailable(options);
        }
        async providerSpecificCall(options) {
            return rawSocialLogin.providerSpecificCall(options);
        }
        async getPluginVersion() {
            return rawSocialLogin.getPluginVersion();
        }
        async openSecureWindow(options) {
            return rawSocialLogin.openSecureWindow(options);
        }
        async openAuthSession(options) {
            return rawSocialLogin.openAuthSession(options);
        }
    }
    const SocialLoginBase = rawSocialLogin;
    const SocialLogin = new SocialLoginClient();

    class AppleSocialLogin extends BaseSocialLogin {
        constructor() {
            super(...arguments);
            this.clientId = null;
            this.redirectUrl = null;
            this.scriptLoaded = false;
            this.scriptUrl = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';
            this.useProperTokenExchange = false;
        }
        async initialize(clientId, redirectUrl, useProperTokenExchange = false) {
            this.clientId = clientId;
            this.redirectUrl = redirectUrl || null;
            this.useProperTokenExchange = useProperTokenExchange;
            if (clientId) {
                await this.loadAppleScript();
            }
        }
        async login(options) {
            if (!this.clientId) {
                throw new Error('Apple Client ID not set. Call initialize() first.');
            }
            if (!this.scriptLoaded) {
                throw new Error('Apple Sign-In script not loaded.');
            }
            return new Promise((resolve, reject) => {
                var _a, _b;
                AppleID.auth.init({
                    clientId: (_a = this.clientId) !== null && _a !== void 0 ? _a : '',
                    scope: ((_b = options.scopes) === null || _b === void 0 ? void 0 : _b.join(' ')) || 'name email',
                    redirectURI: this.redirectUrl || window.location.href,
                    state: options.state,
                    nonce: options.nonce,
                    usePopup: true,
                });
                AppleID.auth
                    .signIn()
                    .then((res) => {
                    var _a, _b, _c, _d, _e;
                    let accessToken;
                    if (this.useProperTokenExchange) {
                        // When using proper token exchange, the authorization code should be exchanged
                        // for a proper access token on the backend. For now, we set accessToken to null
                        // and provide the authorization code in a separate field for backend processing.
                        accessToken = null;
                    }
                    else {
                        // Legacy behavior: use authorization code as access token for backward compatibility
                        accessToken = {
                            token: res.authorization.code || '',
                        };
                    }
                    const result = Object.assign({ profile: {
                            user: res.user || '',
                            email: ((_a = res.user) === null || _a === void 0 ? void 0 : _a.email) || null,
                            givenName: ((_c = (_b = res.user) === null || _b === void 0 ? void 0 : _b.name) === null || _c === void 0 ? void 0 : _c.firstName) || null,
                            familyName: ((_e = (_d = res.user) === null || _d === void 0 ? void 0 : _d.name) === null || _e === void 0 ? void 0 : _e.lastName) || null,
                        }, accessToken: accessToken, idToken: res.authorization.id_token || null }, (this.useProperTokenExchange && { authorizationCode: res.authorization.code }));
                    resolve({ provider: 'apple', result });
                })
                    .catch((error) => {
                    var _a, _b, _c;
                    const message = (_c = (_b = (_a = error === null || error === void 0 ? void 0 : error.message) !== null && _a !== void 0 ? _a : error === null || error === void 0 ? void 0 : error.localizedDescription) !== null && _b !== void 0 ? _b : error === null || error === void 0 ? void 0 : error.error) !== null && _c !== void 0 ? _c : 'Apple login failed';
                    reject(inferUserCancelledError(message));
                });
            });
        }
        async logout() {
            // Apple doesn't provide a logout method for web
            console.log('Apple logout: Session should be managed on the client side');
        }
        async isLoggedIn() {
            // Apple doesn't provide a method to check login status on web
            console.log('Apple login status should be managed on the client side');
            return { isLoggedIn: false };
        }
        async getAuthorizationCode() {
            // Apple authorization code should be obtained during login
            console.log('Apple authorization code should be stored during login');
            throw new Error('Apple authorization code not available');
        }
        async refresh() {
            // Apple doesn't provide a refresh method for web
            console.log('Apple refresh not available on web');
        }
        async loadAppleScript() {
            if (this.scriptLoaded)
                return;
            return this.loadScript(this.scriptUrl).then(() => {
                this.scriptLoaded = true;
            });
        }
    }

    /** Grace period before treating popup.closed as user cancellation (COOP can sever opener early). */
    const POPUP_CLOSED_CANCEL_GRACE_MS = 2500;
    function nextPopupClosePollState(closed, state, nowMs, graceMs = POPUP_CLOSED_CANCEL_GRACE_MS) {
        if (!closed) {
            return { state: { graceStartedAtMs: null }, shouldCancel: false };
        }
        if (state.graceStartedAtMs == null) {
            return { state: { graceStartedAtMs: nowMs }, shouldCancel: false };
        }
        if (nowMs - state.graceStartedAtMs >= graceMs) {
            return { state, shouldCancel: true };
        }
        return { state, shouldCancel: false };
    }

    class SocialLoginWeb extends core.WebPlugin {
        constructor() {
            super();
            this.webAuthPopupInProgress = false;
            this.googleProvider = new GoogleSocialLogin();
            this.appleProvider = new AppleSocialLogin();
            // Auto-finish OAuth redirects only when running inside a popup window.
            // For redirect-based flows (full page navigation), the app should call `handleRedirectCallback()` explicitly.
            // Note: oauth-popup-redirect.ts also handles this eagerly on package import for COOP-safe popup completion.
            if (shouldAutoFinishOAuthRedirect()) {
                this.finishOAuthRedirectInPopup().catch((error) => {
                    console.error('Failed to finish OAuth redirect', error);
                    try {
                        window.close();
                    }
                    catch (_a) {
                        // ignore
                    }
                });
            }
        }
        async parseRedirectResult() {
            var _a;
            const url = new URL(window.location.href);
            const stateRaw = localStorage.getItem(SocialLoginWeb.OAUTH_STATE_KEY);
            let provider = null;
            let state;
            let nonce;
            if (stateRaw) {
                try {
                    const parsed = JSON.parse(stateRaw);
                    provider = (_a = parsed.provider) !== null && _a !== void 0 ? _a : null;
                    state = parsed.state;
                    nonce = parsed.nonce;
                }
                catch (_b) {
                    provider = stateRaw === 'true' ? 'google' : null;
                }
            }
            let result;
            switch (provider) {
                case 'google':
                default:
                    result = this.googleProvider.handleOAuthRedirect(url);
                    break;
            }
            return { provider, state, nonce, result };
        }
        async finishOAuthRedirectInPopup() {
            var _a, _b, _c;
            const parsed = await this.parseRedirectResult();
            const nonceOrState = (_a = parsed.nonce) !== null && _a !== void 0 ? _a : parsed.state;
            let message;
            if (!parsed.result) {
                message = {
                    type: 'oauth-error',
                    provider: parsed.provider,
                    error: 'OAuth redirect did not contain expected parameters.',
                };
            }
            else if ('error' in parsed.result) {
                const resolvedProvider = (_b = parsed.provider) !== null && _b !== void 0 ? _b : null;
                const error = inferUserCancelledError(parsed.result.error);
                message = Object.assign({ type: 'oauth-error', provider: resolvedProvider, error: error.message }, (error.code ? { code: error.code } : null));
            }
            else {
                message = Object.assign({ type: 'oauth-response', provider: parsed.result.provider }, parsed.result.result);
            }
            deliverOAuthResult((_c = parsed.provider) !== null && _c !== void 0 ? _c : 'google', nonceOrState, message);
            clearOAuthPopupMarker();
            try {
                window.close();
            }
            catch (_d) {
                // Popup may not be allowed to close itself in some contexts
            }
        }
        async initialize(options) {
            var _a, _b;
            const initPromises = [];
            if ((_a = options.google) === null || _a === void 0 ? void 0 : _a.webClientId) {
                initPromises.push(this.googleProvider.initialize(options.google.webClientId, options.google.mode, options.google.hostedDomain, options.google.redirectUrl));
            }
            if ((_b = options.apple) === null || _b === void 0 ? void 0 : _b.clientId) {
                initPromises.push(this.appleProvider.initialize(options.apple.clientId, options.apple.redirectUrl, options.apple.useProperTokenExchange));
            }
            await Promise.all(initPromises);
        }
        async login(options) {
            switch (options.provider) {
                case 'google':
                    return this.googleProvider.login(options.options);
                case 'apple':
                    return this.appleProvider.login(options.options);
                default:
                    throw new Error(`Login for ${options.provider} is not implemented on web`);
            }
        }
        async logout(options) {
            switch (options.provider) {
                case 'google':
                    return this.googleProvider.logout();
                case 'apple':
                    return this.appleProvider.logout();
                default:
                    throw new Error(`Logout for ${options.provider} is not implemented`);
            }
        }
        async isLoggedIn(options) {
            switch (options.provider) {
                case 'google':
                    return this.googleProvider.isLoggedIn();
                case 'apple':
                    return this.appleProvider.isLoggedIn();
                default:
                    throw new Error(`isLoggedIn for ${options.provider} is not implemented`);
            }
        }
        async getAuthorizationCode(options) {
            switch (options.provider) {
                case 'google':
                    return this.googleProvider.getAuthorizationCode();
                case 'apple':
                    return this.appleProvider.getAuthorizationCode();
                default:
                    throw new Error(`getAuthorizationCode for ${options.provider} is not implemented`);
            }
        }
        async refresh(options) {
            switch (options.provider) {
                case 'google':
                    return this.googleProvider.refresh();
                case 'apple':
                    return this.appleProvider.refresh();
                default:
                    throw new Error(`Refresh for ${options.provider} is not implemented`);
            }
        }
        async providerSpecificCall(options) {
            switch (options.call) {
                case 'google#createRestoreCredential':
                case 'google#getRestoreCredential':
                case 'google#clearRestoreCredential':
                    throw new Error(`${options.call} is only available on Android`);
                default:
                    throw new Error(`Provider specific call for ${options.call} is not implemented`);
            }
        }
        async handleRedirectCallback() {
            const parsed = await this.parseRedirectResult();
            const result = parsed.result;
            if (!result)
                return null;
            if ('error' in result) {
                throw inferUserCancelledError(result.error);
            }
            return result;
        }
        async decodeIdToken(options) {
            var _a;
            const token = (_a = options === null || options === void 0 ? void 0 : options.idToken) !== null && _a !== void 0 ? _a : options === null || options === void 0 ? void 0 : options.token;
            if (!token) {
                throw new Error('idToken (or token) is required');
            }
            const claims = this.decodeJwtClaims(token);
            return { claims };
        }
        decodeJwtClaims(idToken) {
            const parts = idToken.split('.');
            if (parts.length < 2) {
                throw new Error('Invalid JWT: missing parts');
            }
            const payload = parts[1];
            const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
            const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
            const json = atob(padded);
            return JSON.parse(json);
        }
        async getAccessTokenExpirationDate(options) {
            if (typeof (options === null || options === void 0 ? void 0 : options.accessTokenExpirationDate) !== 'number') {
                throw new Error('accessTokenExpirationDate is required');
            }
            return { date: new Date(options.accessTokenExpirationDate).toISOString() };
        }
        async isAccessTokenAvailable(options) {
            var _a;
            const token = (_a = options === null || options === void 0 ? void 0 : options.accessToken) !== null && _a !== void 0 ? _a : null;
            return { isAvailable: typeof token === 'string' && token.length > 0 };
        }
        async isAccessTokenExpired(options) {
            if (typeof (options === null || options === void 0 ? void 0 : options.accessTokenExpirationDate) !== 'number') {
                throw new Error('accessTokenExpirationDate is required');
            }
            return { isExpired: options.accessTokenExpirationDate <= Date.now() };
        }
        async isRefreshTokenAvailable(options) {
            var _a;
            const token = (_a = options === null || options === void 0 ? void 0 : options.refreshToken) !== null && _a !== void 0 ? _a : null;
            return { isAvailable: typeof token === 'string' && token.length > 0 };
        }
        async getPluginVersion() {
            return { version: 'web' };
        }
        async openSecureWindow(options) {
            const callbackURL = await this.runWebAuthPopup({
                url: options.authEndpoint,
                redirectPrefix: options.redirectUri,
                broadcastChannelName: options.broadcastChannelName,
            });
            return { redirectedUri: callbackURL };
        }
        async openAuthSession(options) {
            var _a;
            const redirectPrefixes = [`${options.callbackURLScheme}://`];
            try {
                const authUrl = new URL(options.url);
                const redirectUri = authUrl.searchParams.get('redirect_uri');
                if (redirectUri && /^https?:\/\//i.test(redirectUri) && !redirectPrefixes.includes(redirectUri)) {
                    redirectPrefixes.unshift(redirectUri);
                }
            }
            catch (_b) {
                // ignore malformed authorize URLs; scheme prefix remains the fallback
            }
            const callbackURL = await this.runWebAuthPopup({
                url: options.url,
                redirectPrefixes,
                broadcastChannelName: (_a = options.broadcastChannelName) !== null && _a !== void 0 ? _a : 'capgo-auth-session',
            });
            return { callbackURL };
        }
        runWebAuthPopup(options) {
            var _a;
            if (this.webAuthPopupInProgress) {
                return Promise.reject(new Error('Another auth session is already in progress'));
            }
            this.webAuthPopupInProgress = true;
            let popup = null;
            let bc = null;
            let pollTimer = 0;
            let timeoutTimer = 0;
            const releasePopupGuard = () => {
                this.webAuthPopupInProgress = false;
                if (pollTimer) {
                    window.clearInterval(pollTimer);
                    pollTimer = 0;
                }
                if (timeoutTimer) {
                    window.clearTimeout(timeoutTimer);
                    timeoutTimer = 0;
                }
                if (bc) {
                    try {
                        bc.close();
                    }
                    catch (_a) {
                        // ignore close errors
                    }
                    bc = null;
                }
            };
            try {
                const w = 600;
                const h = 550;
                const settings = [
                    ['width', w],
                    ['height', h],
                    ['left', screen.width / 2 - w / 2],
                    ['top', screen.height / 2 - h / 2],
                ]
                    .map((x) => x.join('='))
                    .join(',');
                popup = window.open(options.url, 'Authorization', settings);
                if (!popup) {
                    releasePopupGuard();
                    return Promise.reject(new Error('Unable to open authorization popup. Allow popups for this origin.'));
                }
                if (typeof popup.focus === 'function') {
                    popup.focus();
                }
                const channelName = (_a = options.broadcastChannelName) !== null && _a !== void 0 ? _a : 'oauth-channel';
                bc = new BroadcastChannel(channelName);
            }
            catch (error) {
                releasePopupGuard();
                if (popup && !popup.closed) {
                    try {
                        popup.close();
                    }
                    catch (_b) {
                        // ignore cross-origin close errors
                    }
                }
                throw error;
            }
            const activePopup = popup;
            const activeBc = bc;
            if (!activeBc) {
                releasePopupGuard();
                return Promise.reject(new Error('Unable to open authorization channel'));
            }
            return new Promise((resolve, reject) => {
                var _a;
                let settled = false;
                const prefixes = (_a = options.redirectPrefixes) !== null && _a !== void 0 ? _a : (options.redirectPrefix != null ? [options.redirectPrefix] : []);
                const finish = (handler) => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    releasePopupGuard();
                    handler();
                };
                activeBc.addEventListener('message', (event) => {
                    var _a;
                    const data = typeof event.data === 'string' ? event.data : String((_a = event.data) !== null && _a !== void 0 ? _a : '');
                    if (prefixes.some((prefix) => data.startsWith(prefix))) {
                        finish(() => resolve(data));
                        return;
                    }
                    const looksLikeRedirect = /^https?:\/\//i.test(data) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(data);
                    if (looksLikeRedirect) {
                        finish(() => reject(new Error('Redirect URI does not match expected prefix. Received: ' +
                            data +
                            ' Expected one of: ' +
                            prefixes.join(', '))));
                    }
                });
                let popupClosePollState = { graceStartedAtMs: null };
                pollTimer = window.setInterval(() => {
                    try {
                        const closed = activePopup.closed;
                        const pollResult = nextPopupClosePollState(closed, popupClosePollState, Date.now());
                        popupClosePollState = pollResult.state;
                        if (pollResult.shouldCancel) {
                            finish(() => reject(createUserCancelledError('User cancelled authorization')));
                        }
                    }
                    catch (_a) {
                        window.clearInterval(pollTimer);
                        pollTimer = 0;
                    }
                }, 500);
                timeoutTimer = window.setTimeout(() => {
                    finish(() => reject(new Error('The sign-in flow timed out')));
                }, 5 * 60000);
            });
        }
    }
    SocialLoginWeb.OAUTH_STATE_KEY = OAUTH_STATE_KEY;

    var web = /*#__PURE__*/Object.freeze({
        __proto__: null,
        SocialLoginWeb: SocialLoginWeb
    });

    exports.SocialLogin = SocialLogin;
    exports.SocialLoginBase = SocialLoginBase;

    return exports;

})({}, capacitorExports);
//# sourceMappingURL=plugin.js.map
