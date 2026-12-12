import { WebPlugin } from '@capacitor/core';
import { AppleSocialLogin } from './apple-provider';
import { createUserCancelledError, inferUserCancelledError } from './errors';
import { GoogleSocialLogin } from './google-provider';
import { clearOAuthPopupMarker, deliverOAuthResult, OAUTH_STATE_KEY, shouldAutoFinishOAuthRedirect, } from './oauth-popup-bridge';
import { nextPopupClosePollState } from './web-auth-popup-close';
export class SocialLoginWeb extends WebPlugin {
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
//# sourceMappingURL=web.js.map