package cc.ctkplayground.steamtracker.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.ui.theme.CtkControlSize
import cc.ctkplayground.steamtracker.ui.theme.CtkRadii
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme

enum class CtkPanelPadding { None, Sm, Md, Lg }

@Composable
fun CtkPanel(
    modifier: Modifier = Modifier,
    padding: CtkPanelPadding = CtkPanelPadding.Md,
    showHalftone: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val colors = CtkTheme.colors
    val shape = RoundedCornerShape(CtkRadii.panel)
    val contentPadding = when (padding) {
        CtkPanelPadding.None -> PaddingValues(0.dp)
        CtkPanelPadding.Sm -> PaddingValues(12.dp)
        CtkPanelPadding.Md -> PaddingValues(16.dp)
        CtkPanelPadding.Lg -> PaddingValues(20.dp)
    }
    val offset = if (showHalftone) CtkControlSize.halftoneOffset else 0.dp

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(end = offset, bottom = offset),
    ) {
        if (showHalftone) {
            HalftoneShadow(
                color = colors.dot,
                shapeRadius = CtkRadii.panel,
                modifier = Modifier
                    .matchParentSize()
                    .padding(start = offset, top = offset),
            )
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(colors.bgSoft, shape)
                .border(CtkControlSize.panelBorder, colors.panelInk, shape)
                .padding(contentPadding),
            content = content,
        )
    }
}

@Composable
private fun HalftoneShadow(
    color: Color,
    shapeRadius: Dp,
    modifier: Modifier = Modifier,
    step: Dp = 7.dp,
    radius: Dp = 1.5.dp,
) {
    val shape = RoundedCornerShape(shapeRadius)
    Box(
        modifier = modifier
            .clip(shape)
            .drawBehind {
                val stepPx = step.toPx()
                val r = radius.toPx()
                var y = r
                while (y < size.height) {
                    var x = r
                    while (x < size.width) {
                        drawCircle(color = color, radius = r, center = Offset(x, y))
                        x += stepPx
                    }
                    y += stepPx
                }
            },
    )
}
