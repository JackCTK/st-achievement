package cc.ctkplayground.steamtracker.ui.ebooks

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.NavigateBefore
import androidx.compose.material.icons.automirrored.filled.NavigateNext
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlin.math.abs
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

private const val MIN_SCALE = 1f
private const val MAX_SCALE = 5f
private const val SNAP_SCALE = 1.05f
private const val PAGE_SWIPE_THRESHOLD_PX = 140f
/** Left/right zones for double-tap page turn. */
private const val EDGE_FRACTION = 0.35f

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun EbookReaderScreen(
    state: EbookReaderUiState,
    onBack: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onGoToPage: (Int) -> Unit,
    imageUrl: (Int) -> String,
    imageLoader: ImageLoader,
) {
    val ebook = state.ebook
    val title = ebook?.title?.ifBlank { ebook.originalFilename } ?: "Reader"

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(title, maxLines = 1)
                        if (state.pageCount > 0) {
                            Text(
                                "${state.currentPage} / ${state.pageCount}",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
        bottomBar = {
            if (state.pageCount > 0) {
                ReaderBottomBar(
                    currentPage = state.currentPage,
                    pageCount = state.pageCount,
                    onPrev = onPrev,
                    onNext = onNext,
                )
            }
        },
    ) { padding ->
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding)
                .background(Color.Black),
        ) {
            when {
                state.loading -> {
                    Column(
                        Modifier.align(Alignment.Center),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        CircularProgressIndicator(color = Color.White)
                        state.loadPercent?.let {
                            LinearProgressIndicator(
                                progress = { it / 100f },
                                modifier = Modifier
                                    .fillMaxWidth(0.5f)
                                    .padding(horizontal = 24.dp),
                            )
                            Text("Loading $it%", color = Color.White)
                        }
                    }
                }
                state.error != null && ebook == null -> {
                    ErrorText(state.error, Modifier.align(Alignment.Center))
                }
                ebook?.isAlbum == true -> {
                    AlbumPager(
                        state = state,
                        imageUrl = imageUrl,
                        imageLoader = imageLoader,
                        onPageChange = onGoToPage,
                        onPrev = onPrev,
                        onNext = onNext,
                    )
                }
                state.pageBitmap != null -> {
                    val bitmap = state.pageBitmap
                    ZoomableContent(
                        pageKey = state.currentPage,
                        onSwipePrev = onPrev,
                        onSwipeNext = onNext,
                        onDoubleTapPrev = onPrev,
                        onDoubleTapNext = onNext,
                    ) {
                        Image(
                            bitmap = bitmap.asImageBitmap(),
                            contentDescription = "Page ${state.currentPage}",
                            modifier = Modifier
                                .fillMaxWidth()
                                .wrapContentHeight(),
                            contentScale = ContentScale.FillWidth,
                        )
                    }
                    if (state.rendering) {
                        CircularProgressIndicator(
                            Modifier.align(Alignment.Center),
                            color = Color.White,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ReaderBottomBar(
    currentPage: Int,
    pageCount: Int,
    onPrev: () -> Unit,
    onNext: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface)
            .padding(8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = onPrev, enabled = currentPage > 1) {
            Icon(Icons.AutoMirrored.Filled.NavigateBefore, contentDescription = "Previous")
        }
        Text("$currentPage / $pageCount")
        IconButton(onClick = onNext, enabled = currentPage < pageCount) {
            Icon(Icons.AutoMirrored.Filled.NavigateNext, contentDescription = "Next")
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun AlbumPager(
    state: EbookReaderUiState,
    imageUrl: (Int) -> String,
    imageLoader: ImageLoader,
    onPageChange: (Int) -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
) {
    val images = state.albumImages
    if (images.isEmpty()) {
        Text("Empty album", color = Color.White, modifier = Modifier.padding(24.dp))
        return
    }
    val pagerState = rememberPagerState(
        initialPage = (state.currentPage - 1).coerceIn(0, images.lastIndex),
        pageCount = { images.size },
    )
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var currentZoom by remember { mutableFloatStateOf(1f) }
    var pageOverflows by remember { mutableStateOf(false) }

    fun goPrev() {
        scope.launch {
            if (pagerState.currentPage > 0) {
                pagerState.animateScrollToPage(pagerState.currentPage - 1)
            } else {
                onPrev()
            }
        }
    }

    fun goNext() {
        scope.launch {
            if (pagerState.currentPage < images.lastIndex) {
                pagerState.animateScrollToPage(pagerState.currentPage + 1)
            } else {
                onNext()
            }
        }
    }

    LaunchedEffect(pagerState) {
        snapshotFlow { pagerState.currentPage }.distinctUntilChanged().collect { index ->
            currentZoom = 1f
            pageOverflows = false
            onPageChange(index + 1)
        }
    }

    LaunchedEffect(state.currentPage) {
        val target = (state.currentPage - 1).coerceIn(0, images.lastIndex)
        if (pagerState.currentPage != target) {
            pagerState.scrollToPage(target)
        }
    }

    HorizontalPager(
        state = pagerState,
        modifier = Modifier.fillMaxSize(),
        // Disable pager swipe while zoomed or while the page is taller than the screen
        // so vertical scroll isn't stolen by the pager.
        userScrollEnabled = currentZoom <= SNAP_SCALE && !pageOverflows,
    ) { page ->
        val image = images[page]
        ZoomableContent(
            pageKey = page,
            onSwipePrev = ::goPrev,
            onSwipeNext = ::goNext,
            onDoubleTapPrev = ::goPrev,
            onDoubleTapNext = ::goNext,
            canSwipePages = true,
            onScaleChange = { scale ->
                if (page == pagerState.currentPage) currentZoom = scale
            },
            onOverflowChange = { overflows ->
                if (page == pagerState.currentPage) pageOverflows = overflows
            },
        ) {
            AsyncImage(
                model = ImageRequest.Builder(context)
                    .data(imageUrl(image.id))
                    .crossfade(true)
                    .build(),
                imageLoader = imageLoader,
                contentDescription = image.originalFilename,
                modifier = Modifier
                    .fillMaxWidth()
                    .wrapContentHeight(),
                contentScale = ContentScale.FillWidth,
            )
        }
    }
}

@Composable
private fun ZoomableContent(
    pageKey: Any,
    onSwipePrev: () -> Unit,
    onSwipeNext: () -> Unit,
    onDoubleTapPrev: () -> Unit,
    onDoubleTapNext: () -> Unit,
    canSwipePages: Boolean = true,
    onScaleChange: (Float) -> Unit = {},
    onOverflowChange: (Boolean) -> Unit = {},
    content: @Composable BoxScope.() -> Unit,
) {
    var scale by remember(pageKey) { mutableFloatStateOf(1f) }
    var offset by remember(pageKey) { mutableStateOf(Offset.Zero) }
    var containerSize by remember { mutableStateOf(Size.Zero) }
    var contentSize by remember { mutableStateOf(Size.Zero) }

    LaunchedEffect(pageKey) {
        scale = 1f
        offset = Offset.Zero
        onScaleChange(1f)
    }

    LaunchedEffect(contentSize, containerSize, scale) {
        onOverflowChange(contentOverflows(contentSize, containerSize, scale))
        offset = clampOffset(offset, scale, contentSize, containerSize)
    }

    Box(
        Modifier
            .fillMaxSize()
            .clipToBounds()
            .onSizeChanged { containerSize = it.toSize() }
            .pointerInput(pageKey) {
                detectTapGestures(
                    onDoubleTap = { tapOffset ->
                        val w = size.width.toFloat()
                        when {
                            tapOffset.x < w * EDGE_FRACTION -> onDoubleTapPrev()
                            tapOffset.x > w * (1f - EDGE_FRACTION) -> onDoubleTapNext()
                            else -> onDoubleTapNext()
                        }
                    },
                )
            }
            .pointerInput(pageKey, containerSize, contentSize) {
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    var zoom = scale
                    var pan = offset
                    var multiTouch = false
                    var horizontalTravel = 0f
                    var verticalTravel = 0f

                    do {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed }
                        if (pressed.isEmpty()) break
                        if (pressed.size >= 2) multiTouch = true

                        val zoomChange = event.calculateZoom()
                        val panChange = event.calculatePan()
                        val moved = event.changes.any { it.positionChanged() }
                        if (!moved) continue

                        val overflows = contentOverflows(contentSize, containerSize, zoom)
                        val zooming = multiTouch || zoomChange != 1f
                        val primarilyVertical = abs(panChange.y) >= abs(panChange.x)

                        when {
                            zooming || zoom > SNAP_SCALE -> {
                                zoom = (zoom * zoomChange).coerceIn(MIN_SCALE, MAX_SCALE)
                                if (zoom <= SNAP_SCALE &&
                                    !contentOverflows(contentSize, containerSize, MIN_SCALE)
                                ) {
                                    zoom = MIN_SCALE
                                    pan = Offset.Zero
                                } else {
                                    pan = clampOffset(pan + panChange, zoom, contentSize, containerSize)
                                }
                                scale = zoom
                                offset = pan
                                onScaleChange(scale)
                                pressed.forEach { it.consume() }
                            }
                            overflows && primarilyVertical -> {
                                pan = clampOffset(pan + panChange, zoom, contentSize, containerSize)
                                offset = pan
                                verticalTravel += panChange.y
                                pressed.forEach { it.consume() }
                            }
                            canSwipePages -> {
                                horizontalTravel += panChange.x
                                verticalTravel += panChange.y
                                pressed.forEach { it.consume() }
                            }
                        }
                    } while (true)

                    if (scale < SNAP_SCALE && !contentOverflows(contentSize, containerSize, MIN_SCALE)) {
                        scale = MIN_SCALE
                        offset = Offset.Zero
                        onScaleChange(scale)
                    }

                    if (
                        canSwipePages &&
                        !multiTouch &&
                        scale <= SNAP_SCALE &&
                        abs(horizontalTravel) > PAGE_SWIPE_THRESHOLD_PX &&
                        abs(horizontalTravel) > abs(verticalTravel)
                    ) {
                        if (horizontalTravel > 0) onSwipePrev() else onSwipeNext()
                    }
                }
            },
        contentAlignment = Alignment.TopCenter,
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .wrapContentHeight()
                .onSizeChanged { contentSize = it.toSize() }
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    translationX = offset.x
                    translationY = offset.y
                    // Scale/pan from the top so tall pages scroll naturally downward.
                    transformOrigin = TransformOrigin(0.5f, 0f)
                },
            content = content,
        )
    }
}

private fun contentOverflows(content: Size, container: Size, scale: Float): Boolean {
    if (content.width <= 0f || content.height <= 0f) return false
    if (container.width <= 0f || container.height <= 0f) return false
    return content.width * scale > container.width + 1f ||
        content.height * scale > container.height + 1f
}

/**
 * Clamp pan for top-centered transform origin.
 * Positive Y moves content down; negative Y reveals the bottom of a tall page.
 */
private fun clampOffset(
    offset: Offset,
    scale: Float,
    content: Size,
    container: Size,
): Offset {
    if (content.width <= 0f || content.height <= 0f || container.width <= 0f || container.height <= 0f) {
        return Offset.Zero
    }
    val scaledW = content.width * scale
    val scaledH = content.height * scale
    val maxX = ((scaledW - container.width) / 2f).coerceAtLeast(0f)
    // Top-anchored: 0 shows the top; minY (negative) scrolls down to the bottom.
    val minY = (container.height - scaledH).coerceAtMost(0f)
    val maxY = 0f
    return Offset(
        x = offset.x.coerceIn(-maxX, maxX),
        y = offset.y.coerceIn(minY, maxY),
    )
}
