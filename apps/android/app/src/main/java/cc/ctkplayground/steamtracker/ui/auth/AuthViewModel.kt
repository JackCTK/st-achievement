package cc.ctkplayground.steamtracker.ui.auth

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.AuthUser
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AuthUiState(
    val loading: Boolean = false,
    val error: String? = null,
    val user: AuthUser? = null,
    val bootstrapped: Boolean = false,
)

class AuthViewModel(
    application: Application,
    private val repository: TrackerRepository,
) : AndroidViewModel(application) {
    private val _state = MutableStateFlow(AuthUiState())
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    init {
        bootstrap()
    }

    fun bootstrap() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            val user = repository.bootstrap()
            _state.update {
                it.copy(loading = false, user = user, bootstrapped = true)
            }
        }
    }

    fun login(username: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val user = repository.login(username.trim(), password)
                _state.update { it.copy(loading = false, user = user) }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                _state.update { it.copy(loading = false, error = failureMessage(e, AuthFlow.Login)) }
            }
        }
    }

    fun register(username: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val user = repository.register(username.trim(), password)
                _state.update { it.copy(loading = false, user = user) }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                _state.update { it.copy(loading = false, error = failureMessage(e, AuthFlow.Register)) }
            }
        }
    }

    fun linkSteam(steamId: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val user = repository.linkSteam(steamId.trim())
                _state.update { it.copy(loading = false, user = user) }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Failed to link Steam")
                }
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            repository.logout()
            _state.update { AuthUiState(bootstrapped = true) }
        }
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }

    fun onUnauthorized() {
        _state.update { current ->
            // Login 401 used to land here and wipe the error just set on the form.
            if (current.user == null) current.copy(bootstrapped = true)
            else AuthUiState(bootstrapped = true)
        }
    }

    private fun failureMessage(error: Throwable, flow: AuthFlow): String {
        val kind = classifyAuthError(error, flow)
        val readable = (error as? ApiException)?.readableServerMessage()
        val res = getApplication<Application>().resources
        return when (kind) {
            AuthErrorKind.Credentials -> res.getString(R.string.auth_error_credentials)
            AuthErrorKind.Network -> res.getString(R.string.auth_error_network)
            AuthErrorKind.System -> res.getString(R.string.auth_error_system)
            AuthErrorKind.UsernameTaken -> res.getString(R.string.auth_error_username_taken)
            AuthErrorKind.InvalidInput -> readable ?: res.getString(R.string.auth_error_invalid)
        }
    }

    companion object {
        fun factory(application: Application, repository: TrackerRepository) =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    return AuthViewModel(application, repository) as T
                }
            }
    }
}
