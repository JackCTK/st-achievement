package cc.ctkplayground.steamtracker.ui.ebooks

import android.app.Application
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import cc.ctkplayground.steamtracker.R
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
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.max
import kotlin.math.min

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
    private var prefetchJob: Job? = null
    private val pdfMutex = Mutex()

    /** Access-ordered LRU of rendered pages (keys are 1-based page numbers). */
    private val pageCache = object : LinkedHashMap<Int, Bitmap>(PAGE_CACHE_CAPACITY + 2, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, Bitmap>?): Boolean {
            if (size <= PAGE_CACHE_CAPACITY) return false
            val bitmap = eldest?.value ?: return true
            if (bitmap !== _state.value.pageBitmap && !bitmap.isRecycled) {
                bitmap.recycle()
            }
            return true
        }
    }

    init {
        open()
    }

    fun open() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null, loadPercent = 0) }
            val offline = withContext(Dispatchers.IO) { repository.readOfflineEbook(ebookId) }
            if (offline != null) {
                openOffline(offline)
                return@launch
            }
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

    private suspend fun openOffline(meta: cc.ctkplayground.steamtracker.data.OfflineEbookMeta) {
        val ebook = meta.toEbook()
        if (ebook.isAlbum) {
            val images = meta.toImages()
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
            val file = repository.offlinePdf(ebookId)
            if (file == null) {
                _state.update {
                    it.copy(
                        loading = false,
                        error = getApplication<Application>().getString(R.string.ebooks_saved_missing),
                        loadPercent = null,
                    )
                }
                return
            }
            openPdf(file, ebook)
        }
        refreshOfflineDetails()
    }

    private fun refreshOfflineDetails() {
        viewModelScope.launch {
            runCatching {
                val remote = repository.getEbook(ebookId)
                repository.refreshOfflineDetails(remote)
            }
        }
    }

    private suspend fun openPdf(file: File, ebook: Ebook) = withContext(Dispatchers.IO) {
        val page: Int
        val pageCount: Int
        pdfMutex.withLock {
            closePdfLocked()
            clearPageCacheLocked(recycleDisplayed = false)
            val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            val renderer = PdfRenderer(fd)
            pdfFd = fd
            pdfRenderer = renderer
            pageCount = renderer.pageCount
            page = ebook.currentPage.coerceIn(1, pageCount.coerceAtLeast(1))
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
        }
        showPage(page)
        if (ebook.pageCount != pageCount) {
            repository.writeOfflineProgress(ebookId, page, pageCount)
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
        showPage(next)
        scheduleProgressSave(next, count)
    }

    fun nextPage() = goToPage(_state.value.currentPage + 1)

    fun prevPage() = goToPage(_state.value.currentPage - 1)

    private fun showPage(page: Int) {
        renderJob?.cancel()
        renderJob = viewModelScope.launch(Dispatchers.IO) {
            val cached = pdfMutex.withLock { pageCache[page] }
            if (cached != null && !cached.isRecycled) {
                _state.update {
                    it.copy(pageBitmap = cached, rendering = false, currentPage = page)
                }
                prefetchAround(page)
                return@launch
            }

            _state.update { it.copy(rendering = true, currentPage = page) }
            val bitmap = renderPageBitmap(page) ?: run {
                if (isActive) {
                    _state.update {
                        it.copy(rendering = false, error = it.error ?: "Failed to render page")
                    }
                }
                return@launch
            }
            if (!isActive) {
                bitmap.recycle()
                return@launch
            }
            pdfMutex.withLock {
                pageCache[page] = bitmap
            }
            _state.update {
                it.copy(pageBitmap = bitmap, rendering = false, currentPage = page)
            }
            prefetchAround(page)
        }
    }

    private fun prefetchAround(centerPage: Int) {
        prefetchJob?.cancel()
        prefetchJob = viewModelScope.launch(Dispatchers.IO) {
            val count = _state.value.pageCount
            if (count <= 0) return@launch
            val neighbors = listOf(centerPage - 1, centerPage + 1, centerPage - 2, centerPage + 2)
                .filter { it in 1..count && it != centerPage }
            for (page in neighbors) {
                if (!isActive) return@launch
                val hit = pdfMutex.withLock { pageCache[page] }
                if (hit != null && !hit.isRecycled) continue
                val bitmap = renderPageBitmap(page) ?: continue
                if (!isActive) {
                    bitmap.recycle()
                    return@launch
                }
                pdfMutex.withLock {
                    if (pageCache.containsKey(page)) {
                        bitmap.recycle()
                    } else {
                        pageCache[page] = bitmap
                    }
                }
            }
        }
    }

    private suspend fun renderPageBitmap(page: Int): Bitmap? = pdfMutex.withLock {
        val renderer = pdfRenderer ?: return null
        try {
            renderer.openPage(page - 1).use { pdfPage ->
                val (width, height) = pagePixelSize(pdfPage)
                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                pdfPage.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                bitmap
            }
        } catch (e: Exception) {
            _state.update {
                it.copy(error = e.message ?: "Failed to render page")
            }
            null
        }
    }

    private fun pagePixelSize(pdfPage: PdfRenderer.Page): Pair<Int, Int> {
        val maxEdge = targetMaxEdge().toFloat()
        val pageWidth = pdfPage.width.toFloat().coerceAtLeast(1f)
        val pageHeight = pdfPage.height.toFloat().coerceAtLeast(1f)
        val scale = min(maxEdge / pageWidth, maxEdge / pageHeight).coerceAtMost(MAX_UPSCALE)
        val width = (pageWidth * scale).toInt().coerceAtLeast(1)
        val height = (pageHeight * scale).toInt().coerceAtLeast(1)
        return width to height
    }

    private fun targetMaxEdge(): Int {
        val metrics = getApplication<Application>().resources.displayMetrics
        val screenEdge = max(metrics.widthPixels, metrics.heightPixels)
        return (screenEdge * RENDER_SCREEN_FACTOR).toInt().coerceIn(MIN_MAX_EDGE, MAX_MAX_EDGE)
    }

    private fun scheduleProgressSave(page: Int, pageCount: Int) {
        progressJob?.cancel()
        progressJob = viewModelScope.launch {
            delay(500)
            val local = withContext(Dispatchers.IO) {
                repository.writeOfflineProgress(ebookId, page, pageCount)
            }
            if (local != null) {
                _state.update { state ->
                    state.copy(
                        ebook = state.ebook?.copy(
                            currentPage = local.currentPage,
                            pageCount = local.pageCount,
                            percentComplete = local.percentComplete,
                        ),
                    )
                }
            }
            try {
                val updated = repository.updateEbookProgress(ebookId, page, pageCount)
                _state.update { it.copy(ebook = updated) }
                repository.refreshOfflineDetails(updated)
            } catch (_: Exception) {
                // The page is already stored on the device when this book was saved.
            }
        }
    }

    fun imageUrl(imageId: Int): String {
        val local = repository.offlineImage(ebookId, imageId)
        return if (local != null) {
            android.net.Uri.fromFile(local).toString()
        } else {
            repository.ebookImageUrl(ebookId, imageId)
        }
    }

    fun httpClient() = repository.httpClient()

    private fun clearPageCacheLocked(recycleDisplayed: Boolean) {
        val displayed = _state.value.pageBitmap
        for ((_, bitmap) in pageCache) {
            if (!recycleDisplayed && bitmap === displayed) continue
            if (!bitmap.isRecycled) bitmap.recycle()
        }
        pageCache.clear()
        if (recycleDisplayed) {
            _state.update { it.copy(pageBitmap = null) }
        }
    }

    private fun closePdfLocked() {
        pdfRenderer?.close()
        pdfFd?.close()
        pdfRenderer = null
        pdfFd = null
    }

    override fun onCleared() {
        progressJob?.cancel()
        renderJob?.cancel()
        prefetchJob?.cancel()
        runBlocking {
            pdfMutex.withLock {
                clearPageCacheLocked(recycleDisplayed = true)
                closePdfLocked()
            }
        }
        super.onCleared()
    }

    companion object {
        private const val PAGE_CACHE_CAPACITY = 5
        private const val RENDER_SCREEN_FACTOR = 1.25f
        private const val MIN_MAX_EDGE = 1280
        private const val MAX_MAX_EDGE = 2560
        private const val MAX_UPSCALE = 3f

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
