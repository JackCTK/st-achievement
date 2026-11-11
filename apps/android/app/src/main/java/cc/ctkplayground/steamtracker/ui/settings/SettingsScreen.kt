package cc.ctkplayground.steamtracker.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    state: SettingsUiState,
    onBack: () -> Unit,
    onSelectLocale: (String) -> Unit,
    onSelectTheme: (String) -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.settings_title)) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.action_back),
                        )
                    }
                },
            )
        },
    ) { padding ->
        if (state.loading && state.locale.isEmpty()) {
            LoadingBox(Modifier.padding(padding))
            return@Scaffold
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                stringResource(R.string.settings_language),
                style = MaterialTheme.typography.titleMedium,
            )
            Text(
                stringResource(R.string.settings_language_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                FilterChip(
                    selected = state.locale == "en",
                    onClick = { onSelectLocale("en") },
                    enabled = !state.saving,
                    label = { Text(stringResource(R.string.locale_english)) },
                )
                FilterChip(
                    selected = state.locale == "th",
                    onClick = { onSelectLocale("th") },
                    enabled = !state.saving,
                    label = { Text(stringResource(R.string.locale_thai)) },
                )
            }

            Text(
                stringResource(R.string.settings_theme),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(top = 8.dp),
            )
            Text(
                stringResource(R.string.settings_theme_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                FilterChip(
                    selected = state.theme == "system",
                    onClick = { onSelectTheme("system") },
                    enabled = !state.saving,
                    label = { Text(stringResource(R.string.theme_system)) },
                )
                FilterChip(
                    selected = state.theme == "dark",
                    onClick = { onSelectTheme("dark") },
                    enabled = !state.saving,
                    label = { Text(stringResource(R.string.theme_dark)) },
                )
                FilterChip(
                    selected = state.theme == "light",
                    onClick = { onSelectTheme("light") },
                    enabled = !state.saving,
                    label = { Text(stringResource(R.string.theme_light)) },
                )
            }

            if (state.error != null) {
                ErrorText(state.error)
            }
            if (state.saved) {
                Text(
                    stringResource(R.string.settings_prefs_saved),
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}
