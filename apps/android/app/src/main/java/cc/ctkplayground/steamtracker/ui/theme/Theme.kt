package cc.ctkplayground.steamtracker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color

private fun ctkLightScheme(c: CtkColors) = lightColorScheme(
    primary = c.games,
    onPrimary = Color.White,
    secondary = c.supplies,
    onSecondary = c.panelInk,
    tertiary = c.ebooks,
    background = c.bg,
    onBackground = c.ink,
    surface = c.bgSoft,
    onSurface = c.ink,
    surfaceVariant = c.gamesSoft,
    onSurfaceVariant = c.inkSoft,
    outline = c.panelInk.copy(alpha = 0.35f),
    outlineVariant = c.line,
    error = c.watchlist,
    onError = Color.White,
    errorContainer = c.watchlistSoft,
    onErrorContainer = c.ink,
)

private fun ctkDarkScheme(c: CtkColors) = darkColorScheme(
    primary = c.games,
    onPrimary = Color.White,
    secondary = c.supplies,
    onSecondary = c.panelInk,
    tertiary = c.ebooks,
    background = c.bg,
    onBackground = c.ink,
    surface = c.bgSoft,
    onSurface = c.ink,
    surfaceVariant = c.gamesSoft,
    onSurfaceVariant = c.inkSoft,
    outline = c.panelInk.copy(alpha = 0.4f),
    outlineVariant = c.line,
    error = c.watchlist,
    onError = Color.White,
    errorContainer = c.watchlistSoft,
    onErrorContainer = c.ink,
)

object CtkTheme {
    val colors: CtkColors
        @Composable
        @ReadOnlyComposable
        get() = LocalCtkColors.current
}

@Composable
fun SteamTrackerTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val ctk = if (darkTheme) CtkColors.Dark else CtkColors.Light
    CompositionLocalProvider(LocalCtkColors provides ctk) {
        MaterialTheme(
            colorScheme = if (darkTheme) ctkDarkScheme(ctk) else ctkLightScheme(ctk),
            typography = CtkTypography,
            shapes = CtkShapes,
            content = content,
        )
    }
}
