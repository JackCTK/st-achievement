package cc.ctkplayground.steamtracker.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.AuthUser
import cc.ctkplayground.steamtracker.data.TrackerRepository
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
    private val repository: TrackerRepository,
) : ViewModel() {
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
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Login failed")
                }
            }
        }
    }

    fun register(username: String, password: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val user = repository.register(username.trim(), password)
                _state.update { it.copy(loading = false, user = user) }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Register failed")
                }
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
        _state.update { AuthUiState(bootstrapped = true) }
    }

    companion object {
        fun factory(repository: TrackerRepository) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return AuthViewModel(repository) as T
            }
        }
    }
}
