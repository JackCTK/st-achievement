package cc.ctkplayground.steamtracker.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.nav.Routes
import cc.ctkplayground.steamtracker.ui.theme.CtkControlSize
import cc.ctkplayground.steamtracker.ui.theme.CtkRadii
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

enum class MainTab(val route: String) {
    Games(Routes.Games),
    Ebooks(Routes.Ebooks),
    Kits(Routes.Kits),
    Settings(Routes.Settings),
}

/** Equal-width bottom bar: Games | Ebooks | Kits | Settings. */
@Composable
fun CtkBottomBar(
    currentRoute: String?,
    onSelect: (MainTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = CtkTheme.colors
    val selected = when {
        Routes.isKitRoute(currentRoute) -> MainTab.Kits
        Routes.isEbookRoute(currentRoute) -> MainTab.Ebooks
        currentRoute == Routes.Games -> MainTab.Games
        currentRoute == Routes.Settings -> MainTab.Settings
        else -> null
    }
    val barShape = RoundedCornerShape(topStart = CtkRadii.panel, topEnd = CtkRadii.panel)

    Box(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(top = 8.dp),
    ) {
        HalftoneRect(
            color = colors.dot,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(64.dp)
                .padding(horizontal = 10.dp)
                .offset(x = 4.dp, y = 4.dp)
                .clip(barShape),
        )

        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(64.dp)
                .padding(horizontal = 10.dp)
                .border(CtkControlSize.panelBorder, colors.panelInk, barShape)
                .background(colors.bgSoft, barShape),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
                    .padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                EqualTab(
                    label = stringResource(R.string.nav_games),
                    icon = Icons.Default.SportsEsports,
                    selected = selected == MainTab.Games,
                    onClick = { onSelect(MainTab.Games) },
                    modifier = Modifier.weight(1f),
                )
                EqualTab(
                    label = stringResource(R.string.nav_ebooks),
                    icon = Icons.AutoMirrored.Filled.MenuBook,
                    selected = selected == MainTab.Ebooks,
                    onClick = { onSelect(MainTab.Ebooks) },
                    modifier = Modifier.weight(1f),
                )
                EqualTab(
                    label = stringResource(R.string.nav_kits),
                    icon = Icons.Default.Extension,
                    selected = selected == MainTab.Kits,
                    onClick = { onSelect(MainTab.Kits) },
                    modifier = Modifier.weight(1f),
                )
                EqualTab(
                    label = stringResource(R.string.nav_settings),
                    icon = Icons.Default.Settings,
                    selected = selected == MainTab.Settings,
                    onClick = { onSelect(MainTab.Settings) },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun EqualTab(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = CtkTheme.colors
    Column(
        modifier = modifier
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(vertical = 6.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (selected) colors.games else colors.inkSoft,
            modifier = Modifier.size(22.dp),
        )
        Text(
            text = label.uppercase(),
            style = CtkTypography.labelSmall,
            color = if (selected) colors.ink else colors.inkSoft,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun HalftoneRect(
    color: Color,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier.drawBehind {
            val step = 6.dp.toPx()
            val r = 1.2.dp.toPx()
            var y = r
            while (y < size.height) {
                var x = r
                while (x < size.width) {
                    drawCircle(color = color, radius = r, center = Offset(x, y))
                    x += step
                }
                y += step
            }
        },
    )
}
