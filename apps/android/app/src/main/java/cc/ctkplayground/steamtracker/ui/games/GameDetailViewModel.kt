package cc.ctkplayground.steamtracker.ui.games

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.AchievementItem
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.TrackedGame
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GameDetailUiState(
    val loading: Boolean = true,
    val syncing: Boolean = false,
    val error: String? = null,
    val game: TrackedGame? = null,
    val achievements: List<AchievementItem> = emptyList(),
    val rareThreshold: Double = 10.0,
    val query: String = "",
    val status: String? = null,
    val rareOnly: Boolean = false,
    val hiddenOnly: Boolean = false,
)

class GameDetailViewModel(
    private val appId: Int,
    private val repository: TrackerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(GameDetailUiState())
    val state: StateFlow<GameDetailUiState> = _state.asStateFlow()
    private var filterJob: Job? = null

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            load(showLoading = false)
        }
    }

    private suspend fun load(showLoading: Boolean) {
        if (showLoading) {
            _state.update { it.copy(loading = true, error = null) }
        }
        try {
            val game = repository.getGame(appId)
            val current = _state.value
            val achievements = repository.getAchievements(
                appId = appId,
                q = current.query,
                status = current.status,
                rare = current.rareOnly,
                hidden = current.hiddenOnly,
            )
            _state.update {
                it.copy(
                    loading = false,
                    game = game,
                    achievements = achievements.achievements,
                    rareThreshold = achievements.rareThreshold,
                )
            }
        } catch (e: ApiException) {
            _state.update { it.copy(loading = false, error = e.message) }
        } catch (e: Exception) {
            _state.update {
                it.copy(loading = false, error = e.message ?: "Failed to load game")
            }
        }
    }

    fun onQueryChange(query: String) {
        _state.update { it.copy(query = query) }
        debounceReload()
    }

    fun setStatus(status: String?) {
        _state.update { it.copy(status = status) }
        viewModelScope.launch { load(showLoading = false) }
    }

    fun toggleRare() {
        _state.update { it.copy(rareOnly = !it.rareOnly) }
        viewModelScope.launch { load(showLoading = false) }
    }

    fun toggleHidden() {
        _state.update { it.copy(hiddenOnly = !it.hiddenOnly) }
        viewModelScope.launch { load(showLoading = false) }
    }

    private fun debounceReload() {
        filterJob?.cancel()
        filterJob = viewModelScope.launch {
            delay(300)
            load(showLoading = false)
        }
    }

    fun sync() {
        viewModelScope.launch {
            _state.update { it.copy(syncing = true, error = null) }
            try {
                repository.syncGame(appId)
                load(showLoading = false)
                _state.update { it.copy(syncing = false) }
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
        fun factory(appId: Int, repository: TrackerRepository) =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    return GameDetailViewModel(appId, repository) as T
                }
            }
    }
}
