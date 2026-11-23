package cc.ctkplayground.steamtracker.ui.gunpla

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.ctkplayground.steamtracker.R
import cc.ctkplayground.steamtracker.data.GunplaKitDetail
import cc.ctkplayground.steamtracker.data.GunplaPart
import cc.ctkplayground.steamtracker.data.GunplaRunner
import cc.ctkplayground.steamtracker.data.GunplaSection
import cc.ctkplayground.steamtracker.ui.components.CtkConfirmDialog
import cc.ctkplayground.steamtracker.ui.components.CtkPanel
import cc.ctkplayground.steamtracker.ui.components.CtkPanelPadding
import cc.ctkplayground.steamtracker.ui.components.ErrorText
import cc.ctkplayground.steamtracker.ui.components.LoadingBox
import cc.ctkplayground.steamtracker.ui.theme.CtkTheme
import cc.ctkplayground.steamtracker.ui.theme.CtkTypography

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GunplaKitScreen(
    state: GunplaKitUiState,
    summaryBlocks: List<SummarySectionBlock>,
    onBack: () -> Unit,
    onTab: (KitTab) -> Unit,
    onToggleRunner: (Int) -> Unit,
    onRunnerCode: (String) -> Unit,
    onRunnerColors: (String) -> Unit,
    onRunnerPlateCount: (String) -> Unit,
    onRunnerPieceCount: (String) -> Unit,
    onAddRunner: () -> Unit,
    onUpdateRunnerPieces: (Int, String) -> Unit,
    onUpdateRunnerColors: (Int, String) -> Unit,
    onDeleteRunner: (Int) -> Unit,
    onSectionName: (String) -> Unit,
    onAddSection: () -> Unit,
    onOpenSection: (Int) -> Unit,
    onBackToSections: () -> Unit,
    onPickRunner: (Int) -> Unit,
    onBackToPickRunner: () -> Unit,
    onSetPartLinked: (Int, Boolean) -> Unit,
    onLinkAllEmpty: () -> Unit,
    onSetPartCut: (Int, Boolean) -> Unit,
    onSetSectionRunnerCut: (Int, Int, Boolean) -> Unit,
    onOpenDuplicate: (GunplaSection) -> Unit,
    onCloseDuplicate: () -> Unit,
    onDuplicateName: (String) -> Unit,
    onConfirmDuplicate: () -> Unit,
    onRequestDeleteSection: (GunplaSection) -> Unit,
    onCancelDeleteSection: () -> Unit,
    onConfirmDeleteSection: () -> Unit,
) {
    val colors = CtkTheme.colors
    val kit = state.kit

    state.deleteSection?.let { section ->
        CtkConfirmDialog(
            title = stringResource(R.string.gunpla_delete_section_header),
            body = stringResource(R.string.gunpla_delete_section_body, section.name),
            confirmLabel = stringResource(R.string.action_delete),
            cancelLabel = stringResource(R.string.action_cancel),
            confirming = state.busy,
            onConfirm = onConfirmDeleteSection,
            onDismiss = onCancelDeleteSection,
        )
    }

    state.duplicateSection?.let { section ->
        AlertDialog(
            onDismissRequest = { if (!state.busy) onCloseDuplicate() },
            title = { Text(stringResource(R.string.gunpla_duplicate_section)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        stringResource(R.string.gunpla_duplicate_section_body, section.name),
                        style = CtkTypography.bodyMedium,
                        color = colors.mist,
                    )
                    OutlinedTextField(
                        value = state.duplicateName,
                        onValueChange = onDuplicateName,
                        label = { Text(stringResource(R.string.gunpla_section_name)) },
                        singleLine = true,
                        enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = onConfirmDuplicate, enabled = !state.busy) {
                    Text(stringResource(R.string.gunpla_duplicate_section))
                }
            },
            dismissButton = {
                TextButton(onClick = onCloseDuplicate, enabled = !state.busy) {
                    Text(stringResource(R.string.action_cancel))
                }
            },
        )
    }

    Scaffold(
        containerColor = colors.bg,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(kit?.name ?: stringResource(R.string.gunpla_title))
                        if (kit != null) {
                            Text(
                                if (kit.partCount == 0) {
                                    stringResource(R.string.gunpla_no_parts_yet)
                                } else {
                                    stringResource(
                                        R.string.gunpla_cut_progress,
                                        kit.cutCount,
                                        kit.partCount,
                                        kit.completeSectionCount,
                                        kit.sectionCount,
                                    )
                                },
                                style = CtkTypography.bodySmall,
                                color = colors.mist,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = stringResource(R.string.action_back),
                        )
                    }
                },
            )
        },
    ) { padding ->
        when {
            state.loading && kit == null -> LoadingBox(Modifier.padding(padding))
            kit == null -> {
                Column(Modifier.padding(padding)) {
                    if (state.error != null) ErrorText(state.error)
                }
            }
            else -> {
                Column(
                    Modifier
                        .fillMaxSize()
                        .padding(padding),
                ) {
                    if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (state.error != null) {
                        ErrorText(state.error, Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        KitTab.entries.forEach { tab ->
                            FilterChip(
                                selected = state.tab == tab,
                                onClick = { onTab(tab) },
                                label = {
                                    Text(
                                        when (tab) {
                                            KitTab.Runners -> stringResource(R.string.gunpla_tab_runners)
                                            KitTab.Sections -> stringResource(R.string.gunpla_tab_sections)
                                            KitTab.Summary -> stringResource(R.string.gunpla_tab_summary)
                                        },
                                    )
                                },
                            )
                        }
                    }
                    Column(
                        Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        when (state.tab) {
                            KitTab.Runners -> RunnersTab(
                                kit = kit,
                                state = state,
                                onToggleRunner = onToggleRunner,
                                onRunnerCode = onRunnerCode,
                                onRunnerColors = onRunnerColors,
                                onRunnerPlateCount = onRunnerPlateCount,
                                onRunnerPieceCount = onRunnerPieceCount,
                                onAddRunner = onAddRunner,
                                onUpdateRunnerPieces = onUpdateRunnerPieces,
                                onUpdateRunnerColors = onUpdateRunnerColors,
                                onDeleteRunner = onDeleteRunner,
                                onSetPartCut = onSetPartCut,
                            )
                            KitTab.Sections -> SectionsTab(
                                kit = kit,
                                state = state,
                                onSectionName = onSectionName,
                                onAddSection = onAddSection,
                                onOpenSection = onOpenSection,
                                onBackToSections = onBackToSections,
                                onPickRunner = onPickRunner,
                                onBackToPickRunner = onBackToPickRunner,
                                onSetPartLinked = onSetPartLinked,
                                onLinkAllEmpty = onLinkAllEmpty,
                                onOpenDuplicate = onOpenDuplicate,
                                onRequestDeleteSection = onRequestDeleteSection,
                            )
                            KitTab.Summary -> SummaryTab(
                                blocks = summaryBlocks,
                                onSetSectionRunnerCut = onSetSectionRunnerCut,
                                onSetPartCut = onSetPartCut,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RunnersTab(
    kit: GunplaKitDetail,
    state: GunplaKitUiState,
    onToggleRunner: (Int) -> Unit,
    onRunnerCode: (String) -> Unit,
    onRunnerColors: (String) -> Unit,
    onRunnerPlateCount: (String) -> Unit,
    onRunnerPieceCount: (String) -> Unit,
    onAddRunner: () -> Unit,
    onUpdateRunnerPieces: (Int, String) -> Unit,
    onUpdateRunnerColors: (Int, String) -> Unit,
    onDeleteRunner: (Int) -> Unit,
    onSetPartCut: (Int, Boolean) -> Unit,
) {
    val colors = CtkTheme.colors
    var showAdd by remember { mutableStateOf(false) }

    if (showAdd) {
        AlertDialog(
            onDismissRequest = { if (!state.busy) showAdd = false },
            title = { Text(stringResource(R.string.gunpla_add_runner)) },
            text = {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = state.runnerCode,
                        onValueChange = onRunnerCode,
                        label = { Text(stringResource(R.string.gunpla_runner_code)) },
                        singleLine = true,
                        enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = state.runnerColors,
                        onValueChange = onRunnerColors,
                        label = { Text(stringResource(R.string.gunpla_runner_colors)) },
                        singleLine = true,
                        enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = state.runnerPlateCount,
                        onValueChange = onRunnerPlateCount,
                        label = { Text(stringResource(R.string.gunpla_plate_count)) },
                        singleLine = true,
                        enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = state.runnerPieceCount,
                        onValueChange = onRunnerPieceCount,
                        label = { Text(stringResource(R.string.gunpla_piece_count)) },
                        singleLine = true,
                        enabled = !state.busy,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val canSubmit = state.runnerCode.trim().isNotEmpty()
                        onAddRunner()
                        if (canSubmit) showAdd = false
                    },
                    enabled = !state.busy,
                ) {
                    Text(stringResource(R.string.action_add))
                }
            },
            dismissButton = {
                TextButton(onClick = { showAdd = false }, enabled = !state.busy) {
                    Text(stringResource(R.string.action_cancel))
                }
            },
        )
    }

    Text(stringResource(R.string.gunpla_runners_hint), style = CtkTypography.bodyMedium, color = colors.mist)
    Button(
        onClick = { showAdd = true },
        enabled = !state.busy,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Icon(Icons.Default.Add, contentDescription = null)
        Text(stringResource(R.string.gunpla_add_runner), Modifier.padding(start = 4.dp))
    }
    kit.runners.forEach { runner ->
        RunnerCard(
            runner = runner,
            parts = kit.parts.filter { it.runnerId == runner.id },
            expanded = state.expandedRunnerId == runner.id,
            busy = state.busy,
            onToggle = { onToggleRunner(runner.id) },
            onUpdatePieces = { onUpdateRunnerPieces(runner.id, it) },
            onUpdateColors = { onUpdateRunnerColors(runner.id, it) },
            onDelete = { onDeleteRunner(runner.id) },
            onSetPartCut = onSetPartCut,
        )
    }
    if (kit.runners.isEmpty()) {
        Text(stringResource(R.string.gunpla_runners_empty), color = colors.mist, style = CtkTypography.bodyMedium)
    }
}

@Composable
private fun RunnerCard(
    runner: GunplaRunner,
    parts: List<GunplaPart>,
    expanded: Boolean,
    busy: Boolean,
    onToggle: () -> Unit,
    onUpdatePieces: (String) -> Unit,
    onUpdateColors: (String) -> Unit,
    onDelete: () -> Unit,
    onSetPartCut: (Int, Boolean) -> Unit,
) {
    val colors = CtkTheme.colors
    var pieceDraft by remember(runner.id, runner.pieceCountEstimate) {
        mutableStateOf(runner.pieceCountEstimate.toString())
    }
    var colorDraft by remember(runner.id, runner.colors) { mutableStateOf(runner.colors) }
    CtkPanel(padding = CtkPanelPadding.Md) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onToggle),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        if (runner.plateCount <= 1) runner.code
                        else stringResource(R.string.gunpla_runner_with_plates, runner.code, runner.plateCount),
                        fontWeight = FontWeight.Bold,
                        color = colors.ink,
                    )
                    Text(
                        stringResource(R.string.gunpla_runner_part_stats, runner.partCount, runner.linkedCount),
                        style = CtkTypography.bodySmall,
                        color = colors.mist,
                    )
                }
                Icon(
                    if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                    contentDescription = null,
                )
            }
            if (expanded) {
                OutlinedTextField(
                    value = colorDraft,
                    onValueChange = { colorDraft = it },
                    label = { Text(stringResource(R.string.gunpla_runner_colors)) },
                    singleLine = true,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = { onUpdateColors(colorDraft) },
                    enabled = !busy && colorDraft != runner.colors,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.action_save))
                }
                OutlinedTextField(
                    value = pieceDraft,
                    onValueChange = { pieceDraft = it },
                    label = { Text(stringResource(R.string.gunpla_piece_count)) },
                    singleLine = true,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = { onUpdatePieces(pieceDraft) },
                    enabled = !busy && pieceDraft != runner.pieceCountEstimate.toString(),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(stringResource(R.string.action_save))
                }
                parts.forEach { part ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = part.isCut,
                            onCheckedChange = { onSetPartCut(part.id, it) },
                        )
                        Column {
                            Text(part.label, color = colors.ink)
                            if (part.sectionNames.isNotEmpty()) {
                                Text(
                                    part.sectionNames.joinToString(", "),
                                    style = CtkTypography.bodySmall,
                                    color = colors.mist,
                                )
                            }
                        }
                    }
                }
                Button(
                    onClick = onDelete,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Default.Delete, contentDescription = null)
                    Text(stringResource(R.string.action_delete), Modifier.padding(start = 4.dp))
                }
            }
        }
    }
}

@Composable
private fun SectionsTab(
    kit: GunplaKitDetail,
    state: GunplaKitUiState,
    onSectionName: (String) -> Unit,
    onAddSection: () -> Unit,
    onOpenSection: (Int) -> Unit,
    onBackToSections: () -> Unit,
    onPickRunner: (Int) -> Unit,
    onBackToPickRunner: () -> Unit,
    onSetPartLinked: (Int, Boolean) -> Unit,
    onLinkAllEmpty: () -> Unit,
    onOpenDuplicate: (GunplaSection) -> Unit,
    onRequestDeleteSection: (GunplaSection) -> Unit,
) {
    val colors = CtkTheme.colors
    val active = kit.sections.find { it.id == state.activeSectionId }
    var showAdd by remember { mutableStateOf(false) }

    if (showAdd) {
        AlertDialog(
            onDismissRequest = { if (!state.busy) showAdd = false },
            title = { Text(stringResource(R.string.gunpla_add_section)) },
            text = {
                OutlinedTextField(
                    value = state.sectionName,
                    onValueChange = onSectionName,
                    label = { Text(stringResource(R.string.gunpla_section_name)) },
                    singleLine = true,
                    enabled = !state.busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val canSubmit = state.sectionName.trim().isNotEmpty()
                        onAddSection()
                        if (canSubmit) showAdd = false
                    },
                    enabled = !state.busy,
                ) {
                    Text(stringResource(R.string.action_add))
                }
            },
            dismissButton = {
                TextButton(onClick = { showAdd = false }, enabled = !state.busy) {
                    Text(stringResource(R.string.action_cancel))
                }
            },
        )
    }

    when (state.sectionStep) {
        SectionStep.List -> {
            Text(stringResource(R.string.gunpla_sections_hint), color = colors.mist, style = CtkTypography.bodyMedium)
            Button(
                onClick = { showAdd = true },
                enabled = !state.busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Default.Add, contentDescription = null)
                Text(stringResource(R.string.gunpla_add_section), Modifier.padding(start = 4.dp))
            }
            kit.sections.forEach { section ->
                CtkPanel(padding = CtkPanelPadding.Md) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(
                            Modifier
                                .weight(1f)
                                .clickable { onOpenSection(section.id) },
                        ) {
                            Text(section.name, fontWeight = FontWeight.Bold, color = colors.ink)
                            Text(
                                stringResource(
                                    R.string.gunpla_section_meta,
                                    section.partCount,
                                    if (section.runnerCodes.isEmpty()) {
                                        stringResource(R.string.gunpla_no_runners_linked)
                                    } else {
                                        section.runnerCodes.joinToString(", ")
                                    },
                                ),
                                style = CtkTypography.bodySmall,
                                color = colors.mist,
                            )
                        }
                        IconButton(onClick = { onOpenDuplicate(section) }, enabled = !state.busy) {
                            Icon(
                                Icons.Default.ContentCopy,
                                contentDescription = stringResource(R.string.gunpla_duplicate_section),
                            )
                        }
                    }
                }
            }
        }
        SectionStep.PickRunner -> if (active != null) {
            TextButton(onClick = onBackToSections) {
                Text("← ${stringResource(R.string.gunpla_back_to_sections)}")
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(active.name, Modifier.weight(1f), fontWeight = FontWeight.Bold, color = colors.ink)
                IconButton(onClick = { onOpenDuplicate(active) }, enabled = !state.busy) {
                    Icon(Icons.Default.ContentCopy, contentDescription = null)
                }
                IconButton(onClick = { onRequestDeleteSection(active) }, enabled = !state.busy) {
                    Icon(Icons.Default.Delete, contentDescription = null, tint = colors.watchlist)
                }
            }
            Text(stringResource(R.string.gunpla_choose_runner_hint), color = colors.mist)
            if (kit.runners.isEmpty()) {
                Text(stringResource(R.string.gunpla_need_runners_first), color = colors.mist)
            }
            kit.runners.forEach { runner ->
                CtkPanel(padding = CtkPanelPadding.Md) {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clickable { onPickRunner(runner.id) },
                    ) {
                        Text(
                            if (runner.plateCount <= 1) runner.code
                            else stringResource(R.string.gunpla_runner_with_plates, runner.code, runner.plateCount),
                            fontWeight = FontWeight.Bold,
                            color = colors.ink,
                        )
                        Text(
                            stringResource(R.string.gunpla_runner_part_stats, runner.partCount, runner.linkedCount),
                            style = CtkTypography.bodySmall,
                            color = colors.mist,
                        )
                    }
                }
            }
        }
        SectionStep.Link -> if (active != null) {
            val linkRunner = kit.runners.find { it.id == state.linkRunnerId }
            TextButton(onClick = onBackToPickRunner) {
                Text("← ${stringResource(R.string.gunpla_choose_runner)}")
            }
            Text(
                "${active.name} · ${linkRunner?.code.orEmpty()}",
                fontWeight = FontWeight.Bold,
                color = colors.ink,
            )
            val linkParts = kit.parts
                .filter { it.runnerId == state.linkRunnerId }
                .sortedWith(
                    compareBy(
                        { it.partNumber.toIntOrNull() ?: Int.MAX_VALUE },
                        { it.partNumber },
                    ),
                )
            val remaining = linkParts.count { !it.sectionIds.contains(active.id) }
            Button(
                onClick = onLinkAllEmpty,
                enabled = !state.busy && remaining > 0,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(stringResource(R.string.gunpla_link_all_empty, remaining))
            }
            linkParts.forEach { part ->
                val linked = part.sectionIds.contains(active.id)
                val otherNames = part.sectionIds
                    .mapIndexedNotNull { index, id ->
                        if (id != active.id) part.sectionNames.getOrNull(index) else null
                    }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = linked,
                        onCheckedChange = { onSetPartLinked(part.id, it) },
                    )
                    Column {
                        Text(part.label, color = colors.ink)
                        if (otherNames.isNotEmpty()) {
                            Text(
                                otherNames.joinToString(", "),
                                style = CtkTypography.bodySmall,
                                color = colors.mist,
                            )
                        }
                    }
                }
            }
            Button(
                onClick = onBackToPickRunner,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(stringResource(R.string.gunpla_done_pick_another))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SummaryTab(
    blocks: List<SummarySectionBlock>,
    onSetSectionRunnerCut: (Int, Int, Boolean) -> Unit,
    onSetPartCut: (Int, Boolean) -> Unit,
) {
    val colors = CtkTheme.colors
    var viewingId by remember { mutableStateOf<Int?>(null) }
    val viewing = blocks.find { it.section.id == viewingId }

    viewing?.let { block ->
        AlertDialog(
            onDismissRequest = { viewingId = null },
            title = { Text(block.section.name) },
            text = {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(max = 480.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SummarySectionBody(
                        block = block,
                        onSetSectionRunnerCut = onSetSectionRunnerCut,
                        onSetPartCut = onSetPartCut,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { viewingId = null }) {
                    Text(stringResource(R.string.action_close))
                }
            },
        )
    }

    Text(stringResource(R.string.gunpla_summary_hint), color = colors.mist, style = CtkTypography.bodyMedium)
    blocks.forEach { block ->
        CtkPanel(padding = CtkPanelPadding.Md) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(block.section.name, fontWeight = FontWeight.Bold, color = colors.ink)
                    Text(
                        if (block.runners.isEmpty()) {
                            stringResource(R.string.gunpla_summary_empty_section)
                        } else {
                            stringResource(
                                R.string.gunpla_section_meta,
                                block.runners.sumOf { it.parts.size },
                                block.runners.joinToString(", ") { it.code },
                            )
                        },
                        style = CtkTypography.bodySmall,
                        color = colors.mist,
                    )
                }
                TextButton(onClick = { viewingId = block.section.id }) {
                    Text(stringResource(R.string.action_view))
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SummarySectionBody(
    block: SummarySectionBlock,
    onSetSectionRunnerCut: (Int, Int, Boolean) -> Unit,
    onSetPartCut: (Int, Boolean) -> Unit,
) {
    val colors = CtkTheme.colors
    if (block.runners.isEmpty()) {
        Text(stringResource(R.string.gunpla_summary_empty_section), color = colors.mist)
        return
    }
    block.runners.forEach { runner ->
        Row(verticalAlignment = Alignment.Top) {
            Checkbox(
                checked = runner.allCut,
                onCheckedChange = {
                    onSetSectionRunnerCut(block.section.id, runner.runnerId, it)
                },
            )
            Column {
                Text(
                    if (runner.plateCount <= 1) runner.code
                    else stringResource(
                        R.string.gunpla_runner_with_plates,
                        runner.code,
                        runner.plateCount,
                    ),
                    fontWeight = FontWeight.SemiBold,
                    color = colors.ink,
                )
                if (runner.colors.isNotBlank()) {
                    Text(runner.colors, style = CtkTypography.bodySmall, color = colors.mist)
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    runner.parts.forEach { part ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(
                                checked = part.isCut,
                                onCheckedChange = { onSetPartCut(part.id, it) },
                            )
                            Text(
                                stringResource(R.string.gunpla_summary_part_cut, part.partNumber),
                                color = colors.ink,
                                style = CtkTypography.bodySmall,
                            )
                        }
                    }
                }
            }
        }
    }
}
