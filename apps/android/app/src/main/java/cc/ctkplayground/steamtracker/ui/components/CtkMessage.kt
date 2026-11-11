package cc.ctkplayground.steamtracker.ui.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.ui.theme.CtkControlSize
import cc.ctkplayground.steamtracker.ui.theme.CtkRadii
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

enum class CtkMessageSeverity { Error, Success, Warn, Info }

@Composable
fun CtkMessage(
    text: String,
    severity: CtkMessageSeverity,
    modifier: Modifier = Modifier,
) {
    val colors = CtkTheme.colors
    val bg = when (severity) {
        CtkMessageSeverity.Error -> colors.watchlistSoft
        CtkMessageSeverity.Success -> colors.billSoft
        CtkMessageSeverity.Warn -> colors.suppliesSoft
        CtkMessageSeverity.Info -> colors.pdfSoft
    }
    val shape = RoundedCornerShape(CtkRadii.panel)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .border(CtkControlSize.border, colors.panelInk, shape),
        shape = shape,
        color = bg,
        contentColor = colors.ink,
    ) {
        Text(
            text = text,
            style = CtkTypography.bodyMedium,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
        )
    }
}
