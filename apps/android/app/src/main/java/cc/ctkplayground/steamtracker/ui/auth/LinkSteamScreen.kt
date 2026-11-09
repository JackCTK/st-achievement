package cc.ctkplayground.steamtracker.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.ui.components.ErrorText

@Composable
fun LinkSteamScreen(
    loading: Boolean,
    error: String?,
    onLink: (String) -> Unit,
    onOpenEbooks: () -> Unit,
    onLogout: () -> Unit,
) {
    var steamId by remember { mutableStateOf("") }

    Column(
        Modifier
            .fillMaxSize()
            .systemBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(stringResource(R.string.link_steam_title), style = MaterialTheme.typography.headlineMedium)
        Text(
            stringResource(R.string.link_steam_hint),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
            modifier = Modifier.padding(top = 8.dp, bottom = 24.dp),
        )

        OutlinedTextField(
            value = steamId,
            onValueChange = { steamId = it },
            label = { Text(stringResource(R.string.link_steam_label)) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            enabled = !loading,
        )

        if (error != null) {
            ErrorText(error, Modifier.fillMaxWidth())
        }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = { onLink(steamId) },
            enabled = !loading && steamId.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                if (loading) {
                    stringResource(R.string.link_steam_busy)
                } else {
                    stringResource(R.string.link_steam_submit)
                },
            )
        }
        TextButton(onClick = onOpenEbooks, enabled = !loading) {
            Text(stringResource(R.string.link_steam_ebooks))
        }
        TextButton(onClick = onLogout, enabled = !loading) {
            Text(stringResource(R.string.action_logout))
        }
    }
}
