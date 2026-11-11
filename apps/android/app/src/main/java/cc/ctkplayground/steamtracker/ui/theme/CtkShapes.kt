package cc.ctkplayground.steamtracker.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.ui.unit.dp

/** CTK radii — panel 6dp, controls slightly tighter, pills full. */
object CtkRadii {
    val panel = 6.dp
    val control = 4.dp
    val pill = 999.dp
}

val CtkShapes = Shapes(
    extraSmall = RoundedCornerShape(CtkRadii.control),
    small = RoundedCornerShape(CtkRadii.control),
    medium = RoundedCornerShape(CtkRadii.panel),
    large = RoundedCornerShape(CtkRadii.panel),
    extraLarge = RoundedCornerShape(CtkRadii.panel),
)

object CtkControlSize {
    val height = 44.dp
    val heightSm = 36.dp
    val heightLg = 52.dp
    val border = 2.5.dp
    val panelBorder = 3.dp
    val halftoneOffset = 9.dp
}
