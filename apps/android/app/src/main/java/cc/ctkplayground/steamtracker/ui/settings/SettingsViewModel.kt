package cc.ctkplayground.steamtracker.ui.settings

import android.app.Application
import android.widget.Toast
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.SteamTrackerApp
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
    val theme: String = "system",
    val error: String? = null,
    val saved: Boolean = false,
)

class SettingsViewModel(
    application: Application,
    private val repository: TrackerRepository,
) : AndroidViewModel(application) {
    private val _state = MutableStateFlow(SettingsUiState())
    val state: StateFlow<SettingsUiState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val locale = repository.currentLocale()
            val theme = repository.currentTheme()
            _state.update { it.copy(loading = false, locale = locale, theme = theme) }
        }
    }

    fun selectLocale(locale: String) {
        if (locale == _state.value.locale) return
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, saved = false, locale = locale) }
            try {
                val config = repository.updateLocale(locale)
                _state.update {
                    it.copy(
                        saving = false,
                        locale = config.locale,
                        // Keep local theme selection — locale API must not reset theme toggle.
                        saved = true,
                    )
                }
                toastSaved()
                // Apply after toast so Activity recreate does not swallow feedback.
                repository.applyLocale(config.locale)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                val previous = repository.currentLocale()
                _state.update {
                    it.copy(
                        saving = false,
                        locale = previous,
                        error = e.message ?: "Failed to update language",
                        saved = false,
                    )
                }
            }
        }
    }

    fun selectTheme(theme: String) {
        if (theme == _state.value.theme) return
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, saved = false, theme = theme) }
            try {
                val config = repository.updateTheme(theme)
                _state.update {
                    it.copy(
                        saving = false,
                        theme = config.theme,
                        saved = true,
                    )
                }
                toastSaved()
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                // Keep local theme selection; ThemeStore already applied it.
                _state.update {
                    it.copy(
                        saving = false,
                        error = e.message ?: "Failed to update theme",
                        saved = false,
                    )
                }
            }
        }
    }

    private fun toastSaved() {
        Toast.makeText(
            getApplication(),
            getApplication<Application>().getString(R.string.settings_prefs_saved),
            Toast.LENGTH_SHORT,
        ).show()
    }

    companion object {
        fun factory(repository: TrackerRepository): ViewModelProvider.Factory =
            viewModelFactory {
                initializer {
                    val app = (this[ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY]
                        as SteamTrackerApp)
                    SettingsViewModel(app, repository)
                }
            }
    }
}
