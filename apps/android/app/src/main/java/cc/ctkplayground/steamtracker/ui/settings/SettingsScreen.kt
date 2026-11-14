package cc.ctkplayground.steamtracker.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.BuildConfig
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.ui.components.CtkMessage
import cc.ctkplayground.steamtracker.ui.components.CtkMessageSeverity
import cc.ctkplayground.steamtracker.ui.components.CtkPanel
import cc.ctkplayground.steamtracker.ui.components.CtkPanelPadding
import cc.ctkplayground.steamtracker.ui.components.CtkSegmentOption
import cc.ctkplayground.steamtracker.ui.components.CtkSegmentedControl
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    state: SettingsUiState,
    onSelectLocale: (String) -> Unit,
    onSelectTheme: (String) -> Unit,
    bottomBar: @Composable () -> Unit = {},
) {
    val colors = CtkTheme.colors

    Scaffold(
        containerColor = colors.bg,
        bottomBar = bottomBar,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        stringResource(R.string.settings_title),
                        style = CtkTypography.titleLarge,
                        color = colors.ink,
                    )
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = colors.bg,
                    titleContentColor = colors.ink,
                    navigationIconContentColor = colors.ink,
                ),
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
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            CtkPanel(padding = CtkPanelPadding.Md) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.settings_language),
                        style = CtkTypography.titleMedium,
                        color = colors.ink,
                    )
                    Text(
                        stringResource(R.string.settings_language_hint),
                        style = CtkTypography.bodyMedium,
                        color = colors.mist,
                    )
                    Spacer(Modifier.height(4.dp))
                    CtkSegmentedControl(
                        options = listOf(
                            CtkSegmentOption("en", stringResource(R.string.locale_english)),
                            CtkSegmentOption("th", stringResource(R.string.locale_thai)),
                        ),
                        selected = state.locale,
                        onSelect = onSelectLocale,
                        enabled = !state.saving,
                    )
                }
            }

            CtkPanel(padding = CtkPanelPadding.Md) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.settings_theme),
                        style = CtkTypography.titleMedium,
                        color = colors.ink,
                    )
                    Text(
                        stringResource(R.string.settings_theme_hint),
                        style = CtkTypography.bodyMedium,
                        color = colors.mist,
                    )
                    Spacer(Modifier.height(4.dp))
                    CtkSegmentedControl(
                        options = listOf(
                            CtkSegmentOption("system", stringResource(R.string.theme_system)),
                            CtkSegmentOption("dark", stringResource(R.string.theme_dark)),
                            CtkSegmentOption("light", stringResource(R.string.theme_light)),
                        ),
                        selected = state.theme,
                        onSelect = onSelectTheme,
                        enabled = !state.saving,
                    )
                }
            }

            if (state.error != null) {
                CtkMessage(text = state.error, severity = CtkMessageSeverity.Error)
            }
            if (state.saved) {
                CtkMessage(
                    text = stringResource(R.string.settings_prefs_saved),
                    severity = CtkMessageSeverity.Success,
                )
            }

            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    stringResource(R.string.settings_version, BuildConfig.VERSION_NAME),
                    style = CtkTypography.bodyMedium,
                    color = colors.mist,
                )
                Text(
                    stringResource(R.string.settings_version_code, BuildConfig.VERSION_CODE),
                    style = CtkTypography.bodySmall,
                    color = colors.mist,
                )
            }
        }
    }
}
