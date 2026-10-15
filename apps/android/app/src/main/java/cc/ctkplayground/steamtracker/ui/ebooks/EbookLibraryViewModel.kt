package cc.ctkplayground.steamtracker.ui.ebooks

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.Ebook
import cc.ctkplayground.steamtracker.data.EbookFolder
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface FolderFilter {
    data object All : FolderFilter
    data object Unfiled : FolderFilter
    data class Folder(val id: Int) : FolderFilter
}

data class EbookLibraryUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val ebooks: List<Ebook> = emptyList(),
    val folders: List<EbookFolder> = emptyList(),
    val filter: FolderFilter = FolderFilter.All,
) {
    val visible: List<Ebook>
        get() = when (val f = filter) {
            FolderFilter.All -> ebooks
            FolderFilter.Unfiled -> ebooks.filter { it.folderId == null }
            is FolderFilter.Folder -> ebooks.filter { it.folderId == f.id }
        }
}

class EbookLibraryViewModel(
    private val repository: TrackerRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(EbookLibraryUiState())
    val state: StateFlow<EbookLibraryUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                val ebooks = repository.listEbooks()
                val folders = repository.listEbookFolders()
                _state.update {
                    it.copy(loading = false, ebooks = ebooks, folders = folders)
                }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(loading = false, error = e.message ?: "Failed to load ebooks")
                }
            }
        }
    }

    fun setFilter(filter: FolderFilter) {
        _state.update { it.copy(filter = filter) }
    }

    fun toggleRead(ebook: Ebook) {
        viewModelScope.launch {
            try {
                val updated = repository.markEbookRead(ebook.id, !ebook.isRead)
                _state.update { state ->
                    state.copy(
                        error = null,
                        ebooks = state.ebooks.map { if (it.id == updated.id) updated else it },
                    )
                }
            } catch (e: ApiException) {
                _state.update { it.copy(error = e.message) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(error = e.message ?: "Failed to update read status")
                }
            }
        }
    }

    companion object {
        fun factory(repository: TrackerRepository) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return EbookLibraryViewModel(repository) as T
            }
        }
    }
}
