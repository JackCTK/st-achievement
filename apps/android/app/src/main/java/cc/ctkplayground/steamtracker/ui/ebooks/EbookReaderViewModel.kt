package cc.ctkplayground.steamtracker.ui.ebooks

import android.app.Application
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.data.ApiException
import cc.ctkplayground.steamtracker.data.Ebook
import cc.ctkplayground.steamtracker.data.EbookImage
import cc.ctkplayground.steamtracker.data.TrackerRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

data class EbookReaderUiState(
    val loading: Boolean = true,
    val rendering: Boolean = false,
    val error: String? = null,
    val ebook: Ebook? = null,
    val pageCount: Int = 0,
    val currentPage: Int = 1,
    val pageBitmap: Bitmap? = null,
    val albumImages: List<EbookImage> = emptyList(),
    val loadPercent: Int? = null,
)

class EbookReaderViewModel(
    application: Application,
    private val ebookId: Int,
    private val repository: TrackerRepository,
) : AndroidViewModel(application) {
    private val _state = MutableStateFlow(EbookReaderUiState())
    val state: StateFlow<EbookReaderUiState> = _state.asStateFlow()

    private var pdfRenderer: PdfRenderer? = null
    private var pdfFd: ParcelFileDescriptor? = null
    private var progressJob: Job? = null
    private var renderJob: Job? = null

    init {
        open()
    }

    fun open() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null, loadPercent = 0) }
            try {
                val ebook = repository.getEbook(ebookId)
                if (ebook.isAlbum) {
                    val images = repository.listEbookImages(ebookId)
                    val page = ebook.currentPage.coerceIn(1, images.size.coerceAtLeast(1))
                    _state.update {
                        it.copy(
                            loading = false,
                            ebook = ebook,
                            albumImages = images,
                            pageCount = images.size,
                            currentPage = page,
                            loadPercent = null,
                        )
                    }
                } else {
                    val cacheFile = File(getApplication<Application>().cacheDir, "ebooks/$ebookId.pdf")
                    if (!cacheFile.exists() || cacheFile.length() == 0L) {
                        _state.update { it.copy(loadPercent = 10) }
                        withContext(Dispatchers.IO) {
                            repository.downloadEbookPdf(ebookId, cacheFile)
                        }
                    }
                    _state.update { it.copy(loadPercent = 80) }
                    openPdf(cacheFile, ebook)
                }
            } catch (e: ApiException) {
                _state.update { it.copy(loading = false, error = e.message, loadPercent = null) }
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        loading = false,
                        error = e.message ?: "Failed to open ebook",
                        loadPercent = null,
                    )
                }
            }
        }
    }

    private suspend fun openPdf(file: File, ebook: Ebook) = withContext(Dispatchers.IO) {
        closePdfLocked()
        val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        val renderer = PdfRenderer(fd)
        pdfFd = fd
        pdfRenderer = renderer
        val pageCount = renderer.pageCount
        val page = ebook.currentPage.coerceIn(1, pageCount.coerceAtLeast(1))
        withContext(Dispatchers.Main) {
            _state.update {
                it.copy(
                    loading = false,
                    ebook = ebook,
                    pageCount = pageCount,
                    currentPage = page,
                    loadPercent = null,
                )
            }
        }
        renderPage(page)
        if (ebook.pageCount != pageCount) {
            runCatching { repository.updateEbookProgress(ebookId, page, pageCount) }
        }
    }

    fun goToPage(page: Int) {
        val count = _state.value.pageCount
        if (count <= 0) return
        val next = page.coerceIn(1, count)
        if (_state.value.ebook?.isAlbum == true) {
            _state.update { it.copy(currentPage = next) }
            scheduleProgressSave(next, count)
            return
        }
        renderPage(next)
        scheduleProgressSave(next, count)
    }

    fun nextPage() = goToPage(_state.value.currentPage + 1)

    fun prevPage() = goToPage(_state.value.currentPage - 1)

    private fun renderPage(page: Int) {
        renderJob?.cancel()
        renderJob = viewModelScope.launch(Dispatchers.IO) {
            val renderer = pdfRenderer ?: return@launch
            _state.update { it.copy(rendering = true, currentPage = page) }
            try {
                renderer.openPage(page - 1).use { pdfPage ->
                    val scale = 2f
                    val width = (pdfPage.width * scale).toInt().coerceAtLeast(1)
                    val height = (pdfPage.height * scale).toInt().coerceAtLeast(1)
                    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                    pdfPage.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    if (!isActive) {
                        bitmap.recycle()
                        return@launch
                    }
                    val previous = _state.value.pageBitmap
                    _state.update {
                        it.copy(pageBitmap = bitmap, rendering = false, currentPage = page)
                    }
                    previous?.recycle()
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(rendering = false, error = e.message ?: "Failed to render page")
                }
            }
        }
    }

    private fun scheduleProgressSave(page: Int, pageCount: Int) {
        progressJob?.cancel()
        progressJob = viewModelScope.launch {
            delay(500)
            try {
                val updated = repository.updateEbookProgress(ebookId, page, pageCount)
                _state.update { it.copy(ebook = updated) }
            } catch (_: Exception) {
                // Keep reading if progress sync fails.
            }
        }
    }

    fun imageUrl(imageId: Int): String = repository.ebookImageUrl(ebookId, imageId)

    fun httpClient() = repository.httpClient()

    private fun closePdfLocked() {
        pdfRenderer?.close()
        pdfFd?.close()
        pdfRenderer = null
        pdfFd = null
    }

    override fun onCleared() {
        progressJob?.cancel()
        renderJob?.cancel()
        _state.value.pageBitmap?.recycle()
        closePdfLocked()
        super.onCleared()
    }

    companion object {
        fun factory(
            application: Application,
            ebookId: Int,
            repository: TrackerRepository,
        ) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return EbookReaderViewModel(application, ebookId, repository) as T
            }
        }
    }
}
