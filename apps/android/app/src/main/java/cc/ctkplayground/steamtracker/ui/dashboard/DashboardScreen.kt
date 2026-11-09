package cc.ctkplayground.steamtracker.ui.dashboard

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.AuthUser
import cc.ctkplayground.steamtracker.data.TrackedGame
import cc.ctkplayground.steamtracker.ui.components.CompletionBar
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.components.formatPercent
import coil.compose.AsyncImage

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    user: AuthUser,
    state: DashboardUiState,
    onOpenGames: () -> Unit,
    onOpenEbooks: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenGame: (Int) -> Unit,
    onSyncAll: () -> Unit,
    onRefresh: () -> Unit,
    onLogout: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(user.personaName.ifBlank { user.username })
                        Text(
                            stringResource(R.string.dashboard_title),
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                },
                actions = {
                    IconButton(onClick = onOpenEbooks) {
                        Icon(
                            Icons.AutoMirrored.Filled.MenuBook,
                            contentDescription = stringResource(R.string.nav_ebooks),
                        )
                    }
                    IconButton(onClick = onOpenGames) {
                        Icon(
                            Icons.Default.SportsEsports,
                            contentDescription = stringResource(R.string.nav_games),
                        )
                    }
                    IconButton(onClick = onOpenSettings) {
                        Icon(
                            Icons.Default.Settings,
                            contentDescription = stringResource(R.string.action_settings),
                        )
                    }
                    IconButton(onClick = onSyncAll, enabled = !state.syncing && !state.loading) {
                        Icon(
                            Icons.Default.Refresh,
                            contentDescription = stringResource(R.string.action_sync_all),
                        )
                    }
                    IconButton(onClick = onLogout) {
                        Icon(
                            Icons.AutoMirrored.Filled.Logout,
                            contentDescription = stringResource(R.string.action_logout),
                        )
                    }
                },
            )
        },
    ) { padding ->
        when {
            state.loading && state.summary == null -> LoadingBox(Modifier.padding(padding))
            state.error != null && state.summary == null -> {
                Column(Modifier.padding(padding)) {
                    ErrorText(state.error)
                    Text(
                        "Tap refresh icon or pull to retry",
                        modifier = Modifier
                            .padding(horizontal = 16.dp)
                            .clickable(onClick = onRefresh),
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
            else -> {
                val summary = state.summary ?: return@Scaffold
                LazyColumn(
                    Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    if (state.error != null) {
                        item { ErrorText(state.error, Modifier.fillMaxWidth()) }
                    }
                    item {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            StatChip("Games", summary.trackedCount.toString(), Modifier.weight(1f))
                            StatChip(
                                "Unlocked",
                                "${summary.achievementsUnlocked}/${summary.achievementsTotal}",
                                Modifier.weight(1f),
                            )
                            StatChip(
                                "Complete",
                                "${summary.completionPercent.formatPercent()}%",
                                Modifier.weight(1f),
                            )
                        }
                    }
                    if (summary.nearComplete.isNotEmpty()) {
                        item {
                            Text("Near 100%", style = MaterialTheme.typography.titleMedium)
                        }
                        items(summary.nearComplete, key = { "near-${it.appId}" }) { game ->
                            GameRow(game, onClick = { onOpenGame(game.appId) })
                        }
                    }
                    if (summary.recentlyPlayed.isNotEmpty()) {
                        item {
                            Text("Recently played", style = MaterialTheme.typography.titleMedium)
                        }
                        items(summary.recentlyPlayed, key = { "recent-${it.appId}" }) { game ->
                            GameRow(game, onClick = { onOpenGame(game.appId) })
                        }
                    }
                    if (summary.trackedCount == 0) {
                        item {
                            Text(
                                "No tracked games yet. Open Games to add some.",
                                modifier = Modifier
                                    .clickable(onClick = onOpenGames)
                                    .padding(8.dp),
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatChip(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier
            .padding(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
        Text(label, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun GameRow(
    game: TrackedGame,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AsyncImage(
            model = game.headerImage,
            contentDescription = game.name,
            modifier = Modifier.size(width = 96.dp, height = 36.dp),
            contentScale = ContentScale.Crop,
        )
        Column(Modifier.weight(1f)) {
            Text(game.name, fontWeight = FontWeight.Medium, maxLines = 2)
            CompletionBar(
                percent = game.completion,
                unlocked = game.achievementsUnlocked,
                total = game.achievementsTotal,
            )
        }
    }
}
