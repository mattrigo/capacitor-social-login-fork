export interface InitializeOptions {
    google?: {
        /**
         * The app's client ID, found and created in the Google Developers Console.
         * Required for iOS platform.
         * @example xxxxxx-xxxxxxxxxxxxxxxxxx.apps.googleusercontent.com
         * @since 3.1.0
         */
        iOSClientId?: string;
        /**
         * The app's server client ID, required for offline mode on iOS.
         * Should be the same value as webClientId.
         * Found and created in the Google Developers Console.
         * @example xxxxxx-xxxxxxxxxxxxxxxxxx.apps.googleusercontent.com
         * @since 3.1.0
         */
        iOSServerClientId?: string;
        /**
         * The app's web client ID, found and created in the Google Developers Console.
         * Required for Android and Web platforms.
         * @example xxxxxx-xxxxxxxxxxxxxxxxxx.apps.googleusercontent.com
         * @since 3.1.0
         */
        webClientId?: string;
        /**
         * The login mode, can be online or offline.
         *
         * **Online mode (default):**
         * - Returns user profile data and access tokens
         * - Supports all methods: login, logout, isLoggedIn, getAuthorizationCode
         *
         * **Offline mode:**
         * - Returns only serverAuthCode for backend authentication
         * - No user profile data available
         * - **Limitations:** The following methods are NOT supported in offline mode:
         *   - `logout()` - Will reject with "not implemented when using offline mode"
         *   - `isLoggedIn()` - Will reject with "not implemented when using offline mode"
         *   - `getAuthorizationCode()` - Will reject with "not implemented when using offline mode"
         *   - `refresh()` - Will reject because offline mode only returns `serverAuthCode`; token refresh must happen on your backend
         * - Only `login()` method works in offline mode, returning serverAuthCode only
         * - `serverAuthCode` must be exchanged on your backend for access/refresh tokens
         * - Requires `iOSServerClientId` to be set on iOS
         *
         * @example 'offline'
         * @default 'online'
         * @since 3.1.0
         */
        mode?: 'online' | 'offline';
        /**
         * Filter visible accounts by hosted domain
         * @description filter visible accounts by hosted domain
         */
        hostedDomain?: string;
        /**
         * Google Redirect URL, should be your backend url that is configured in your google app
         */
        redirectUrl?: string;
    };
    apple?: {
        /**
         * Apple Client ID, provided by Apple for web and Android
         */
        clientId?: string;
        /**
         * Apple Redirect URL, should be your backend url that is configured in your apple app
         *
         * **Note**: Use empty string `''` for iOS to prevent redirect.
         * **Note**: Not required when using Broadcast Channel mode on Android.
         */
        redirectUrl?: string;
        /**
         * Use proper token exchange for Apple Sign-In
         * @description Controls how Apple Sign-In tokens are handled and what gets returned:
         *
         * **When `true` (Recommended for new implementations):**
         * - Exchanges authorization code for proper access tokens via Apple's token endpoint
         * - `idToken`: JWT containing user identity information (email, name, user ID)
         * - `accessToken.token`: Proper access token from Apple (short-lived, ~1 hour)
         * - `authorizationCode`: Raw authorization code for backend token exchange
         *
         * **When `false` (Default - Legacy mode):**
         * - Uses authorization code directly as access token for backward compatibility
         * - `idToken`: JWT containing user identity information (email, name, user ID)
         * - `accessToken.token`: The authorization code itself (not a real access token)
         * - `authorizationCode`: undefined
         *
         * @default false
         * @example
         * // Enable proper token exchange (recommended)
         * useProperTokenExchange: true
         * // Result: idToken=JWT, accessToken=real_token, authorizationCode=present
         *
         * // Legacy mode (backward compatibility)
         * useProperTokenExchange: false
         * // Result: idToken=JWT, accessToken=auth_code, authorizationCode=undefined
         */
        useProperTokenExchange?: boolean;
        /**
         * Use Broadcast Channel for Android Apple Sign-In (Recommended)
         * @description When enabled, Android uses Broadcast Channel API instead of URL redirects.
         * This eliminates the need for redirect URL configuration and server-side setup.
         *
         * **Benefits:**
         * - No redirect URL configuration required
         * - No backend server needed for Android
         * - Simpler setup and more reliable communication
         * - Direct client-server communication via Broadcast Channel
         *
         * **When `true`:**
         * - Uses Broadcast Channel for authentication flow
         * - `redirectUrl` is ignored
         * - Requires Broadcast Channel compatible backend or direct token handling
         *
         * **When `false` (Default - Legacy mode):**
         * - Uses traditional URL redirect flow
         * - Requires `redirectUrl` configuration
         * - Requires backend server for token exchange
         *
         * @default false
         * @since 7.10.0
         * @example
         * // Enable Broadcast Channel mode (recommended for new Android implementations)
         * useBroadcastChannel: true
         * // Result: Simplified setup, no redirect URL needed
         *
         * // Legacy mode (backward compatibility)
         * useBroadcastChannel: false
         * // Result: Traditional URL redirect flow with server-side setup
         */
        useBroadcastChannel?: boolean;
    };
}
export interface GoogleLoginOptions {
    /**
     * Specifies the scopes required for accessing Google APIs
     * The default is defined in the configuration.
     * @example ["profile", "email"]
     * @see [Google OAuth2 Scopes](https://developers.google.com/identity/protocols/oauth2/scopes)
     */
    scopes?: string[];
    /**
     * Nonce. On iOS, a login with a nonce always shows the Google sign-in instead of restoring the
     * previous sign-in: a restored ID token was minted without this nonce, so a backend that verifies
     * it (for example Supabase `signInWithIdToken`) would reject the token.
     * @description nonce
     */
    nonce?: string;
    /**
     * Force refresh token (only for Android)
     * @description force refresh token
     * @default false
     * @note On Android, the OS caches access tokens, and if a token is invalid (e.g., user revoked app access), the plugin might return an invalid accessToken. Using getAuthorizationCode() is recommended to ensure the token is valid.
     */
    forceRefreshToken?: boolean;
    /**
     * Force account selection prompt (iOS)
     * @description forces the account selection prompt to appear on iOS
     * @default false
     */
    forcePrompt?: boolean;
    /**
     * Style
     * @description style
     * @default 'standard'
     */
    style?: 'bottom' | 'standard';
    /**
     * Filter by authorized accounts (Android only)
     * @description Only show accounts that have previously been used to sign in to the app.
     * This option is only available for the 'bottom' style.
     * Note: For Family Link supervised accounts, this should be set to false.
     * @default false
     */
    filterByAuthorizedAccounts?: boolean;
    /**
     * Auto select enabled (Android only)
     * @description Automatically select the account if only one Google account is available.
     * This option is only available for the 'bottom' style.
     * @default false
     */
    autoSelectEnabled?: boolean;
    /**
     * Prompt parameter for Google OAuth (Web only)
     * @description A space-delimited, case-sensitive list of prompts to present the user.
     * If you don't specify this parameter, the user will be prompted only the first time your project requests access.
     *
     * **Possible values:**
     * - `none`: Don't display any authentication or consent screens. Must not be specified with other values.
     * - `consent`: Prompt the user for consent.
     * - `select_account`: Prompt the user to select an account.
     *
     * **Examples:**
     * - `prompt: 'consent'` - Always show consent screen
     * - `prompt: 'select_account'` - Always show account selection
     * - `prompt: 'consent select_account'` - Show both consent and account selection
     *
     * **Note:** This parameter only affects web platform behavior. Mobile platforms use their own native prompts.
     *
     * @example 'consent'
     * @example 'select_account'
     * @example 'consent select_account'
     * @see [Google OAuth2 Prompt Parameter](https://developers.google.com/identity/protocols/oauth2/openid-connect#prompt)
     * @since 7.12.0
     */
    prompt?: 'none' | 'consent' | 'select_account' | 'consent select_account' | 'select_account consent';
}
export interface GoogleLoginResponseOnline {
    /**
     * OAuth access token for Google APIs.
     *
     * May be `null` on Android when Credential Manager authentication succeeds but
     * AuthorizationClient does not return an access token (authentication-only /
     * ID-token login with default OIDC scopes). Use `idToken` for user authentication;
     * request additional Google API scopes when an access token is required.
     */
    accessToken: AccessToken | null;
    /**
     * OpenID Connect ID token (JWT).
     *
     * Includes an `email_verified` claim when the `email` scope is granted. Use
     * `SocialLogin.decodeIdToken({ idToken })` to read claims on the client, but
     * always verify the token signature, `iss`, `aud`, and `exp` on your backend
     * before trusting `email_verified` for account linking.
     *
     * @see https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
     */
    idToken: string | null;
    profile: {
        /**
         * Email from the ID token payload. Does not include a separate verification flag;
         * check `idToken` claims (`email_verified`) for whether Google attests the address.
         */
        email: string | null;
        familyName: string | null;
        givenName: string | null;
        id: string | null;
        name: string | null;
        imageUrl: string | null;
    };
    responseType: 'online';
}
export interface GoogleLoginResponseOffline {
    serverAuthCode: string;
    responseType: 'offline';
}
export type GoogleLoginResponse = GoogleLoginResponseOnline | GoogleLoginResponseOffline;
export interface AppleProviderOptions {
    /**
     * Scopes
     * @description An array of scopes to request during login
     * @example ["name", "email"]
     * default: ["name", "email"]
     */
    scopes?: string[];
    /**
     * Nonce
     * @description nonce
     */
    nonce?: string;
    /**
     * State
     * @description state
     */
    state?: string;
    /**
     * Use Broadcast Channel for authentication flow
     * @description When enabled, uses Broadcast Channel API for communication instead of URL redirects.
     * Only applicable on platforms that support Broadcast Channel (Android).
     * @default false
     */
    useBroadcastChannel?: boolean;
}
export interface AppleProviderResponse {
    /**
     * Access token from Apple
     * @description Content depends on `useProperTokenExchange` setting:
     * - When `useProperTokenExchange: true`: Real access token from Apple (~1 hour validity)
     * - When `useProperTokenExchange: false`: Contains authorization code as token (legacy mode)
     * Use `idToken` for user authentication, `accessToken` for API calls when properly exchanged.
     */
    accessToken: AccessToken | null;
    /**
     * Identity token (JWT) from Apple.
     *
     * Includes standard OIDC claims such as `sub`, `email` (when granted), and
     * `email_verified` (boolean). Apple sets `email_verified` to `true` when it
     * attests the user controls the email (including Hide My Email relay addresses).
     *
     * Use `SocialLogin.decodeIdToken({ idToken })` to read claims on the client, but
     * verify the token signature, `iss`, `aud`, and `exp` on your backend before
     * trusting `email_verified` for account linking.
     *
     * @see https://developer.apple.com/documentation/signinwithapple/authenticating-users-with-sign-in-with-apple
     */
    idToken: string | null;
    /**
     * User profile information
     * @description Basic user profile data extracted from the identity token and Apple response:
     * - `user`: Apple's user identifier (sub claim from idToken)
     * - `email`: User's email address (if permission granted)
     * - `givenName`: User's first name (if permission granted)
     * - `familyName`: User's last name (if permission granted)
     */
    profile: {
        user: string;
        email: string | null;
        givenName: string | null;
        familyName: string | null;
    };
    /**
     * Authorization code for proper token exchange (when useProperTokenExchange is enabled)
     * @description Only present when `useProperTokenExchange` is `true`. This code should be exchanged
     * for proper access tokens on your backend using Apple's token endpoint. Use this for secure
     * server-side token validation and to obtain refresh tokens.
     * @see https://developer.apple.com/documentation/sign_in_with_apple/tokenresponse
     */
    authorizationCode?: string;
}
export type LoginOptions = {
    provider: 'google';
    options: GoogleLoginOptions;
} | {
    provider: 'apple';
    options: AppleProviderOptions;
};
export type LoginResult = {
    provider: 'google';
    result: GoogleLoginResponse;
} | {
    provider: 'apple';
    result: AppleProviderResponse;
};
export interface AccessToken {
    applicationId?: string;
    declinedPermissions?: string[];
    expires?: string;
    isExpired?: boolean;
    lastRefresh?: string;
    permissions?: string[];
    token: string;
    tokenType?: string;
    refreshToken?: string;
    userId?: string;
}
export interface AuthorizationCode {
    /**
     * Jwt
     * @description A JSON web token
     */
    jwt?: string;
    /**
     * Access Token
     * @description An access token
     */
    accessToken?: string;
}
export interface AuthorizationCodeOptions {
    /**
     * Provider
     * @description Provider for the authorization code
     */
    provider: 'apple' | 'google';
}
export interface isLoggedInOptions {
    /**
     * Provider
     * @description Provider for the isLoggedIn
     */
    provider: 'apple' | 'google';
}
/**
 * Options for `providerSpecificCall` with `google#createRestoreCredential`.
 *
 * Android-only. Creates a Restore Credential (restore key) via Credential Manager after the user
 * signs in. Your backend must supply WebAuthn PublicKeyCredentialCreationOptionsJSON (the same
 * FIDO2/passkey registration flow used for passkeys).
 *
 * @see https://developer.android.com/identity/sign-in/restore-credentials
 * @since 8.5.0
 */
export interface GoogleCreateRestoreCredentialOptions {
    /**
     * Credential creation options from your server in WebAuthn PublicKeyCredentialCreationOptionsJSON format.
     */
    requestJson: string;
    /**
     * When `true` (default), the restore key is backed up to the cloud when the user has backup and
     * end-to-end encryption (e.g. screen lock) enabled. If cloud backup creation fails with
     * `E2eeUnavailableException` on Android, the plugin automatically retries with local-only storage.
     * @default true
     */
    isCloudBackupEnabled?: boolean;
}
/**
 * Response from `google#createRestoreCredential`.
 *
 * Send `responseJson` to your server to complete restore key registration (same as passkey creation).
 */
export interface GoogleCreateRestoreCredentialResponse {
    /** Public key credential registration response JSON from Credential Manager. */
    responseJson: string;
}
/**
 * Options for `providerSpecificCall` with `google#getRestoreCredential`.
 *
 * Android-only. Retrieves a Restore Credential silently (e.g. on first launch on a new device or from
 * BackupAgent `onRestoreFinished`). Your backend must supply WebAuthn authentication request JSON.
 */
export interface GoogleGetRestoreCredentialOptions {
    /**
     * Credential request options from your server (WebAuthn authentication request JSON).
     */
    requestJson: string;
}
/**
 * Response from `google#getRestoreCredential`.
 *
 * Send `responseJson` to your server to sign the user in (same server path as passkey authentication).
 */
export interface GoogleGetRestoreCredentialResponse {
    /** Restore credential authentication response JSON from Credential Manager. */
    responseJson: string;
}
/** Options for `google#clearRestoreCredential` (no fields). */
export type GoogleClearRestoreCredentialOptions = Record<string, never>;
/** Response from `google#clearRestoreCredential`. */
export interface GoogleClearRestoreCredentialResponse {
    /** Whether the restore credential clear request completed successfully. */
    cleared: boolean;
}
export type ProviderSpecificCall = 'google#createRestoreCredential' | 'google#getRestoreCredential' | 'google#clearRestoreCredential';
export interface OpenSecureWindowOptions {
    /**
     * The endpoint to open
     */
    authEndpoint: string;
    /**
     * The redirect URI to use for the openSecureWindow call.
     * This will be checked to make sure it matches the redirect URI after the window finishes the redirection.
     */
    redirectUri: string;
    /**
     * The name of the broadcast channel to listen to, relevant only for web
     */
    broadcastChannelName?: string;
}
export interface OpenSecureWindowResponse {
    /**
     * The result of the openSecureWindow call
     */
    redirectedUri: string;
}
export interface OpenAuthSessionOptions {
    /**
     * Authorization or login URL to open in the system browser session (OAuth/OIDC authorize endpoint, SSO login page, etc.).
     * @example 'https://login.example.com/oauth2/authorize?client_id=...&redirect_uri=...&state=...'
     */
    url: string;
    /**
     * Custom URL scheme that receives the redirect (without `://`).
     * Must match the scheme in your registered redirect URI and native URL handler (iOS/Android).
     * On Web, the plugin also accepts HTTPS redirect URLs when `redirect_uri` is present in `url`, or messages prefixed with `${callbackURLScheme}://` on the BroadcastChannel.
     * @example 'myapp'
     */
    callbackURLScheme: string;
    /**
     * iOS-only: prefer an ephemeral `ASWebAuthenticationSession` (no shared cookies with Safari).
     * Defaults to `false` so SSO cookies in the system browser can be reused.
     */
    prefersEphemeralSession?: boolean;
    /**
     * Web-only: `BroadcastChannel` name used by the redirect page to post the callback URL back to the app.
     * @default 'capgo-auth-session'
     */
    broadcastChannelName?: string;
}
export interface OpenAuthSessionResult {
    /**
     * Full redirect URI returned by the identity provider, including query or fragment (e.g. `myapp://auth/callback?code=...&state=...`).
     */
    callbackURL: string;
}
export type ProviderSpecificCallOptionsMap = {
    'google#createRestoreCredential': GoogleCreateRestoreCredentialOptions;
    'google#getRestoreCredential': GoogleGetRestoreCredentialOptions;
    'google#clearRestoreCredential': GoogleClearRestoreCredentialOptions;
};
export type ProviderSpecificCallResponseMap = {
    'google#createRestoreCredential': GoogleCreateRestoreCredentialResponse;
    'google#getRestoreCredential': GoogleGetRestoreCredentialResponse;
    'google#clearRestoreCredential': GoogleClearRestoreCredentialResponse;
};
export type ProviderResponseMap = {
    google: GoogleLoginResponse;
    apple: AppleProviderResponse;
};
/**
 * Error codes returned by the plugin.
 * @since 8.3.x
 */
export type SocialLoginErrorCode = 'USER_CANCELLED';
/**
 * Errors thrown by SocialLogin methods.
 *
 * When a user dismisses or cancels the provider UI (popup closed, system dialog cancelled, access denied, etc.),
 * the plugin rejects with `code === 'USER_CANCELLED'` so the caller can distinguish user intent from real failures.
 * Other errors may omit the code or use provider-specific values.
 */
export interface SocialLoginError extends Error {
    code?: SocialLoginErrorCode | string;
}
export interface SocialLoginPlugin {
    /**
     * Initialize the plugin
     * @description initialize the plugin with the required options
     */
    initialize(options: InitializeOptions): Promise<void>;
    /**
     * Login with the selected provider
     * @description login with the selected provider
     *
     * On user dismissal/cancellation, the Promise is rejected with `code === 'USER_CANCELLED'` (see `SocialLoginError`).
     */
    login<T extends LoginOptions['provider']>(options: Extract<LoginOptions, {
        provider: T;
    }>): Promise<{
        provider: T;
        result: ProviderResponseMap[T];
    }>;
    /**
     * Logout
     * @description Logout the user from the specified provider
     *
     * **Google Offline Mode Limitation:**
     * This method is NOT supported when Google is initialized with `mode: 'offline'`.
     * It will reject with error: "logout is not implemented when using offline mode"
     *
     * **Google Restore Credentials (Android):**
     * When logging out from Google, the plugin also clears any stored Restore Credential
     * (`google#clearRestoreCredential`) in addition to Credential Manager sign-in state.
     *
     * **Apple cached name (iOS):**
     * The plugin keeps the name Apple returns only on the first authorization, and logging out
     * keeps it. Pass `clearCachedUserInfo: true` to remove it too, for example on account deletion.
     *
     * @throws Error if Google provider is in offline mode
     */
    logout(options: {
        provider: 'apple' | 'google';
        providerId?: string;
        /**
         * Apple on iOS: also remove the first and family name the plugin keeps on the device. Apple
         * returns the name only on the first authorization, so the plugin caches it to fill `givenName`
         * and `familyName` on later logins. Pass `true` when the user deletes their account, or should
         * otherwise leave no trace on the device. The name is removed even if no Apple session is held.
         * Ignored by other providers and platforms.
         * @default false
         */
        clearCachedUserInfo?: boolean;
    }): Promise<void>;
    /**
     * IsLoggedIn
     * @description Check if the user is currently logged in with the specified provider
     *
     * **Google Offline Mode Limitation:**
     * This method is NOT supported when Google is initialized with `mode: 'offline'`.
     * It will reject with error: "isLoggedIn is not implemented when using offline mode"
     *
     * @throws Error if Google provider is in offline mode
     */
    isLoggedIn(options: isLoggedInOptions): Promise<{
        isLoggedIn: boolean;
    }>;
    /**
     * Get the current authorization code
     * @description Get the authorization code for server-side authentication
     *
     * **Google Offline Mode Limitation:**
     * This method is NOT supported when Google is initialized with `mode: 'offline'`.
     * It will reject with error: "getAuthorizationCode is not implemented when using offline mode"
     *
     * In offline mode, the authorization code (serverAuthCode) is already returned by the `login()` method.
     *
     *
     * @throws Error if Google provider is in offline mode
     */
    getAuthorizationCode(options: AuthorizationCodeOptions): Promise<AuthorizationCode>;
    /**
     * Refresh the access token
     * @description refresh the access token
     *
     * **Google Offline Mode Limitation:**
     * This method is NOT supported when Google is initialized with `mode: 'offline'`.
     * Offline mode only returns `serverAuthCode` for backend token exchange, so token refresh must happen on your backend.
     * The plugin logs and rejects with a message explaining that you should send `serverAuthCode` to your backend,
     * refresh the Google tokens there, or switch to `mode: 'online'` for client-side refresh.
     *
     * **Google Web Limitation:**
     * On Web, Google `refresh()` is not implemented, even when using `mode: 'online'`.
     * Call `login()` again on Web to obtain a fresh token instead.
     *
     * @throws Error if Google provider is in offline mode, or on Web where Google `refresh()` is not implemented
     */
    refresh(options: LoginOptions): Promise<void>;
    /**
     * Web-only: handle the OAuth redirect callback and return the parsed result.
     *
     * Notes:
     * - This is only meaningful on Web. iOS/Android implementations will reject.
     * - Intended for redirect-based flows where the page navigates away.
     */
    handleRedirectCallback(): Promise<LoginResult | null>;
    /**
     * Decode a JWT (typically an OIDC ID token) into its claims.
     *
     * Notes:
     * - Accepts both `idToken` and `token` to match common naming (Capawesome uses `token`).
     * - This does not validate the signature or issuer/audience. It only base64url-decodes the payload.
     *
     * **`email_verified` semantics by provider (for account linking):**
     * - **Google** — ID token includes `email_verified` (boolean). When `true`, Google attests
     *   the user controls that email. Verify the JWT on your backend before trusting it.
     * - **Apple** — ID token includes `email_verified` (boolean). When `true`, Apple attests
     *   the user controls that email (including private relay). Verify the JWT on your backend.
     */
    decodeIdToken(options: {
        idToken?: string;
        token?: string;
    }): Promise<{
        claims: Record<string, any>;
    }>;
    /**
     * Convert an access token expiration timestamp (milliseconds since epoch) to an ISO date string.
     *
     * This is a pure helper (feature parity with Capawesome OAuth) and does not depend on provider state.
     */
    getAccessTokenExpirationDate(options: {
        /**
         * Access token expiration date in milliseconds since epoch.
         * Typically: `Date.now() + expiresInSeconds * 1000`.
         */
        accessTokenExpirationDate: number;
    }): Promise<{
        date: string;
    }>;
    /**
     * Check if an access token is available (non-empty).
     *
     * This is a pure helper (feature parity with Capawesome OAuth) and does not depend on provider state.
     */
    isAccessTokenAvailable(options: {
        accessToken: string | null;
    }): Promise<{
        isAvailable: boolean;
    }>;
    /**
     * Check if an access token is expired.
     *
     * This is a pure helper (feature parity with Capawesome OAuth) and does not depend on provider state.
     */
    isAccessTokenExpired(options: {
        accessTokenExpirationDate: number;
    }): Promise<{
        isExpired: boolean;
    }>;
    /**
     * Check if a refresh token is available (non-empty).
     *
     * This is a pure helper (feature parity with Capawesome OAuth) and does not depend on provider state.
     */
    isRefreshTokenAvailable(options: {
        refreshToken: string | null;
    }): Promise<{
        isAvailable: boolean;
    }>;
    /**
     * Execute provider-specific calls
     * @description Execute a provider-specific functionality
     */
    providerSpecificCall<T extends ProviderSpecificCall>(options: {
        call: T;
        options: ProviderSpecificCallOptionsMap[T];
    }): Promise<ProviderSpecificCallResponseMap[T]>;
    /**
     * Get the native Capacitor plugin version
     *
     * @returns {Promise<{ id: string }>} an Promise with version for this device
     * @throws An error if the something went wrong
     */
    getPluginVersion(): Promise<{
        version: string;
    }>;
    /**
     * Opens a secured window for authentication.
     * For web, you should have the code in the redirected page to use a broadcast channel to send the redirected url to the app
     * Something like:
     * ```html
     * <html>
     * <head></head>
     * <body>
     * <script>
     *   const searchParams = new URLSearchParams(location.search)
     *   if (searchParams.has("code")) {
     *     new BroadcastChannel("my-channel-name").postMessage(location.href);
     *     window.close();
     *   }
     * </script>
     * </body>
     * </html>
     * ```
     * For mobile, you should have a redirect uri that opens the app, something like: `myapp://oauth_callback/`
     * And make sure to register it in the app's info.plist:
     * ```xml
     * <key>CFBundleURLTypes</key>
     * <array>
     *    <dict>
     *       <key>CFBundleURLSchemes</key>
     *       <array>
     *          <string>myapp</string>
     *       </array>
     *    </dict>
     * </array>
     * ```
     * And in the AndroidManifest.xml file:
     * ```xml
     * <activity>
     *    <intent-filter>
     *       <action android:name="android.intent.action.VIEW" />
     *       <category android:name="android.intent.category.DEFAULT" />
     *       <category android:name="android.intent.category.BROWSABLE" />
     *       <data android:host="oauth_callback" android:scheme="myapp" />
     *    </intent-filter>
     * </activity>
     * ```
     * @param options - the options for the openSecureWindow call
     */
    openSecureWindow(options: OpenSecureWindowOptions): Promise<OpenSecureWindowResponse>;
    /**
     * Opens a system auth session for generic OAuth/OIDC or enterprise SSO.
     *
     * Use this when you build the authorize URL yourself (or your IdP SDK returns one) and only need
     * the plugin to run the secure browser flow and return the redirect callback URL. Exchange the
     * authorization code or tokens on your backend or with your own client logic.
     *
     * **iOS/Android:** system browser session (`ASWebAuthenticationSession` / Chrome Custom Tabs).
     * **Web:** popup window plus `BroadcastChannel` (not a native browser session).
     *
     * On user cancel or dismiss, the Promise rejects with `code === 'USER_CANCELLED'`.
     *
     * @param options - auth session options
     */
    openAuthSession(options: OpenAuthSessionOptions): Promise<OpenAuthSessionResult>;
}
