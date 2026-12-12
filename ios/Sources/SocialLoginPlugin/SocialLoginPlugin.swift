import Foundation
import Capacitor
import AuthenticationServices

#if canImport(GoogleSignIn)
import GoogleSignIn
#endif

/**
 * Please read the Capacitor iOS Plugin Development Guide
 * here: https://capacitorjs.com/docs/plugins/ios
 */
@objc(SocialLoginPlugin)
public class SocialLoginPlugin: CAPPlugin, CAPBridgedPlugin {
    private let pluginVersion: String = "8.7.5"
    public let identifier = "SocialLoginPlugin"
    public let jsName = "SocialLogin"
    private static let userCancelledCode = "USER_CANCELLED"
    #if canImport(GoogleSignIn)
    private static let googleSignInCancelledCode = -5
    #endif
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "login", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "logout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isLoggedIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getAuthorizationCode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getUserInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "initialize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "handleRedirectCallback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "decodeIdToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getAccessTokenExpirationDate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAccessTokenAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isAccessTokenExpired", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isRefreshTokenAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "providerSpecificCall", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPluginVersion", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSecureWindow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAuthSession", returnType: CAPPluginReturnPromise)
    ]

    // Providers - conditionally initialized based on available dependencies
    // Apple uses AuthenticationServices; redirectUrl flows use URLSession (Foundation)
    private let apple = AppleProvider()

    #if canImport(GoogleSignIn)
    private let google = GoogleProvider()
    #else
    private let google: GoogleProvider? = nil
    #endif

    private var webAuthSessionCall: CAPPluginCall?
    private var webAuthSessionRedirectPrefix: String?
    private var webAuthSessionResultKey: String = "callbackURL"

    // Helper to get Google provider (returns nil if unavailable)
    private var googleProvider: GoogleProvider? {
        #if canImport(GoogleSignIn)
        return google
        #else
        return nil
        #endif
    }

    /**
     * Check if a provider is enabled in Capacitor config.
     * Returns true if not set (default enabled).
     */
    private func isProviderEnabledInConfig(_ providerName: String) -> Bool {
        let config = self.getConfig().getConfigJSON()

        guard let providers = config["providers"] as? [String: Any] else {
            return true
        }

        // Check if provider is explicitly set to false
        if let value = providers[providerName] {
            if let boolValue = value as? Bool {
                return boolValue
            }
            // If it's a string "false", treat as disabled
            if let stringValue = value as? String, stringValue.lowercased() == "false" {
                return false
            }
        }

        return true // Default to enabled
    }

    /**
     * Check if a provider is available (dependencies are included or enabled via config)
     */
    private func isProviderAvailable(_ provider: String) -> Bool {
        switch provider.lowercased() {
        case "apple":
            // Basic SIWA needs no external deps; config can still fake-disable
            return isProviderEnabledInConfig("apple")
        case "google":
            #if canImport(GoogleSignIn)
            return true
            #else
            return false
            #endif
        default:
            return false
        }
    }

    @objc func getPluginVersion(_ call: CAPPluginCall) {
        call.resolve(["version": self.pluginVersion])
    }

    @objc func initialize(_ call: CAPPluginCall) {
        var initialized = false

        if let googleSettings = call.getObject("google") {
            let iOSClientId = googleSettings["iOSClientId"] as? String
            let iOSServerClientId = googleSettings["iOSServerClientId"] as? String
            let hostedDomain = googleSettings["hostedDomain"] as? String

            let modeStr = googleSettings["mode"] as? String
            var mode = GoogleProviderLoginType.ONLINE
            if let modeStr = modeStr {
                switch modeStr {
                case "online":
                    mode = GoogleProviderLoginType.ONLINE
                case "offline":
                    mode = GoogleProviderLoginType.OFFLINE
                case _:
                    call.reject("google.mode != (online || offline)")
                    return
                }
            }

            if let clientId = iOSClientId {
                // Check if Google dependencies are available
                guard let gProvider = googleProvider else {
                    call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                    return
                }
                gProvider.initialize(clientId: clientId, mode: mode, serverClientId: iOSServerClientId, hostedDomain: hostedDomain)
                initialized = true
            }
        }

        if let appleSettings = call.getObject("apple") {
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            let redirectUrl = appleSettings["redirectUrl"] as? String
            let useProperTokenExchange = appleSettings["useProperTokenExchange"] as? Bool ?? false
            apple.initialize(redirectUrl: redirectUrl, useProperTokenExchange: useProperTokenExchange)
            initialized = true
        }

        if initialized {
            call.resolve()
        } else {
            call.reject("No provider was initialized")
        }
    }

    @objc func getAuthorizationCode(_ call: CAPPluginCall) {
        guard let provider = call.getString("provider") else {
            call.reject("Missing provider or options")
            return
        }

        switch provider {
        case "apple": do {
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            if let idToken = apple.idToken {
                if !idToken.isEmpty {
                    call.resolve([ "jwt": idToken ])
                } else {
                    call.reject("IdToken is empty")
                }
            } else {
                call.reject("IdToken is nil")
            }
        }
        case "google": do {
            guard let gProvider = googleProvider else {
                call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                return
            }
            gProvider.getAuthorizationCode { res in
                do {
                    let authorizationCode = try res.get()
                    call.resolve([ "jwt": authorizationCode.idToken ?? "", "accessToken": authorizationCode.accessToken ])
                } catch {
                    call.reject(error.localizedDescription)
                }
            }
        }
        default:
            call.reject("Invalid provider")
        }
    }

    @objc func isLoggedIn(_ call: CAPPluginCall) {
        guard let provider = call.getString("provider") else {
            call.reject("Missing provider or options")
            return
        }

        switch provider {
        case "apple": do {
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            if let idToken = apple.idToken {
                if !idToken.isEmpty {
                    call.resolve([ "isLoggedIn": true ])
                } else {
                    call.resolve([ "isLoggedIn": false ])
                }
            } else {
                call.resolve([ "isLoggedIn": false ])
            }
        }
        case "google": do {
            guard let gProvider = googleProvider else {
                call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                return
            }
            gProvider.isLoggedIn { res in
                do {
                    let isLogged = try res.get()
                    call.resolve([ "isLoggedIn": isLogged ])
                } catch {
                    call.reject(error.localizedDescription)
                }
            }
        }
        default:
            call.reject("Invalid provider")
        }
    }

    @objc func login(_ call: CAPPluginCall) {
        guard let provider = call.getString("provider"),
              let payload = call.getObject("options") else {
            call.reject("Missing provider or options")
            return
        }

        switch provider {
        case "google":
            guard let gProvider = googleProvider else {
                call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                return
            }
            gProvider.hostViewController = self.bridge?.viewController
            gProvider.login(payload: payload) { (result: Result<GoogleLoginResponse, Error>) in
                self.handleLoginResult(result, call: call)
            }
        case "apple":
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            apple.hostViewController = self.bridge?.viewController
            apple.login(payload: payload) { (result: Result<AppleProviderResponse, Error>) in
                self.handleLoginResult(result, call: call)
            }
        default:
            call.reject("Invalid provider")
        }
    }

    @objc func providerSpecificCall(_ call: CAPPluginCall) {
        guard let customCall = call.getString("call") else {
            call.reject("Call is required")
            return
        }
        switch customCall {
        case "google#createRestoreCredential", "google#getRestoreCredential", "google#clearRestoreCredential":
            call.reject("Google Restore Credentials are only available on Android")
        default:
            call.reject(
                "Invalid call. Supported calls: google#createRestoreCredential, google#getRestoreCredential, google#clearRestoreCredential"
            )
        }
    }

    @objc func logout(_ call: CAPPluginCall) {
        guard let provider = call.getString("provider") else {
            call.reject("Missing provider")
            return
        }

        switch provider {
        case "google":
            guard let gProvider = googleProvider else {
                call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                return
            }
            gProvider.logout { result in
                self.handleLogoutResult(result, call: call)
            }
        case "apple":
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            apple.logout(clearCachedUserInfo: call.getBool("clearCachedUserInfo") ?? false) { result in
                self.handleLogoutResult(result, call: call)
            }
        default:
            call.reject("Invalid provider")
        }
    }

    @objc func refresh(_ call: CAPPluginCall) {
        guard let provider = call.getString("provider") else {
            call.reject("Missing provider")
            return
        }

        switch provider {
        case "google":
            guard let gProvider = googleProvider else {
                call.reject("Google Sign-In provider is disabled. Dependencies are not available. Ensure Google Sign-In dependencies are included in your Podfile")
                return
            }
            gProvider.refresh { result in
                self.handleRefreshResult(result, call: call)
            }
        case "apple":
            guard isProviderEnabledInConfig("apple") else {
                call.reject("Apple Sign-In provider is disabled in capacitor.config")
                return
            }
            apple.refresh { result in
                self.handleRefreshResult(result, call: call)
            }
        default:
            call.reject("Invalid provider")
        }
    }

    @objc func handleRedirectCallback(_ call: CAPPluginCall) {
        call.reject("handleRedirectCallback is only available on web")
    }

    @objc func decodeIdToken(_ call: CAPPluginCall) {
        let idToken = call.getString("idToken") ?? call.getString("token")
        guard let idToken = idToken, !idToken.isEmpty else {
            call.reject("idToken (or token) is required")
            return
        }
        do {
            let claims = try self.decodeJwtClaims(idToken: idToken)
            call.resolve(["claims": claims])
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    @objc func getAccessTokenExpirationDate(_ call: CAPPluginCall) {
        guard let ms = call.getDouble("accessTokenExpirationDate") else {
            call.reject("accessTokenExpirationDate is required")
            return
        }
        let date = Date(timeIntervalSince1970: ms / 1000.0)
        call.resolve(["date": ISO8601DateFormatter().string(from: date)])
    }

    @objc func isAccessTokenAvailable(_ call: CAPPluginCall) {
        let token = call.getString("accessToken")
        call.resolve(["isAvailable": (token?.isEmpty == false)])
    }

    @objc func isAccessTokenExpired(_ call: CAPPluginCall) {
        guard let ms = call.getDouble("accessTokenExpirationDate") else {
            call.reject("accessTokenExpirationDate is required")
            return
        }
        let nowMs = Date().timeIntervalSince1970 * 1000.0
        call.resolve(["isExpired": ms <= nowMs])
    }

    @objc func isRefreshTokenAvailable(_ call: CAPPluginCall) {
        let token = call.getString("refreshToken")
        call.resolve(["isAvailable": (token?.isEmpty == false)])
    }

    @objc func openSecureWindow(_ call: CAPPluginCall) {
        guard let urlString = call.getString("authEndpoint") else {
            call.reject("authEndpoint is required")
            return
        }

        guard let url = URL(string: urlString) else {
            call.reject("Invalid URL")
            return
        }

        guard let redirectUri = call.getString("redirectUri") else {
            call.reject("Redirect URI is required")
            return
        }

        guard let callbackScheme = URL(string: redirectUri)?.scheme, !callbackScheme.isEmpty else {
            call.reject("redirectUri must include a URL scheme")
            return
        }

        startWebAuthSession(
            call: call,
            url: url,
            callbackURLScheme: callbackScheme,
            redirectPrefix: redirectUri,
            prefersEphemeral: false,
            resultKey: "redirectedUri"
        )
    }

    @objc func openAuthSession(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url") else {
            call.reject("url is required")
            return
        }

        guard let url = URL(string: urlString) else {
            call.reject("Invalid URL")
            return
        }

        guard let callbackURLScheme = call.getString("callbackURLScheme"), !callbackURLScheme.isEmpty else {
            call.reject("callbackURLScheme is required")
            return
        }

        let prefersEphemeral = call.getBool("prefersEphemeralSession") ?? false

        startWebAuthSession(
            call: call,
            url: url,
            callbackURLScheme: callbackURLScheme,
            redirectPrefix: nil,
            prefersEphemeral: prefersEphemeral,
            resultKey: "callbackURL"
        )
    }

    private func startWebAuthSession(
        call: CAPPluginCall,
        url: URL,
        callbackURLScheme: String,
        redirectPrefix: String?,
        prefersEphemeral: Bool,
        resultKey: String
    ) {
        if webAuthSessionCall != nil {
            call.reject("Another auth session is already in progress")
            return
        }

        webAuthSessionCall = call
        webAuthSessionRedirectPrefix = redirectPrefix
        webAuthSessionResultKey = resultKey

        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackURLScheme) { callbackURL, error in
                let activeCall = self.webAuthSessionCall
                let expectedPrefix = self.webAuthSessionRedirectPrefix
                let resolveKey = self.webAuthSessionResultKey

                self.webAuthSessionCall = nil
                self.webAuthSessionRedirectPrefix = nil

                guard let activeCall = activeCall else {
                    return
                }

                if let error = error {
                    self.rejectWebAuthSessionCall(activeCall, error: error)
                    return
                }

                guard let callbackURL = callbackURL else {
                    activeCall.reject("No callback URL received")
                    return
                }

                if let expectedPrefix = expectedPrefix, !callbackURL.absoluteString.hasPrefix(expectedPrefix) {
                    activeCall.reject(
                        "Redirect URI does not match, expected " + expectedPrefix + " but got " + callbackURL.absoluteString
                    )
                    return
                }

                activeCall.resolve([resolveKey: callbackURL.absoluteString])
            }

            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = prefersEphemeral
            session.start()
        }
    }

    private func rejectWebAuthSessionCall(_ call: CAPPluginCall, error: Error) {
        let cancelled = isUserCancelledError(error)
        call.reject(error.localizedDescription, cancelled ? SocialLoginPlugin.userCancelledCode : nil, error)
    }

    private func decodeJwtClaims(idToken: String) throws -> [String: Any] {
        let parts = idToken.split(separator: ".")
        if parts.count < 2 {
            throw NSError(domain: "SocialLogin", code: -1, userInfo: [NSLocalizedDescriptionKey: "Invalid JWT"])
        }
        let payload = String(parts[1])
        guard let data = base64UrlDecode(payload) else {
            throw NSError(domain: "SocialLogin", code: -2, userInfo: [NSLocalizedDescriptionKey: "Invalid JWT payload encoding"])
        }
        let obj = try JSONSerialization.jsonObject(with: data)
        return obj as? [String: Any] ?? [:]
    }

    private func base64UrlDecode(_ value: String) -> Data? {
        var base64 = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padding = 4 - (base64.count % 4)
        if padding < 4 {
            base64 += String(repeating: "=", count: padding)
        }
        return Data(base64Encoded: base64)
    }

    private func handleLogoutResult<T>(_ result: Result<T, Error>, call: CAPPluginCall) {
        switch result {
        case .success:
            call.resolve()
        case .failure(let error):
            call.reject(error.localizedDescription)
        }
    }

    private func handleRefreshResult<T>(_ result: Result<T, Error>, call: CAPPluginCall) {
        switch result {
        case .success(let response):
            if let user = response as? SocialLoginUser {
                call.resolve([
                    "accessToken": user.accessToken,
                    "idToken": user.idToken ?? NSNull(),
                    "refreshToken": user.refreshToken ?? NSNull(),
                    "expiresIn": user.expiresIn ?? NSNull()
                ])
            } else {
                call.reject("Invalid refresh response")
            }
        case .failure(let error):
            call.reject(error.localizedDescription)
        }
    }

    private func handleCurrentUserResult<T>(_ result: Result<T?, Error>, call: CAPPluginCall) {
        switch result {
        case .success(let response):
            if let user = response as? SocialLoginUser {
                call.resolve([
                    "accessToken": user.accessToken,
                    "idToken": user.idToken as Any,
                    "refreshToken": user.refreshToken as Any,
                    "expiresIn": user.expiresIn as Any
                ])
            } else {
                call.reject("User not logged in")
            }
        case .failure(let error):
            call.reject(error.localizedDescription)
        }
    }

    private func handleLoginResult<T>(_ result: Result<T, Error>, call: CAPPluginCall) {
        switch result {
        case .success(let response):
            if let appleResponse = response as? AppleProviderResponse {
                let accessTokenObject = appleResponse.accessToken.map { accessToken in
                    [
                        "token": accessToken.token
                        // Add other AccessToken fields if needed
                    ]
                }

                let profileObject: [String: Any] = [
                    "user": appleResponse.profile.user,
                    "email": appleResponse.profile.email ?? "",
                    "givenName": appleResponse.profile.givenName ?? "",
                    "familyName": appleResponse.profile.familyName ?? ""
                ]

                var appleResult: [String: Any] = [
                    "accessToken": accessTokenObject ?? NSNull(),
                    "profile": profileObject,
                    "idToken": appleResponse.idToken ?? ""
                ]

                if let authorizationCode = appleResponse.authorizationCode {
                    appleResult["authorizationCode"] = authorizationCode
                }

                call.resolve([
                    "provider": "apple",
                    "result": appleResult
                ])
            } else if let googleResponse = response as? GoogleLoginResponse {
                if let serverAuthCode = googleResponse.serverAuthCode {
                    let googleResult: [String: Any] = [
                        "serverAuthCode": serverAuthCode,
                        "responseType": "offline"
                    ]
                    call.resolve([
                        "provider": "google",
                        "result": googleResult
                    ])
                    return
                }
                let accessToken: [String: Any] = [
                    "token": googleResponse.authentication.accessToken,
                    "refreshToken": googleResponse.authentication.refreshToken as Any,
                    "userId": googleResponse.id ?? ""
                ]
                let profile: [String: Any] = [
                    "email": googleResponse.email ?? "",
                    "familyName": googleResponse.familyName ?? "",
                    "givenName": googleResponse.givenName ?? "",
                    "id": googleResponse.id ?? "",
                    "name": googleResponse.name ?? "",
                    "imageUrl": googleResponse.imageUrl ?? ""
                ]
                let googleResult: [String: Any] = [
                    "accessToken": accessToken,
                    "idToken": googleResponse.authentication.idToken ?? "",
                    "profile": profile,
                    "responseType": "online"
                ]
                call.resolve([
                    "provider": "google",
                    "result": googleResult
                ])
            } else {
                call.reject("Unsupported provider response")
            }
        case .failure(let error):
            rejectLoginError(call, error: error)
        }
    }
}

extension SocialLoginPlugin {
    private func isUserCancelledError(_ error: Error) -> Bool {
        let nsError = error as NSError
        let description = nsError.localizedDescription.lowercased()

        if description.contains("cancelled") || description.contains("canceled") {
            return true
        }

        if description.contains("access_denied") || description.contains("access denied") {
            return true
        }

        if nsError.domain == ASWebAuthenticationSessionError.errorDomain && nsError.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
            return true
        }

        if nsError.domain == ASAuthorizationError.errorDomain && nsError.code == ASAuthorizationError.canceled.rawValue {
            return true
        }

        #if canImport(GoogleSignIn)
        if nsError.domain == kGIDSignInErrorDomain && nsError.code == SocialLoginPlugin.googleSignInCancelledCode {
            return true
        }
        #endif

        return false
    }

    private func rejectLoginError(_ call: CAPPluginCall, error: Error) {
        let cancelled = isUserCancelledError(error)
        call.reject(error.localizedDescription, cancelled ? SocialLoginPlugin.userCancelledCode : nil, error)
    }
}

extension SocialLoginPlugin: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return self.bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}

struct SocialLoginUser {
    let accessToken: String
    let idToken: String?
    let refreshToken: String?
    let expiresIn: Int?
}
