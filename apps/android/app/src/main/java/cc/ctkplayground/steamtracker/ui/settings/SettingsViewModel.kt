package cc.ctkplayground.steamtracker.ui.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SettingsUiState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val locale: String = "en",
    val error: String? = null,
    val saved: Boolean = false,
)

class SettingsViewModel(
    private val repository: TrackerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(SettingsUiState())
    val state: StateFlow<SettingsUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val locale = repository.currentLocale()
            _state.update { it.copy(loading = false, locale = locale) }
        }
    }

    fun selectLocale(locale: String) {
        if (locale == _state.value.locale) return
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, saved = false, locale = locale) }
            try {
                val config = repository.updateLocale(locale)
                _state.update {
                    it.copy(saving = false, locale = config.locale, saved = true)
                }
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                val previous = repository.currentLocale()
                _state.update {
                    it.copy(
                        saving = false,
                        locale = previous,
                        error = e.message ?: "Failed to update language",
                    )
                }
            }
        }
    }

    companion object {
        fun factory(repository: TrackerRepository) =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    return SettingsViewModel(repository) as T
                }
            }
    }
}
