package cc.ctkplayground.steamtracker.ui.ebooks

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.Ebook
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.formatPercent

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EbookLibraryScreen(
    state: EbookLibraryUiState,
    onBack: () -> Unit,
    onOpen: (Int) -> Unit,
    onFilter: (FolderFilter) -> Unit,
    onRefresh: () -> Unit,
    onToggleRead: (Ebook) -> Unit,
) {
    // Re-fetch whenever this screen is shown (including after leaving the reader).
    LaunchedEffect(Unit) {
        onRefresh()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.ebooks_title)) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.action_back),
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = onRefresh,
                        enabled = !state.loading && !state.refreshing,
                    ) {
                        Icon(
                            Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.action_refresh),
                        )
                    }
                },
            )
        },
    ) { padding ->
        when {
            state.loading && state.ebooks.isEmpty() -> LoadingBox(Modifier.padding(padding))
            state.error != null && state.ebooks.isEmpty() -> {
                Column(Modifier.padding(padding)) {
                    ErrorText(state.error)
                    Text(
                        stringResource(R.string.ebooks_retry),
                        modifier = Modifier
                            .padding(16.dp)
                            .clickable(onClick = onRefresh),
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
            else -> {
                Column(
                    Modifier
                        .fillMaxSize()
                        .padding(padding),
                ) {
                    if (state.refreshing) {
                        LinearProgressIndicator(Modifier.fillMaxWidth())
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = state.filter is FolderFilter.All,
                            onClick = { onFilter(FolderFilter.All) },
                            label = {
                                Text(stringResource(R.string.ebooks_filter_all, state.totalCount))
                            },
                        )
                        FilterChip(
                            selected = state.filter is FolderFilter.Unfiled,
                            onClick = { onFilter(FolderFilter.Unfiled) },
                            label = {
                                Text(
                                    stringResource(
                                        R.string.ebooks_filter_unfiled,
                                        state.unfiledCount,
                                    ),
                                )
                            },
                        )
                        state.folders.forEach { folder ->
                            FilterChip(
                                selected = state.filter is FolderFilter.Folder &&
                                    (state.filter as FolderFilter.Folder).id == folder.id,
                                onClick = { onFilter(FolderFilter.Folder(folder.id)) },
                                label = { Text("${folder.name} (${folder.ebookCount})") },
                            )
                        }
                    }

                    if (state.error != null) {
                        ErrorText(state.error)
                    }

                    LazyColumn(
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        items(state.ebooks, key = { it.id }) { ebook ->
                            EbookRow(
                                ebook = ebook,
                                onClick = { onOpen(ebook.id) },
                                onToggleRead = { onToggleRead(ebook) },
                            )
                        }
                        if (state.ebooks.isEmpty()) {
                            item {
                                Text(stringResource(R.string.ebooks_empty))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun EbookRow(
    ebook: Ebook,
    onClick: () -> Unit,
    onToggleRead: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = if (ebook.isAlbum) {
                Icons.Default.PhotoLibrary
            } else {
                Icons.AutoMirrored.Filled.MenuBook
            },
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
        )
        Column(Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    ebook.title.ifBlank { ebook.originalFilename },
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (ebook.isRead) {
                    Text(
                        "READ",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            Text(
                buildString {
                    append(if (ebook.isAlbum) "Album" else "PDF")
                    if (ebook.pageCount > 0) {
                        append(" · page ${ebook.currentPage}/${ebook.pageCount}")
                    }
                    append(" · ${ebook.percentComplete.formatPercent()}%")
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
            )
            LinearProgressIndicator(
                progress = { (ebook.percentComplete / 100.0).toFloat().coerceIn(0f, 1f) },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 6.dp),
            )
        }
        IconButton(onClick = onToggleRead) {
            Icon(
                imageVector = if (ebook.isRead) {
                    Icons.Default.CheckCircle
                } else {
                    Icons.Default.RadioButtonUnchecked
                },
                contentDescription = if (ebook.isRead) "Mark unread" else "Mark read",
                tint = if (ebook.isRead) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurface.copy(alpha = 0.45f)
                },
            )
        }
    }
}
