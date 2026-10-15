package cc.ctkplayground.steamtracker.ui.games

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.OwnedGameSearchResult
import cc.ctkplayground.steamtracker.data.TrackedGame
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GamesUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val games: List<TrackedGame> = emptyList(),
    val query: String = "",
    val searchResults: List<OwnedGameSearchResult> = emptyList(),
    val searching: Boolean = false,
)

class GamesViewModel(
    private val repository: TrackerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(GamesUiState())
    val state: StateFlow<GamesUiState> = _state.asStateFlow()
    private var searchJob: Job? = null

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val games = repository.listGames()
                _state.update { it.copy(loading = false, games = games) }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Failed to load games")
                }
            }
        }
    }

    fun onQueryChange(query: String) {
        _state.update { it.copy(query = query) }
        searchJob?.cancel()
        if (query.isBlank()) {
            _state.update { it.copy(searchResults = emptyList(), searching = false) }
            return
        }
        searchJob = viewModelScope.launch {
            delay(350)
            _state.update { it.copy(searching = true, error = null) }
            try {
                val results = repository.searchGames(query)
                _state.update { it.copy(searching = false, searchResults = results) }
            } catch (e: ApiException) {
                _state.update { it.copy(searching = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(searching = false, error = e.message ?: "Search failed")
                }
            }
        }
    }

    fun addGame(appId: Int) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null) }
            try {
                repository.addGame(appId)
                val games = repository.listGames()
                _state.update {
                    it.copy(
                        busy = false,
                        games = games,
                        query = "",
                        searchResults = emptyList(),
                    )
                }
            } catch (e: ApiException) {
                _state.update { it.copy(busy = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(busy = false, error = e.message ?: "Failed to add game")
                }
            }
        }
    }

    fun removeGame(appId: Int) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null) }
            try {
                repository.removeGame(appId)
                _state.update {
                    it.copy(
                        busy = false,
                        games = it.games.filterNot { g -> g.appId == appId },
                    )
                }
            } catch (e: ApiException) {
                _state.update { it.copy(busy = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(busy = false, error = e.message ?: "Failed to remove game")
                }
            }
        }
    }

    companion object {
        fun factory(repository: TrackerRepository) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return GamesViewModel(repository) as T
            }
        }
    }
}
