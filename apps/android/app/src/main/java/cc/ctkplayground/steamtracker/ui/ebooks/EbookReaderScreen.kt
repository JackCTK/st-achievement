package cc.ctkplayground.steamtracker.ui.ebooks

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import coil.ImageLoader
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlinx.coroutines.flow.distinctUntilChanged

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
    var showChrome by remember { mutableStateOf(true) }
    val ebook = state.ebook
    val title = ebook?.title?.ifBlank { ebook.originalFilename } ?: "Reader"

    Scaffold(
        topBar = {
            if (showChrome) {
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
            }
        },
        bottomBar = {
            if (showChrome && state.pageCount > 0 && ebook?.isAlbum != true) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.surface)
                        .padding(8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = onPrev, enabled = state.currentPage > 1) {
                        Icon(Icons.AutoMirrored.Filled.NavigateBefore, contentDescription = "Previous")
                    }
                    Text("${state.currentPage} / ${state.pageCount}")
                    IconButton(
                        onClick = onNext,
                        enabled = state.currentPage < state.pageCount,
                    ) {
                        Icon(Icons.AutoMirrored.Filled.NavigateNext, contentDescription = "Next")
                    }
                }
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
                        onToggleChrome = { showChrome = !showChrome },
                    )
                }
                state.pageBitmap != null -> {
                    val bitmap = state.pageBitmap
                    Box(
                        Modifier
                            .fillMaxSize()
                            .pointerInput(state.currentPage, state.pageCount) {
                                detectTapGestures { offset ->
                                    val w = size.width
                                    when {
                                        offset.x < w * 0.28f -> onPrev()
                                        offset.x > w * 0.72f -> onNext()
                                        else -> showChrome = !showChrome
                                    }
                                }
                            }
                            .verticalScroll(rememberScrollState()),
                        contentAlignment = Alignment.TopCenter,
                    ) {
                        Image(
                            bitmap = bitmap.asImageBitmap(),
                            contentDescription = "Page ${state.currentPage}",
                            modifier = Modifier.fillMaxWidth(),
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

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun AlbumPager(
    state: EbookReaderUiState,
    imageUrl: (Int) -> String,
    imageLoader: ImageLoader,
    onPageChange: (Int) -> Unit,
    onToggleChrome: () -> Unit,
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

    LaunchedEffect(pagerState) {
        snapshotFlow { pagerState.currentPage }.distinctUntilChanged().collect { index ->
            onPageChange(index + 1)
        }
    }

    HorizontalPager(
        state = pagerState,
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                detectTapGestures(onTap = { onToggleChrome() })
            },
    ) { page ->
        val image = images[page]
        AsyncImage(
            model = ImageRequest.Builder(context)
                .data(imageUrl(image.id))
                .crossfade(true)
                .build(),
            imageLoader = imageLoader,
            contentDescription = image.originalFilename,
            modifier = Modifier.fillMaxSize(),
            contentScale = ContentScale.Fit,
        )
    }
}
