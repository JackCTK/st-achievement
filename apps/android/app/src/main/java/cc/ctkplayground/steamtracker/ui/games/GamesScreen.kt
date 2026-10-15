package cc.ctkplayground.steamtracker.ui.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.data.OwnedGameSearchResult
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.formatPlaytime
import cc.ctkplayground.steamtracker.ui.dashboard.GameRow

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GamesScreen(
    state: GamesUiState,
    onBack: () -> Unit,
    onQueryChange: (String) -> Unit,
    onAdd: (Int) -> Unit,
    onRemove: (Int) -> Unit,
    onOpenGame: (Int) -> Unit,
) {
    val trackedIds = state.games.map { it.appId }.toSet()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Games") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            OutlinedTextField(
                value = state.query,
                onValueChange = onQueryChange,
                label = { Text("Search owned Steam games") },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                enabled = !state.busy,
            )

            if (state.error != null) {
                ErrorText(state.error)
            }

            when {
                state.loading -> LoadingBox()
                state.query.isNotBlank() -> {
                    LazyColumn(
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (state.searching) {
                            item { Text("Searching…") }
                        }
                        items(state.searchResults, key = { it.appId }) { result ->
                            SearchRow(
                                result = result,
                                alreadyTracked = result.appId in trackedIds,
                                busy = state.busy,
                                onAdd = { onAdd(result.appId) },
                            )
                        }
                        if (!state.searching && state.searchResults.isEmpty()) {
                            item { Text("No matches") }
                        }
                    }
                }
                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(state.games, key = { it.appId }) { game ->
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                GameRow(
                                    game = game,
                                    onClick = { onOpenGame(game.appId) },
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(
                                    onClick = { onRemove(game.appId) },
                                    enabled = !state.busy,
                                ) {
                                    Icon(
                                        Icons.Default.Delete,
                                        contentDescription = "Remove",
                                        tint = MaterialTheme.colorScheme.error,
                                    )
                                }
                            }
                        }
                        if (state.games.isEmpty()) {
                            item {
                                Text("No tracked games. Search above to add one.")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SearchRow(
    result: OwnedGameSearchResult,
    alreadyTracked: Boolean,
    busy: Boolean,
    onAdd: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(result.name, style = MaterialTheme.typography.bodyLarge)
            Text(
                result.playtimeMinutes.formatPlaytime(),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
            )
        }
        if (alreadyTracked) {
            Text("Tracked", color = MaterialTheme.colorScheme.primary)
        } else {
            IconButton(onClick = onAdd, enabled = !busy) {
                Icon(Icons.Default.Add, contentDescription = "Add")
            }
        }
    }
}
