package cc.ctkplayground.steamtracker.ui.dashboard

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.DashboardSummary
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DashboardUiState(
    val loading: Boolean = true,
    val syncing: Boolean = false,
    val error: String? = null,
    val summary: DashboardSummary? = null,
)

class DashboardViewModel(
    private val repository: TrackerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(DashboardUiState())
    val state: StateFlow<DashboardUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val summary = repository.dashboard()
                _state.update { it.copy(loading = false, summary = summary) }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Failed to load dashboard")
                }
            }
        }
    }

    fun syncAll() {
        viewModelScope.launch {
            _state.update { it.copy(syncing = true, error = null) }
            try {
                repository.syncAll()
                val summary = repository.dashboard()
                _state.update { it.copy(syncing = false, summary = summary) }
            } catch (e: ApiException) {
                _state.update { it.copy(syncing = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(syncing = false, error = e.message ?: "Sync failed")
                }
            }
        }
    }

    companion object {
        fun factory(repository: TrackerRepository) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return DashboardViewModel(repository) as T
            }
        }
    }
}
