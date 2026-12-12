import { WebPlugin } from '@capacitor/core';
import type { SocialLoginPlugin, InitializeOptions, LoginOptions, AuthorizationCode, AuthorizationCodeOptions, isLoggedInOptions, ProviderResponseMap, ProviderSpecificCall, ProviderSpecificCallOptionsMap, ProviderSpecificCallResponseMap, LoginResult, OpenAuthSessionOptions, OpenAuthSessionResult, OpenSecureWindowOptions, OpenSecureWindowResponse } from './definitions';
export declare class SocialLoginWeb extends WebPlugin implements SocialLoginPlugin {
    private static readonly OAUTH_STATE_KEY;
    private googleProvider;
    private appleProvider;
    private webAuthPopupInProgress;
    constructor();
    private parseRedirectResult;
    private finishOAuthRedirectInPopup;
    initialize(options: InitializeOptions): Promise<void>;
    login<T extends LoginOptions['provider']>(options: Extract<LoginOptions, {
        provider: T;
    }>): Promise<{
        provider: T;
        result: ProviderResponseMap[T];
    }>;
    logout(options: {
        provider: 'apple' | 'google';
        providerId?: string;
        clearCachedUserInfo?: boolean;
    }): Promise<void>;
    isLoggedIn(options: isLoggedInOptions): Promise<{
        isLoggedIn: boolean;
    }>;
    getAuthorizationCode(options: AuthorizationCodeOptions): Promise<AuthorizationCode>;
    refresh(options: LoginOptions): Promise<void>;
    providerSpecificCall<T extends ProviderSpecificCall>(options: {
        call: T;
        options: ProviderSpecificCallOptionsMap[T];
    }): Promise<ProviderSpecificCallResponseMap[T]>;
    handleRedirectCallback(): Promise<LoginResult | null>;
    decodeIdToken(options: {
        idToken?: string;
        token?: string;
    }): Promise<{
        claims: Record<string, any>;
    }>;
    private decodeJwtClaims;
    getAccessTokenExpirationDate(options: {
        accessTokenExpirationDate: number;
    }): Promise<{
        date: string;
    }>;
    isAccessTokenAvailable(options: {
        accessToken: string | null;
    }): Promise<{
        isAvailable: boolean;
    }>;
    isAccessTokenExpired(options: {
        accessTokenExpirationDate: number;
    }): Promise<{
        isExpired: boolean;
    }>;
    isRefreshTokenAvailable(options: {
        refreshToken: string | null;
    }): Promise<{
        isAvailable: boolean;
    }>;
    getPluginVersion(): Promise<{
        version: string;
    }>;
    openSecureWindow(options: OpenSecureWindowOptions): Promise<OpenSecureWindowResponse>;
    openAuthSession(options: OpenAuthSessionOptions): Promise<OpenAuthSessionResult>;
    private runWebAuthPopup;
}
