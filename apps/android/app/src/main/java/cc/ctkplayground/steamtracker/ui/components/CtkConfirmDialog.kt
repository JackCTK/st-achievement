package cc.ctkplayground.steamtracker.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.ctkplayground.steamtracker.ui.theme.CtkControlSize
import cc.ctkplayground.steamtracker.ui.theme.CtkRadii
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

@Composable
fun CtkConfirmDialog(
    title: String,
    body: String,
    confirmLabel: String,
    cancelLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    confirming: Boolean = false,
    destructive: Boolean = true,
) {
    val colors = CtkTheme.colors
    val pill = RoundedCornerShape(CtkRadii.pill)
    val confirmBg = if (destructive) colors.watchlist else colors.games

    Dialog(
        onDismissRequest = { if (!confirming) onDismiss() },
        properties = DialogProperties(
            dismissOnBackPress = !confirming,
            dismissOnClickOutside = !confirming,
        ),
    ) {
        CtkPanel(
            padding = CtkPanelPadding.Md,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.fillMaxWidth()) {
                Text(
                    text = title,
                    style = CtkTypography.titleLarge,
                    color = colors.ink,
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    text = body,
                    style = CtkTypography.bodyMedium,
                    color = colors.mist,
                )
                Spacer(Modifier.height(20.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .clip(pill)
                            .border(CtkControlSize.border, colors.panelInk, pill)
                            .clickable(
                                enabled = !confirming,
                                role = Role.Button,
                                onClick = onDismiss,
                            )
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = cancelLabel,
                            style = CtkTypography.labelLarge,
                            color = colors.ink,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .clip(pill)
                            .background(confirmBg, pill)
                            .border(CtkControlSize.border, colors.panelInk, pill)
                            .clickable(
                                enabled = !confirming,
                                role = Role.Button,
                                onClick = onConfirm,
                            )
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (confirming) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(14.dp),
                                    strokeWidth = 2.dp,
                                    color = Color.White,
                                )
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(
                                text = confirmLabel,
                                style = CtkTypography.labelLarge,
                                color = Color.White,
                            )
                        }
                    }
                }
            }
        }
    }
}
