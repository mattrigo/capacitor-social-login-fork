import { WebPlugin } from '@capacitor/core';

import { AppleSocialLogin } from './apple-provider';
import type {
  SocialLoginPlugin,
  InitializeOptions,
  LoginOptions,
  AuthorizationCode,
  AuthorizationCodeOptions,
  isLoggedInOptions,
  ProviderResponseMap,
  ProviderSpecificCall,
  ProviderSpecificCallOptionsMap,
  ProviderSpecificCallResponseMap,
  LoginResult,
  OpenAuthSessionOptions,
  OpenAuthSessionResult,
  OpenSecureWindowOptions,
  OpenSecureWindowResponse,
} from './definitions';
import { createUserCancelledError, inferUserCancelledError } from './errors';
import { GoogleSocialLogin } from './google-provider';
import {
  clearOAuthPopupMarker,
  deliverOAuthResult,
  OAUTH_STATE_KEY,
  shouldAutoFinishOAuthRedirect,
  type OAuthBridgeMessage,
} from './oauth-popup-bridge';
import { nextPopupClosePollState, type PopupClosePollState } from './web-auth-popup-close';

export class SocialLoginWeb extends WebPlugin implements SocialLoginPlugin {
  private static readonly OAUTH_STATE_KEY = OAUTH_STATE_KEY;

  private googleProvider: GoogleSocialLogin;
  private appleProvider: AppleSocialLogin;
  private webAuthPopupInProgress = false;

  constructor() {
    super();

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
        } catch {
          // ignore
        }
      });
    }
  }

  private async parseRedirectResult(): Promise<{
    provider: string | null;
    state?: string;
    nonce?: string;
    result: LoginResult | { error: string } | null;
  }> {
    const url = new URL(window.location.href);
    const stateRaw = localStorage.getItem(SocialLoginWeb.OAUTH_STATE_KEY);
    let provider: string | null = null;
    let state: string | undefined;
    let nonce: string | undefined;

    if (stateRaw) {
      try {
        const parsed = JSON.parse(stateRaw);
        provider = parsed.provider ?? null;
        state = parsed.state;
        nonce = parsed.nonce;
      } catch {
        provider = stateRaw === 'true' ? 'google' : null;
      }
    }

    let result: LoginResult | { error: string } | null;

    switch (provider) {
      case 'google':
      default:
        result = this.googleProvider.handleOAuthRedirect(url);
        break;
    }

    return { provider, state, nonce, result };
  }

  private async finishOAuthRedirectInPopup(): Promise<void> {
    const parsed = await this.parseRedirectResult();
    const nonceOrState = parsed.nonce ?? parsed.state;
    let message: OAuthBridgeMessage;

    if (!parsed.result) {
      message = {
        type: 'oauth-error',
        provider: parsed.provider,
        error: 'OAuth redirect did not contain expected parameters.',
      };
    } else if ('error' in parsed.result) {
      const resolvedProvider = parsed.provider ?? null;
      const error = inferUserCancelledError(parsed.result.error);
      message = {
        type: 'oauth-error',
        provider: resolvedProvider,
        error: error.message,
        ...(error.code ? { code: error.code } : null),
      };
    } else {
      message = {
        type: 'oauth-response',
        provider: parsed.result.provider,
        ...parsed.result.result,
      };
    }

    deliverOAuthResult(parsed.provider ?? 'google', nonceOrState, message);
    clearOAuthPopupMarker();

    try {
      window.close();
    } catch {
      // Popup may not be allowed to close itself in some contexts
    }
  }

  async initialize(options: InitializeOptions): Promise<void> {
    const initPromises: Promise<void>[] = [];

    if (options.google?.webClientId) {
      initPromises.push(
        this.googleProvider.initialize(
          options.google.webClientId,
          options.google.mode,
          options.google.hostedDomain,
          options.google.redirectUrl,
        ),
      );
    }

    if (options.apple?.clientId) {
      initPromises.push(
        this.appleProvider.initialize(
          options.apple.clientId,
          options.apple.redirectUrl,
          options.apple.useProperTokenExchange,
        ),
      );
    }





    await Promise.all(initPromises);
  }

  async login<T extends LoginOptions['provider']>(
    options: Extract<LoginOptions, { provider: T }>,
  ): Promise<{ provider: T; result: ProviderResponseMap[T] }> {
    switch (options.provider) {
      case 'google':
        return this.googleProvider.login(options.options as any) as Promise<{
          provider: T;
          result: ProviderResponseMap[T];
        }>;
      case 'apple':
        return this.appleProvider.login(options.options as any) as Promise<{
          provider: T;
          result: ProviderResponseMap[T];
        }>;
      default:
        throw new Error(`Login for ${options.provider} is not implemented on web`);
    }
  }

  async logout(options: {
    provider: 'apple' | 'google';
    providerId?: string;
    clearCachedUserInfo?: boolean;
  }): Promise<void> {
    switch (options.provider) {
      case 'google':
        return this.googleProvider.logout();
      case 'apple':
        return this.appleProvider.logout();
      default:
        throw new Error(`Logout for ${options.provider} is not implemented`);
    }
  }

  async isLoggedIn(options: isLoggedInOptions): Promise<{ isLoggedIn: boolean }> {
    switch (options.provider) {
      case 'google':
        return this.googleProvider.isLoggedIn();
      case 'apple':
        return this.appleProvider.isLoggedIn();
      default:
        throw new Error(`isLoggedIn for ${options.provider} is not implemented`);
    }
  }

  async getAuthorizationCode(options: AuthorizationCodeOptions): Promise<AuthorizationCode> {
    switch (options.provider) {
      case 'google':
        return this.googleProvider.getAuthorizationCode();
      case 'apple':
        return this.appleProvider.getAuthorizationCode();
      default:
        throw new Error(`getAuthorizationCode for ${options.provider} is not implemented`);
    }
  }

  async refresh(options: LoginOptions): Promise<void> {
    switch (options.provider) {
      case 'google':
        return this.googleProvider.refresh();
      case 'apple':
        return this.appleProvider.refresh();
      default:
        throw new Error(`Refresh for ${(options as any).provider} is not implemented`);
    }
  }

  async providerSpecificCall<T extends ProviderSpecificCall>(options: {
    call: T;
    options: ProviderSpecificCallOptionsMap[T];
  }): Promise<ProviderSpecificCallResponseMap[T]> {
    switch (options.call) {
      case 'google#createRestoreCredential':
      case 'google#getRestoreCredential':
      case 'google#clearRestoreCredential':
        throw new Error(`${options.call} is only available on Android`);
      default:
        throw new Error(`Provider specific call for ${options.call} is not implemented`);
    }
  }

  async handleRedirectCallback(): Promise<LoginResult | null> {
    const parsed = await this.parseRedirectResult();
    const result = parsed.result;
    if (!result) return null;
    if ('error' in result) {
      throw inferUserCancelledError(result.error);
    }
    return result;
  }

  async decodeIdToken(options: { idToken?: string; token?: string }): Promise<{ claims: Record<string, any> }> {
    const token = options?.idToken ?? options?.token;
    if (!token) {
      throw new Error('idToken (or token) is required');
    }
    const claims = this.decodeJwtClaims(token);
    return { claims };
  }


  private decodeJwtClaims(idToken: string): Record<string, any> {
    const parts = idToken.split('.');
    if (parts.length < 2) {
      throw new Error('Invalid JWT: missing parts');
    }
    const payload = parts[1];
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json) as Record<string, any>;
  }
  async getAccessTokenExpirationDate(options: { accessTokenExpirationDate: number }): Promise<{ date: string }> {
    if (typeof options?.accessTokenExpirationDate !== 'number') {
      throw new Error('accessTokenExpirationDate is required');
    }
    return { date: new Date(options.accessTokenExpirationDate).toISOString() };
  }

  async isAccessTokenAvailable(options: { accessToken: string | null }): Promise<{ isAvailable: boolean }> {
    const token = options?.accessToken ?? null;
    return { isAvailable: typeof token === 'string' && token.length > 0 };
  }

  async isAccessTokenExpired(options: { accessTokenExpirationDate: number }): Promise<{ isExpired: boolean }> {
    if (typeof options?.accessTokenExpirationDate !== 'number') {
      throw new Error('accessTokenExpirationDate is required');
    }
    return { isExpired: options.accessTokenExpirationDate <= Date.now() };
  }

  async isRefreshTokenAvailable(options: { refreshToken: string | null }): Promise<{ isAvailable: boolean }> {
    const token = options?.refreshToken ?? null;
    return { isAvailable: typeof token === 'string' && token.length > 0 };
  }

  async getPluginVersion(): Promise<{ version: string }> {
    return { version: 'web' };
  }

  async openSecureWindow(options: OpenSecureWindowOptions): Promise<OpenSecureWindowResponse> {
    const callbackURL = await this.runWebAuthPopup({
      url: options.authEndpoint,
      redirectPrefix: options.redirectUri,
      broadcastChannelName: options.broadcastChannelName,
    });
    return { redirectedUri: callbackURL };
  }

  async openAuthSession(options: OpenAuthSessionOptions): Promise<OpenAuthSessionResult> {
    const redirectPrefixes = [`${options.callbackURLScheme}://`];
    try {
      const authUrl = new URL(options.url);
      const redirectUri = authUrl.searchParams.get('redirect_uri');
      if (redirectUri && /^https?:\/\//i.test(redirectUri) && !redirectPrefixes.includes(redirectUri)) {
        redirectPrefixes.unshift(redirectUri);
      }
    } catch {
      // ignore malformed authorize URLs; scheme prefix remains the fallback
    }

    const callbackURL = await this.runWebAuthPopup({
      url: options.url,
      redirectPrefixes,
      broadcastChannelName: options.broadcastChannelName ?? 'capgo-auth-session',
    });
    return { callbackURL };
  }

  private runWebAuthPopup(options: {
    url: string;
    redirectPrefix?: string;
    redirectPrefixes?: string[];
    broadcastChannelName?: string;
  }): Promise<string> {
    if (this.webAuthPopupInProgress) {
      return Promise.reject(new Error('Another auth session is already in progress'));
    }
    this.webAuthPopupInProgress = true;

    let popup: Window | null = null;
    let bc: BroadcastChannel | null = null;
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
        } catch {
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

      const channelName = options.broadcastChannelName ?? 'oauth-channel';
      bc = new BroadcastChannel(channelName);
    } catch (error) {
      releasePopupGuard();
      if (popup && !popup.closed) {
        try {
          popup.close();
        } catch {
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
      let settled = false;
      const prefixes = options.redirectPrefixes ?? (options.redirectPrefix != null ? [options.redirectPrefix] : []);

      const finish = (handler: () => void) => {
        if (settled) {
          return;
        }
        settled = true;
        releasePopupGuard();
        handler();
      };

      activeBc.addEventListener('message', (event) => {
        const data = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        if (prefixes.some((prefix) => data.startsWith(prefix))) {
          finish(() => resolve(data));
          return;
        }
        const looksLikeRedirect = /^https?:\/\//i.test(data) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(data);
        if (looksLikeRedirect) {
          finish(() =>
            reject(
              new Error(
                'Redirect URI does not match expected prefix. Received: ' +
                  data +
                  ' Expected one of: ' +
                  prefixes.join(', '),
              ),
            ),
          );
        }
      });

      let popupClosePollState: PopupClosePollState = { graceStartedAtMs: null };

      pollTimer = window.setInterval(() => {
        try {
          const closed = activePopup.closed;
          const pollResult = nextPopupClosePollState(closed, popupClosePollState, Date.now());
          popupClosePollState = pollResult.state;
          if (pollResult.shouldCancel) {
            finish(() => reject(createUserCancelledError('User cancelled authorization')));
          }
        } catch {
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
