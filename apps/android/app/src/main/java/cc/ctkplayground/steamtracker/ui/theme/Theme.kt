package cc.ctkplayground.steamtracker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val SteamBlue = Color(0xFF66C0F4)
private val SteamDark = Color(0xFF1B2838)
private val SteamPanel = Color(0xFF2A475E)

private val DarkColors = darkColorScheme(
    primary = SteamBlue,
    onPrimary = SteamDark,
    secondary = SteamBlue,
    background = SteamDark,
    surface = SteamPanel,
    onBackground = Color(0xFFC7D5E0),
    onSurface = Color(0xFFC7D5E0),
)

private val LightColors = lightColorScheme(
    primary = Color(0xFF1B2838),
    onPrimary = Color.White,
    secondary = Color(0xFF2A475E),
    background = Color(0xFFF0F3F6),
    surface = Color.White,
    onBackground = Color(0xFF1B2838),
    onSurface = Color(0xFF1B2838),
)

@Composable
fun SteamTrackerTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content,
    )
}
