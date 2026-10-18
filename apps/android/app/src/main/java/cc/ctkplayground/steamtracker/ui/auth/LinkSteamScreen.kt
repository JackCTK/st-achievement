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
import androidx.compose.ui.unit.dp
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
        Text("Link Steam", style = MaterialTheme.typography.headlineMedium)
        Text(
            "Paste your SteamID64 or profile URL",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f),
            modifier = Modifier.padding(top = 8.dp, bottom = 24.dp),
        )

        OutlinedTextField(
            value = steamId,
            onValueChange = { steamId = it },
            label = { Text("Steam ID / profile URL") },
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
            Text(if (loading) "Linking…" else "Link Steam ID")
        }
        TextButton(onClick = onOpenEbooks, enabled = !loading) {
            Text("Read ebooks instead")
        }
        TextButton(onClick = onLogout, enabled = !loading) {
            Text("Sign out")
        }
    }
}
