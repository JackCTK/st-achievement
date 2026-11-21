package cc.ctkplayground.steamtracker.ui.ebooks

import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.Ebook
import cc.ctkplayground.steamtracker.ui.components.CtkConfirmDialog
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.formatPercent
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EbookLibraryScreen(
    state: EbookLibraryUiState,
    onOpen: (Int) -> Unit,
    onFilter: (FolderFilter) -> Unit,
    onRefresh: () -> Unit,
    onRequestDelete: (Ebook) -> Unit,
    onToggleOffline: (Ebook) -> Unit,
    onCancelDelete: () -> Unit,
    onConfirmDelete: () -> Unit,
    bottomBar: @Composable () -> Unit = {},
) {
    LaunchedEffect(Unit) {
        onRefresh()
    }

    state.deleteTarget?.let { target ->
        val bookTitle = target.title.ifBlank { target.originalFilename }
        CtkConfirmDialog(
            title = stringResource(R.string.ebooks_remove_header),
            body = stringResource(R.string.ebooks_remove_body, bookTitle),
            confirmLabel = stringResource(R.string.action_delete),
            cancelLabel = stringResource(R.string.action_cancel),
            confirming = state.deleting,
            onConfirm = onConfirmDelete,
            onDismiss = onCancelDelete,
        )
    }

    Scaffold(
        bottomBar = bottomBar,
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.ebooks_title)) },
                actions = {
                    IconButton(
                        onClick = onRefresh,
                        enabled = !state.loading && !state.refreshing && !state.deleting,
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

                    FolderFilterDropdown(
                        state = state,
                        onFilter = onFilter,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                    )

                    if (state.offlineOnly) {
                        Text(
                            stringResource(R.string.ebooks_offline_only),
                            modifier = Modifier.padding(horizontal = 16.dp),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
                        )
                    }

                    if (state.error != null && !state.offlineOnly) {
                        ErrorText(state.error)
                    }

                    LazyColumn(
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        items(state.ebooks, key = { it.id }) { ebook ->
                            EbookRow(
                                ebook = ebook,
                                deleting = state.deleting,
                                saved = ebook.id in state.savedIds,
                                saving = ebook.id in state.savingIds,
                                onClick = { onOpen(ebook.id) },
                                onDelete = { onRequestDelete(ebook) },
                                onToggleOffline = { onToggleOffline(ebook) },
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FolderFilterDropdown(
    state: EbookLibraryUiState,
    onFilter: (FolderFilter) -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val options = buildList {
        add(FolderFilter.All to stringResource(R.string.ebooks_filter_all, state.totalCount))
        add(
            FolderFilter.Unfiled to stringResource(
                R.string.ebooks_filter_unfiled,
                state.unfiledCount,
            ),
        )
        state.folders.forEach { folder ->
            add(FolderFilter.Folder(folder.id) to "${folder.name} (${folder.ebookCount})")
        }
    }
    val selectedLabel = options.firstOrNull { (filter, _) ->
        when (val current = state.filter) {
            FolderFilter.All -> filter is FolderFilter.All
            FolderFilter.Unfiled -> filter is FolderFilter.Unfiled
            is FolderFilter.Folder -> filter is FolderFilter.Folder && filter.id == current.id
        }
    }?.second ?: options.firstOrNull()?.second.orEmpty()

    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = it },
        modifier = modifier,
    ) {
        OutlinedTextField(
            value = selectedLabel,
            onValueChange = {},
            readOnly = true,
            singleLine = true,
            label = { Text(stringResource(R.string.ebooks_filter_label)) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(MenuAnchorType.PrimaryNotEditable),
        )
        ExposedDropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            options.forEach { (filter, label) ->
                DropdownMenuItem(
                    text = { Text(label) },
                    onClick = {
                        expanded = false
                        onFilter(filter)
                    },
                )
            }
        }
    }
}

@Composable
private fun EbookRow(
    ebook: Ebook,
    deleting: Boolean,
    saved: Boolean,
    saving: Boolean,
    onClick: () -> Unit,
    onDelete: () -> Unit,
    onToggleOffline: () -> Unit,
) {
    val colors = CtkTheme.colors
    var menuOpen by remember { mutableStateOf(false) }
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.weight(1f)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .pointerInput(deleting, saving) {
                        detectTapGestures(
                            onTap = { if (!deleting && !saving) onClick() },
                            onLongPress = { if (!deleting && !saving) menuOpen = true },
                        )
                    },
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
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            ebook.title.ifBlank { ebook.originalFilename },
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            modifier = Modifier.weight(1f),
                        )
                        if (saving) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                            )
                        } else if (saved) {
                            Text(
                                stringResource(R.string.ebooks_offline_badge),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                    Text(
                        buildString {
                            append(if (ebook.isAlbum) "Album" else "PDF")
                            if (ebook.pageCount > 0) {
                                append(" · page ${ebook.currentPage}/${ebook.pageCount}")
                            }
                            if (ebook.fileSizeBytes > 0) {
                                append(" · ${ebook.fileSizeBytes.formatBytes()}")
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
            }
            DropdownMenu(
                expanded = menuOpen,
                onDismissRequest = { menuOpen = false },
            ) {
                DropdownMenuItem(
                    text = {
                        Text(
                            stringResource(
                                if (saved) R.string.ebooks_saved_offline else R.string.ebooks_save_offline,
                            ),
                        )
                    },
                    onClick = {
                        menuOpen = false
                        onToggleOffline()
                    },
                )
            }
        }
        IconButton(
            onClick = onDelete,
            enabled = !deleting && !saving,
        ) {
            Icon(
                Icons.Default.Delete,
                contentDescription = stringResource(R.string.ebooks_remove),
                tint = colors.watchlist,
            )
        }
    }
}

private fun Long.formatBytes(): String {
    if (this < 1024) return "$this B"
    val kb = this / 1024.0
    if (kb < 1024) return "%.0f KB".format(kb)
    return "%.1f MB".format(kb / 1024.0)
}
