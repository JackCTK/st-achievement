package cc.ctkplayground.steamtracker.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/** CTK semantic palette — mirrors apps/web/src/style.css tokens. */
@Immutable
data class CtkColors(
    val bg: Color,
    val bgSoft: Color,
    val ink: Color,
    val inkSoft: Color,
    val panelInk: Color,
    val dot: Color,
    val panelInkTint: Color,
    val games: Color,
    val gamesSoft: Color,
    val ebooks: Color,
    val ebooksSoft: Color,
    val watchlist: Color,
    val watchlistSoft: Color,
    val supplies: Color,
    val suppliesSoft: Color,
    val pdf: Color,
    val pdfSoft: Color,
    val bill: Color,
    val billSoft: Color,
    val mascotGold: Color,
    val mascotPink: Color,
    val line: Color,
) {
    val foam: Color get() = ink
    val mist: Color get() = inkSoft
    val signal: Color get() = games
    val ember: Color get() = supplies
    val panel: Color get() = bgSoft

    companion object {
        val Light = CtkColors(
            bg = Color(0xFFF6F3EE),
            bgSoft = Color(0xFFFFFFFF),
            ink = Color(0xFF2B2740),
            inkSoft = Color(0xFF5C5675),
            panelInk = Color(0xFF1A1725),
            dot = Color(0x8C1A1725),
            panelInkTint = Color(0x1A1A1725),
            games = Color(0xFF7C5CFF),
            gamesSoft = Color(0xFFEFE9FF),
            ebooks = Color(0xFF1FAB89),
            ebooksSoft = Color(0xFFE3F7F0),
            watchlist = Color(0xFFFF5A7A),
            watchlistSoft = Color(0xFFFFE7EC),
            supplies = Color(0xFFFF9F45),
            suppliesSoft = Color(0xFFFFF1E2),
            pdf = Color(0xFF3D8BFF),
            pdfSoft = Color(0xFFE7F0FF),
            bill = Color(0xFF37B34A),
            billSoft = Color(0xFFE9F8EC),
            mascotGold = Color(0xFFFFD166),
            mascotPink = Color(0xFFFFB3C1),
            line = Color(0x381A1725),
        )

        val Dark = CtkColors(
            bg = Color(0xFF19172A),
            bgSoft = Color(0xFF221F38),
            ink = Color(0xFFF3F1FB),
            inkSoft = Color(0xFFB7B1D6),
            panelInk = Color(0xFFF3F1FB),
            dot = Color(0x66F3F1FB),
            panelInkTint = Color(0x24F3F1FB),
            games = Color(0xFF7C5CFF),
            gamesSoft = Color(0x2E7C5CFF),
            ebooks = Color(0xFF1FAB89),
            ebooksSoft = Color(0x2E1FAB89),
            watchlist = Color(0xFFFF5A7A),
            watchlistSoft = Color(0x2EFF5A7A),
            supplies = Color(0xFFFF9F45),
            suppliesSoft = Color(0x2EFF9F45),
            pdf = Color(0xFF3D8BFF),
            pdfSoft = Color(0x2E3D8BFF),
            bill = Color(0xFF37B34A),
            billSoft = Color(0x2E37B34A),
            mascotGold = Color(0xFFFFD166),
            mascotPink = Color(0xFFFFB3C1),
            line = Color(0x47F3F1FB),
        )
    }
}

val LocalCtkColors = staticCompositionLocalOf { CtkColors.Light }
