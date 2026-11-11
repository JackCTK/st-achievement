package cc.ctkplayground.steamtracker.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.ui.theme.CtkControlSize
import cc.ctkplayground.steamtracker.ui.theme.CtkRadii
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

data class CtkSegmentOption(
    val value: String,
    val label: String,
)

/** CTK segmented tabs — matches web `.ctk-segtabs` / `.ctk-segbtn`. */
@Composable
fun CtkSegmentedControl(
    options: List<CtkSegmentOption>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = CtkTheme.colors
    val pill = RoundedCornerShape(CtkRadii.pill)

    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(CtkControlSize.height)
            .border(CtkControlSize.border, colors.panelInk, pill)
            .background(colors.bgSoft, pill)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEach { option ->
            val active = option.value == selected
            val shape = RoundedCornerShape(CtkRadii.pill)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .clip(shape)
                    .background(if (active) colors.panelInk else colors.bgSoft.copy(alpha = 0f))
                    .clickable(
                        enabled = enabled,
                        role = Role.RadioButton,
                        onClick = { onSelect(option.value) },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = option.label.uppercase(),
                    style = CtkTypography.labelLarge,
                    color = when {
                        !enabled -> colors.inkSoft.copy(alpha = 0.45f)
                        active -> colors.bgSoft
                        else -> colors.inkSoft
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = 8.dp),
                )
            }
        }
    }
}
