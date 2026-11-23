package cc.ctkplayground.steamtracker.ui.theme

import android.content.Context
import android.graphics.Typeface
import android.os.Build
import androidx.annotation.FontRes
import androidx.annotation.RequiresApi
import androidx.compose.ui.text.font.AndroidFont
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontLoadingStrategy
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.core.content.res.ResourcesCompat
import cc.ctkplayground.steamtracker.R
import java.util.concurrent.ConcurrentHashMap

/**
 * Same faces as the web: Bangers for titles, Poppins for text, Kanit when a glyph
 * is missing (Thai), and JetBrains Mono for code.
 */
val CtkDisplay = FontFamily(
    scriptFont(R.font.bangers_regular, R.font.kanit_black, FontWeight.Black),
    scriptFont(R.font.bangers_regular, R.font.kanit_bold, FontWeight.Bold),
    scriptFont(R.font.bangers_regular, R.font.kanit_semibold, FontWeight.SemiBold),
    scriptFont(R.font.bangers_regular, R.font.kanit_medium, FontWeight.Medium),
    scriptFont(R.font.bangers_regular, R.font.kanit_regular, FontWeight.Normal),
)

val CtkBody = FontFamily(
    scriptFont(R.font.poppins_black, R.font.kanit_black, FontWeight.Black),
    scriptFont(R.font.poppins_bold, R.font.kanit_bold, FontWeight.Bold),
    scriptFont(R.font.poppins_semibold, R.font.kanit_semibold, FontWeight.SemiBold),
    scriptFont(R.font.poppins_medium, R.font.kanit_medium, FontWeight.Medium),
    scriptFont(R.font.poppins_regular, R.font.kanit_regular, FontWeight.Normal),
)

val CtkMono = FontFamily(
    Font(R.font.jetbrains_mono, FontWeight.Normal),
    Font(R.font.jetbrains_mono, FontWeight.Medium),
    Font(R.font.jetbrains_mono, FontWeight.SemiBold),
    Font(R.font.jetbrains_mono, FontWeight.Bold),
)

private fun scriptFont(@FontRes primary: Int, @FontRes fallback: Int, weight: FontWeight): Font =
    ScriptFallbackFont(primary, fallback, weight)

private class ScriptFallbackFont(
    val primaryRes: Int,
    val fallbackRes: Int,
    override val weight: FontWeight,
    override val style: FontStyle = FontStyle.Normal,
) : AndroidFont(
    FontLoadingStrategy.Blocking,
    ScriptFallbackLoader,
    FontVariation.Settings(weight, style),
)

private object ScriptFallbackLoader : AndroidFont.TypefaceLoader {
    private val cache = ConcurrentHashMap<String, Typeface>()

    override fun loadBlocking(context: Context, font: AndroidFont): Typeface {
        val spec = font as ScriptFallbackFont
        return resolve(context.applicationContext, spec)
    }

    override suspend fun awaitLoad(context: Context, font: AndroidFont): Typeface =
        loadBlocking(context, font)

    private fun resolve(context: Context, spec: ScriptFallbackFont): Typeface {
        if (Build.VERSION.SDK_INT >= 29) {
            val key = "chain:${spec.primaryRes}:${spec.fallbackRes}"
            return cache.computeIfAbsent(key) {
                buildChain(context, spec.primaryRes, spec.fallbackRes)
            }
        }
        val language = context.resources.configuration.locales[0].language
        val res = if (language == "th") spec.fallbackRes else spec.primaryRes
        return cache.computeIfAbsent("single:$res") {
            ResourcesCompat.getFont(context, res) ?: Typeface.SANS_SERIF
        }
    }
}

@RequiresApi(29)
private fun buildChain(context: Context, @FontRes primary: Int, @FontRes fallback: Int): Typeface {
    val primaryFont = android.graphics.fonts.Font.Builder(context.resources, primary).build()
    val fallbackFont = android.graphics.fonts.Font.Builder(context.resources, fallback).build()
    val primaryFamily = android.graphics.fonts.FontFamily.Builder(primaryFont).build()
    val fallbackFamily = android.graphics.fonts.FontFamily.Builder(fallbackFont).build()
    return Typeface.CustomFallbackBuilder(primaryFamily)
        .addCustomFallback(fallbackFamily)
        .setSystemFallback("sans-serif")
        .build()
}
