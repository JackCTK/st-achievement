package cc.ctkplayground.steamtracker.ui.auth

import cc.ctkplayground.steamtracker.data.ApiException

enum class AuthFlow {
    Login,
    Register,
}

enum class AuthErrorKind {
    Credentials,
    InvalidInput,
    UsernameTaken,
    Network,
    System,
}

fun classifyAuthError(error: Throwable, flow: AuthFlow): AuthErrorKind {
    val api = error as? ApiException ?: return AuthErrorKind.System
    if (api.code == "network" || api.status == 0) return AuthErrorKind.Network
    return when (flow) {
        AuthFlow.Login -> when (api.status) {
            401 -> AuthErrorKind.Credentials
            400, 422 -> AuthErrorKind.InvalidInput
            else -> AuthErrorKind.System
        }
        AuthFlow.Register -> when (api.status) {
            401 -> AuthErrorKind.Credentials
            409 -> AuthErrorKind.UsernameTaken
            400, 422 -> AuthErrorKind.InvalidInput
            else -> AuthErrorKind.System
        }
    }
}

/** Server text that is safe to show. Drops raw HTTP status lines. */
fun ApiException.readableServerMessage(): String? {
    val text = message?.trim().orEmpty()
    if (text.isEmpty() || text.length > 180) return null
    if (text.startsWith("HTTP ", ignoreCase = true)) return null
    return text
}
