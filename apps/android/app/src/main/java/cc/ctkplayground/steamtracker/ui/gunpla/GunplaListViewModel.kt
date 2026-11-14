package cc.ctkplayground.steamtracker.ui.gunpla

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.GunplaKitSummary
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GunplaListUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val creating: Boolean = false,
    val error: String? = null,
    val kits: List<GunplaKitSummary> = emptyList(),
    val createName: String = "",
    val createOpen: Boolean = false,
    val deleteTarget: GunplaKitSummary? = null,
    val deleting: Boolean = false,
)

class GunplaListViewModel(
    application: Application,
    private val repository: TrackerRepository,
) : AndroidViewModel(application) {
    private val _state = MutableStateFlow(GunplaListUiState())
    val state: StateFlow<GunplaListUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            val hasData = _state.value.kits.isNotEmpty()
            _state.update {
                it.copy(loading = !hasData, refreshing = hasData, error = null)
            }
            try {
                val kits = repository.listGunplaKits()
                _state.update {
                    it.copy(loading = false, refreshing = false, kits = kits)
                }
            } catch (e: ApiException) {
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = e.message ?: getApplication<Application>().getString(R.string.gunpla_load_failed),
                    )
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = e.message ?: getApplication<Application>().getString(R.string.gunpla_load_failed),
                    )
                }
            }
        }
    }

    fun openCreate() {
        _state.update { it.copy(createOpen = true, createName = "", error = null) }
    }

    fun closeCreate() {
        _state.update { it.copy(createOpen = false, createName = "") }
    }

    fun onCreateNameChange(value: String) {
        _state.update { it.copy(createName = value) }
    }

    fun createKit(onCreated: (Int) -> Unit) {
        val name = _state.value.createName.trim()
        if (name.isEmpty()) {
            _state.update {
                it.copy(error = getApplication<Application>().getString(R.string.gunpla_enter_name))
            }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(creating = true, error = null) }
            try {
                val app = getApplication<Application>()
                val sectionNames = listOf(
                    app.getString(R.string.gunpla_section_head),
                    app.getString(R.string.gunpla_section_torso),
                    app.getString(R.string.gunpla_section_left_arm),
                    app.getString(R.string.gunpla_section_right_arm),
                    app.getString(R.string.gunpla_section_left_leg),
                    app.getString(R.string.gunpla_section_right_leg),
                    app.getString(R.string.gunpla_section_extras),
                )
                val kit = repository.createGunplaKit(name, sectionNames)
                _state.update { it.copy(creating = false, createOpen = false, createName = "") }
                refresh()
                onCreated(kit.id)
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        creating = false,
                        error = e.message ?: getApplication<Application>().getString(R.string.gunpla_save_failed),
                    )
                }
            }
        }
    }

    fun requestDelete(kit: GunplaKitSummary) {
        _state.update { it.copy(deleteTarget = kit) }
    }

    fun cancelDelete() {
        _state.update { it.copy(deleteTarget = null) }
    }

    fun confirmDelete() {
        val target = _state.value.deleteTarget ?: return
        viewModelScope.launch {
            _state.update { it.copy(deleting = true, error = null) }
            try {
                repository.deleteGunplaKit(target.id)
                _state.update { it.copy(deleting = false, deleteTarget = null) }
                refresh()
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        deleting = false,
                        error = e.message ?: getApplication<Application>().getString(R.string.gunpla_save_failed),
                    )
                }
            }
        }
    }

    companion object {
        fun factory(app: Application, repository: TrackerRepository) =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T =
                    GunplaListViewModel(app, repository) as T
            }
    }
}
