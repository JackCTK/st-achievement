package cc.ctkplayground.steamtracker.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

/** CTK Read brand — matches splash / launcher icon. */
private val BrandBlue = Color(0xFF4A72E8)
private val BrandBlueDeep = Color(0xFF3B5CE0)
private val BrandNavy = Color(0xFF0F172A)
private val BrandPanel = Color(0xFF16213F)
private val BrandGold = Color(0xFFFFB400)
private val BrandFoam = Color(0xFFEEF2FF)

private val DarkColors = darkColorScheme(
    primary = BrandBlue,
    onPrimary = Color.White,
    secondary = BrandGold,
    onSecondary = BrandNavy,
    tertiary = BrandBlueDeep,
    background = BrandNavy,
    surface = BrandPanel,
    onBackground = BrandFoam,
    onSurface = BrandFoam,
)

private val LightColors = lightColorScheme(
    primary = BrandBlue,
    onPrimary = Color.White,
    secondary = BrandGold,
    onSecondary = BrandNavy,
    tertiary = BrandBlueDeep,
    background = Color(0xFFF3F5FC),
    surface = Color.White,
    onBackground = BrandNavy,
    onSurface = BrandNavy,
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
