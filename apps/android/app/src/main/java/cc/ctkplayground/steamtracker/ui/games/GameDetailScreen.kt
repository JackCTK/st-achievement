package cc.ctkplayground.steamtracker.ui.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.data.AchievementItem
import cc.ctkplayground.steamtracker.data.displayIcon
import cc.ctkplayground.steamtracker.ui.components.CompletionBar
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.formatPlaytime
import coil.compose.AsyncImage

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GameDetailScreen(
    state: GameDetailUiState,
    onBack: () -> Unit,
    onSync: () -> Unit,
    onQueryChange: (String) -> Unit,
    onStatus: (String?) -> Unit,
    onToggleRare: () -> Unit,
    onToggleHidden: () -> Unit,
) {
    val game = state.game

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(game?.name ?: "Game") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = onSync, enabled = !state.syncing && !state.loading) {
                        Icon(Icons.Default.Refresh, contentDescription = "Sync")
                    }
                },
            )
        },
    ) { padding ->
        when {
            state.loading && game == null -> LoadingBox(Modifier.padding(padding))
            state.error != null && game == null -> ErrorText(state.error, Modifier.padding(padding))
            game == null -> ErrorText("Game not found", Modifier.padding(padding))
            else -> {
                LazyColumn(
                    Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        AsyncImage(
                            model = game.headerImage,
                            contentDescription = game.name,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(140.dp),
                            contentScale = ContentScale.Crop,
                        )
                    }
                    item {
                        Text(
                            "Playtime ${game.playtimeMinutes.formatPlaytime()}",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        CompletionBar(
                            percent = game.completion,
                            unlocked = game.achievementsUnlocked,
                            total = game.achievementsTotal,
                        )
                    }
                    if (state.error != null) {
                        item { ErrorText(state.error) }
                    }
                    item {
                        OutlinedTextField(
                            value = state.query,
                            onValueChange = onQueryChange,
                            label = { Text("Search achievements") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = state.status == null,
                                onClick = { onStatus(null) },
                                label = { Text("All") },
                            )
                            FilterChip(
                                selected = state.status == "unlocked",
                                onClick = { onStatus("unlocked") },
                                label = { Text("Unlocked") },
                            )
                            FilterChip(
                                selected = state.status == "locked",
                                onClick = { onStatus("locked") },
                                label = { Text("Locked") },
                            )
                        }
                    }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = state.rareOnly,
                                onClick = onToggleRare,
                                label = { Text("Rare") },
                            )
                            FilterChip(
                                selected = state.hiddenOnly,
                                onClick = onToggleHidden,
                                label = { Text("Hidden") },
                            )
                        }
                    }
                    items(state.achievements, key = { it.apiName }) { item ->
                        AchievementRow(item, state.rareThreshold)
                    }
                    if (state.achievements.isEmpty()) {
                        item { Text("No achievements match filters") }
                    }
                }
            }
        }
    }
}

@Composable
private fun AchievementRow(item: AchievementItem, rareThreshold: Double) {
    val rare = (item.globalPercent ?: 100.0) <= rareThreshold
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AsyncImage(
            model = item.displayIcon(),
            contentDescription = item.displayName,
            modifier = Modifier.size(48.dp),
        )
        Column(Modifier.weight(1f)) {
            Text(
                item.displayName.ifBlank { item.apiName },
                fontWeight = FontWeight.Medium,
            )
            if (item.description.isNotBlank()) {
                Text(
                    item.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.75f),
                )
            }
            val meta = buildList {
                add(if (item.unlocked) "Unlocked" else "Locked")
                item.globalPercent?.let { add("${"%.1f".format(it)}% global") }
                if (rare) add("Rare")
                if (item.hidden) add("Hidden")
            }.joinToString(" · ")
            Text(
                meta,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f),
            )
        }
    }
}
