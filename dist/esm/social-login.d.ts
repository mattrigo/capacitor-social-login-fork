import './oauth-popup-redirect';
import type { AuthorizationCode, AuthorizationCodeOptions, InitializeOptions, LoginOptions, OpenAuthSessionOptions, OpenAuthSessionResult, OpenSecureWindowOptions, OpenSecureWindowResponse, ProviderResponseMap, ProviderSpecificCall, ProviderSpecificCallOptionsMap, ProviderSpecificCallResponseMap, SocialLoginPlugin, isLoggedInOptions } from './definitions';
declare class SocialLoginClient implements SocialLoginPlugin {
    private initializeOptions?;
    private normalizeInitializeOptions;
    constructor();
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
    handleRedirectCallback(): Promise<import("./definitions").LoginResult | null>;
    decodeIdToken(options: {
        idToken?: string;
        token?: string;
    }): Promise<{
        claims: Record<string, any>;
    }>;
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
    providerSpecificCall<T extends ProviderSpecificCall>(options: {
        call: T;
        options: ProviderSpecificCallOptionsMap[T];
    }): Promise<ProviderSpecificCallResponseMap[T]>;
    getPluginVersion(): Promise<{
        version: string;
    }>;
    openSecureWindow(options: OpenSecureWindowOptions): Promise<OpenSecureWindowResponse>;
    openAuthSession(options: OpenAuthSessionOptions): Promise<OpenAuthSessionResult>;
}
export declare const SocialLoginBase: SocialLoginPlugin;
export declare const SocialLogin: SocialLoginClient;
export {};
