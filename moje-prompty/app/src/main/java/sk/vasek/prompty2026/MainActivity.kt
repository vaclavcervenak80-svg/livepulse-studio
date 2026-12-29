package sk.vasek.prompty2026

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.launch
import sk.vasek.prompty2026.asr.AsrEngineFactory
import sk.vasek.prompty2026.asr.DictationEvent
import sk.vasek.prompty2026.asr.OfflineAsrEngine
import sk.vasek.prompty2026.domain.CleanupOptions
import sk.vasek.prompty2026.domain.ItemKind
import sk.vasek.prompty2026.domain.PromptCleaner
import sk.vasek.prompty2026.domain.SavedItem
import sk.vasek.prompty2026.domain.SavedItemRepository
import sk.vasek.prompty2026.storage.FileSavedItemStore
import sk.vasek.prompty2026.ui.theme.AccentPink
import sk.vasek.prompty2026.ui.theme.AppColorScheme
import sk.vasek.prompty2026.ui.theme.AppTypography
import sk.vasek.prompty2026.ui.theme.BackgroundGradient
import sk.vasek.prompty2026.ui.theme.ButtonShape
import sk.vasek.prompty2026.ui.theme.CardShape
import sk.vasek.prompty2026.ui.theme.CleanGradient
import sk.vasek.prompty2026.ui.theme.DictateGradient
import sk.vasek.prompty2026.ui.theme.DictateStopGradient
import sk.vasek.prompty2026.ui.theme.GradientLight
import sk.vasek.prompty2026.ui.theme.GradientMuted
import sk.vasek.prompty2026.ui.theme.GlassCardColors
import sk.vasek.prompty2026.ui.theme.SurfaceGlass
import sk.vasek.prompty2026.ui.theme.SurfaceGlassAlt
import java.io.File
import java.text.DateFormat
import java.util.Date
import java.util.UUID

class MainActivity : ComponentActivity() {
    private var permissionCallback: ((Boolean) -> Unit)? = null

    private val requestMicPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            permissionCallback?.invoke(granted)
            permissionCallback = null
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = AppColorScheme, typography = AppTypography) {
                MainScreen(
                    onRequestMic = { request -> requestMicrophone(request) },
                )
            }
        }
    }

    private fun requestMicrophone(callback: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED
        ) {
            callback(true)
        } else {
            permissionCallback = callback
            requestMicPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
}

private enum class ScreenTab { EDITOR, PROMPTS, MESSAGES }

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun MainScreen(onRequestMic: (request: (Boolean) -> Unit) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val repository = remember {
        SavedItemRepository(
            store = FileSavedItemStore(File(context.filesDir, "moje_texty.json")),
            idFactory = { UUID.randomUUID().toString() },
        )
    }

    var engine by remember { mutableStateOf<OfflineAsrEngine?>(null) }
    LaunchedEffect(Unit) {
        engine = AsrEngineFactory.create(context.applicationContext)
    }
    DisposableEffect(engine) {
        onDispose { engine?.close() }
    }

    var text by rememberSaveable { mutableStateOf("") }
    var options by rememberSaveable { mutableStateOf(CleanupOptions.DEFAULT) }
    var tab by rememberSaveable { mutableStateOf(ScreenTab.EDITOR) }
    var query by rememberSaveable { mutableStateOf("") }
    var items by remember { mutableStateOf(emptyList<SavedItem>()) }
    var statusText by remember { mutableStateOf(context.getString(R.string.model_status_loading)) }
    var isRecording by remember { mutableStateOf(false) }
    var isBusy by remember { mutableStateOf(false) }
    var showInfo by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<SavedItem?>(null) }

    fun refreshItems() {
        items = repository.reload()
    }

    LaunchedEffect(Unit) { refreshItems() }

    LaunchedEffect(engine) {
        val info = engine?.info
        if (info != null) {
            statusText = if (info.available) {
                context.getString(R.string.status_ready)
            } else {
                "${context.getString(R.string.model_status_unavailable)}: ${info.detail}"
            }
        }
    }

    fun notify(message: String) {
        statusText = message
        scope.launch { snackbarHostState.showSnackbar(message) }
    }

    fun copyText(value: String) {
        if (value.isBlank()) {
            notify(context.getString(R.string.msg_empty_text))
            return
        }
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(context.getString(R.string.app_name), value))
        notify(context.getString(R.string.msg_copied))
    }

    fun shareText(value: String) {
        if (value.isBlank()) {
            notify(context.getString(R.string.msg_empty_text))
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, value)
        }
        runCatching {
            context.startActivity(Intent.createChooser(intent, context.getString(R.string.action_share)))
        }.onFailure { notify(context.getString(R.string.msg_no_share)) }
    }

    fun saveItem(kind: ItemKind) {
        if (text.isBlank()) {
            notify(context.getString(R.string.msg_empty_text))
            return
        }
        val saved = repository.add(kind, text, System.currentTimeMillis())
        if (saved != null) {
            refreshItems()
            notify(
                context.getString(
                    if (kind == ItemKind.PROMPT) R.string.msg_saved_prompt else R.string.msg_saved_message
                )
            )
        }
    }

    fun handleDictationEvent(event: DictationEvent) {
        when (event) {
            is DictationEvent.Recording -> {
                statusText = context.getString(
                    R.string.status_recording, event.seconds, event.maxSeconds
                )
            }
            DictationEvent.Transcribing -> {
                isRecording = false
                isBusy = true
                statusText = context.getString(R.string.status_transcribing)
            }
            is DictationEvent.Result -> {
                isRecording = false
                isBusy = false
                if (event.text.isNotBlank()) {
                    text = if (text.isBlank()) event.text else "${text.trimEnd()}\n\n${event.text}"
                    tab = ScreenTab.EDITOR
                    statusText = context.getString(R.string.status_dictated)
                } else {
                    statusText = context.getString(R.string.status_ready)
                }
            }
            is DictationEvent.Failure -> {
                isRecording = false
                isBusy = false
                notify(event.message)
            }
        }
    }

    fun startDictation() {
        val currentEngine = engine
        if (currentEngine == null) {
            notify(context.getString(R.string.model_status_loading))
            return
        }
        if (!currentEngine.info.available) {
            scope.launch { currentEngine.startCapture(::handleDictationEvent) }
            return
        }
        onRequestMic { granted ->
            if (granted) {
                scope.launch {
                    isRecording = true
                    currentEngine.startCapture(::handleDictationEvent)
                }
            } else {
                notify(context.getString(R.string.msg_permission_denied))
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(BackgroundGradient))
    ) {
        // Jemné dekoratívne gradientové svetlá (bez textu a bez fokusu pre TalkBack).
        Box(
            modifier = Modifier
                .size(260.dp)
                .offset(x = 120.dp, y = (-90).dp)
                .clip(CircleShape)
                .background(
                    Brush.radialGradient(
                        listOf(Color(0xFF7C3AED).copy(alpha = 0.35f), Color.Transparent)
                    )
                )
        )
        Box(
            modifier = Modifier
                .size(220.dp)
                .offset(x = (-80).dp, y = 380.dp)
                .clip(CircleShape)
                .background(
                    Brush.radialGradient(
                        listOf(Color(0xFFDB2777).copy(alpha = 0.22f), Color.Transparent)
                    )
                )
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 20.dp)
                .semantics { isTraversalGroup = true },
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 1. Hlavička a prístupná informácia o modeli.
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(R.string.header_title),
                        style = MaterialTheme.typography.headlineSmall,
                        color = Color.White,
                    )
                    Text(
                        text = stringResource(R.string.header_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        color = GradientMuted,
                    )
                }
                val infoCd = stringResource(R.string.cd_model_info)
                IconButton(
                    onClick = { showInfo = true },
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(SurfaceGlassAlt)
                        .semantics { contentDescription = infoCd },
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_info),
                        contentDescription = null,
                        tint = Color.Unspecified,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }

            // 2. Dominantné tlačidlo DIKTOVAŤ – vždy hneď pod nadpisom, najväčšie na obrazovke.
            val dictateCd = if (isRecording || isBusy) {
                stringResource(R.string.cd_dictate_busy)
            } else {
                stringResource(R.string.cd_dictate_start)
            }
            Button(
                onClick = {
                    if (isRecording || isBusy) {
                        scope.launch { engine?.stopAndTranscribe() }
                    } else {
                        startDictation()
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(112.dp)
                    .clip(ButtonShape)
                    .background(
                        Brush.linearGradient(
                            if (isRecording) DictateStopGradient else DictateGradient
                        )
                    )
                    .semantics { contentDescription = dictateCd },
                shape = ButtonShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color.Transparent,
                    contentColor = Color.White,
                ),
                border = BorderStroke(2.dp, Color.White.copy(alpha = 0.28f)),
            ) {
                Icon(
                    painter = painterResource(if (isRecording) R.drawable.ic_stop else R.drawable.ic_mic),
                    contentDescription = null,
                    tint = Color.Unspecified,
                    modifier = Modifier.size(38.dp),
                )
                Spacer(Modifier.size(14.dp))
                Text(
                    text = stringResource(
                        if (isRecording) R.string.dictate_stop_button else R.string.dictate_button
                    ),
                    fontSize = if (isRecording) 20.sp else 26.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = Color.White,
                    maxLines = 2,
                )
            }

            // 3. Stavový riadok s oznámením pre TalkBack.
            Card(colors = GlassCardColors, shape = CardShape) {
                Text(
                    text = statusText,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                    style = MaterialTheme.typography.bodyMedium,
                    color = GradientLight,
                )
            }

            // 4. Editor textu.
            Card(colors = GlassCardColors, shape = CardShape) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = text,
                        onValueChange = { text = it },
                        label = { Text(stringResource(R.string.editor_label)) },
                        placeholder = { Text(stringResource(R.string.editor_placeholder)) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 200.dp),
                        minLines = 6,
                        shape = CardShape,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Default),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = Color.White,
                            unfocusedTextColor = Color.White,
                            focusedBorderColor = GradientLight,
                            unfocusedBorderColor = Color(0xFFA5B4FC),
                            focusedLabelColor = GradientLight,
                            unfocusedLabelColor = GradientMuted,
                            focusedPlaceholderColor = Color(0xFFCBD5E1),
                            unfocusedPlaceholderColor = Color(0xFFCBD5E1),
                            cursorColor = AccentPink,
                        ),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        val words = text.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }.size
                        Text(
                            text = stringResource(R.string.word_count, words, text.length),
                            style = MaterialTheme.typography.bodyMedium,
                            color = GradientMuted,
                        )
                        TextButton(
                            onClick = { text = "" },
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .semantics { contentDescription = context.getString(R.string.cd_clear) },
                        ) {
                            Text(stringResource(R.string.action_clear), color = GradientLight)
                        }
                    }
                }
            }

            // 5. Možnosti čistenia promptu.
            Card(colors = GlassCardColors, shape = CardShape) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = stringResource(R.string.cleanup_title),
                        style = MaterialTheme.typography.titleMedium,
                        color = Color.White,
                    )
                    val chips = listOf(
                        Triple(R.string.chip_spaces, { o: CleanupOptions, v: Boolean -> o.copy(normalizeSpaces = v) }, options.normalizeSpaces),
                        Triple(R.string.chip_punctuation, { o: CleanupOptions, v: Boolean -> o.copy(fixPunctuation = v) }, options.fixPunctuation),
                        Triple(R.string.chip_capitalize, { o: CleanupOptions, v: Boolean -> o.copy(capitalizeSentences = v) }, options.capitalizeSentences),
                        Triple(R.string.chip_paragraphs, { o: CleanupOptions, v: Boolean -> o.copy(normalizeParagraphs = v) }, options.normalizeParagraphs),
                        Triple(R.string.chip_fillers, { o: CleanupOptions, v: Boolean -> o.copy(removeFillers = v) }, options.removeFillers),
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        chips.forEach { (labelRes, setter, selected) ->
                            val label = stringResource(labelRes)
                            val cd = context.getString(
                                if (selected) R.string.cd_chip_on else R.string.cd_chip_off,
                                label,
                            )
                            FilterChip(
                                selected = selected,
                                onClick = { options = setter(options, !selected) },
                                label = { Text(label, fontSize = 15.sp) },
                                modifier = Modifier
                                    .heightIn(min = 52.dp)
                                    .semantics { contentDescription = cd },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = Color(0xFF6D28D9),
                                    selectedLabelColor = Color.White,
                                    containerColor = SurfaceGlassAlt,
                                    labelColor = Color.White,
                                ),
                                border = FilterChipDefaults.filterChipBorder(
                                    enabled = true,
                                    selected = selected,
                                    borderColor = Color(0xFFA5B4FC),
                                    selectedBorderColor = Color.White,
                                ),
                            )
                        }
                    }
                }
            }

            // 6. Akcie nad textom.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                GradientActionButton(
                    text = stringResource(R.string.action_clean),
                    iconRes = R.drawable.ic_sparkle,
                    description = stringResource(R.string.cd_clean),
                    gradient = CleanGradient,
                ) {
                    if (text.isBlank()) {
                        notify(context.getString(R.string.msg_empty_text))
                    } else {
                        text = PromptCleaner.clean(text, options)
                        notify(context.getString(R.string.msg_cleaned))
                    }
                }
                ActionButton(
                    text = stringResource(R.string.action_copy),
                    iconRes = R.drawable.ic_copy,
                    description = stringResource(R.string.cd_copy),
                ) { copyText(text) }
                ActionButton(
                    text = stringResource(R.string.action_save_prompt),
                    iconRes = R.drawable.ic_save,
                    description = stringResource(R.string.cd_save_prompt),
                ) { saveItem(ItemKind.PROMPT) }
                ActionButton(
                    text = stringResource(R.string.action_save_message),
                    iconRes = R.drawable.ic_save,
                    description = stringResource(R.string.cd_save_message),
                ) { saveItem(ItemKind.MESSAGE) }
                ActionButton(
                    text = stringResource(R.string.action_share),
                    iconRes = R.drawable.ic_share,
                    description = stringResource(R.string.cd_share),
                ) { shareText(text) }
            }

            // 7. Prepínač obrazoviek / zoznamy uložených textov.
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ScreenTab.entries.forEach { entry ->
                    val selected = tab == entry
                    val label = stringResource(
                        when (entry) {
                            ScreenTab.EDITOR -> R.string.tab_editor
                            ScreenTab.PROMPTS -> R.string.tab_prompts
                            ScreenTab.MESSAGES -> R.string.tab_messages
                        }
                    )
                    val cd = stringResource(
                        when (entry) {
                            ScreenTab.EDITOR -> R.string.cd_tab_editor
                            ScreenTab.PROMPTS -> R.string.cd_tab_prompts
                            ScreenTab.MESSAGES -> R.string.cd_tab_messages
                        }
                    )
                    Button(
                        onClick = { tab = entry },
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 60.dp)
                            .clip(ButtonShape)
                            .then(
                                if (selected) Modifier.background(Brush.linearGradient(CleanGradient))
                                else Modifier.background(SurfaceGlassAlt)
                            )
                            .semantics { contentDescription = cd },
                        shape = ButtonShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.Transparent,
                            contentColor = Color.White,
                        ),
                        border = BorderStroke(
                            1.dp,
                            if (selected) Color.White.copy(alpha = 0.4f) else Color(0xFFA5B4FC)
                        ),
                    ) {
                        Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            if (tab != ScreenTab.EDITOR) {
                val kind = if (tab == ScreenTab.PROMPTS) ItemKind.PROMPT else ItemKind.MESSAGE
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = { Text(stringResource(R.string.search_label)) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .semantics { contentDescription = context.getString(R.string.cd_search) },
                    shape = ButtonShape,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedBorderColor = GradientLight,
                        unfocusedBorderColor = Color(0xFFA5B4FC),
                        focusedLabelColor = GradientLight,
                        unfocusedLabelColor = GradientMuted,
                        cursorColor = AccentPink,
                    ),
                )
                val visibleItems = repository.list(kind = kind, query = query)
                if (visibleItems.isEmpty()) {
                    Card(colors = GlassCardColors, shape = CardShape) {
                        Text(
                            text = stringResource(R.string.empty_list),
                            modifier = Modifier.padding(16.dp),
                            color = GradientLight,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                } else {
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.heightIn(max = 900.dp),
                    ) {
                        items(visibleItems, key = { it.id }) { item ->
                            SavedItemCard(
                                item = item,
                                onOpen = {
                                    text = item.body
                                    tab = ScreenTab.EDITOR
                                    notify(context.getString(R.string.status_dictated))
                                },
                                onCopy = { copyText(item.body) },
                                onShare = { shareText(item.body) },
                                onDelete = { pendingDelete = item },
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }

        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
        ) { data ->
            Snackbar(
                snackbarData = data,
                containerColor = Color(0xFF312E81),
                contentColor = Color.White,
                shape = ButtonShape,
            )
        }
    }

    if (pendingDelete != null) {
        val item = pendingDelete!!
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text(stringResource(R.string.dialog_delete_title), color = Color.White) },
            text = {
                Text(
                    stringResource(R.string.dialog_delete_message, item.title),
                    color = GradientLight,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    repository.delete(item.id)
                    refreshItems()
                    pendingDelete = null
                    notify(context.getString(R.string.msg_deleted))
                }) {
                    Text(stringResource(R.string.dialog_delete), color = Color(0xFFFDA4AF))
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) {
                    Text(stringResource(R.string.dialog_cancel), color = GradientLight)
                }
            },
            containerColor = SurfaceGlass,
        )
    }

    if (showInfo) {
        AlertDialog(
            onDismissRequest = { showInfo = false },
            title = { Text(stringResource(R.string.info_title), color = Color.White) },
            text = {
                Text(
                    stringResource(R.string.info_body),
                    color = GradientLight,
                    style = MaterialTheme.typography.bodyMedium,
                )
            },
            confirmButton = {
                TextButton(onClick = { showInfo = false }) {
                    Text(stringResource(R.string.dialog_ok), color = GradientLight)
                }
            },
            containerColor = SurfaceGlass,
        )
    }
}

@Composable
private fun ActionButton(
    text: String,
    iconRes: Int,
    description: String,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        modifier = Modifier
            .heightIn(min = 56.dp)
            .clip(ButtonShape)
            .background(SurfaceGlassAlt)
            .semantics { contentDescription = description },
        shape = ButtonShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent,
            contentColor = Color.White,
        ),
        border = BorderStroke(1.dp, Color(0xFFA5B4FC)),
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
            tint = Color.Unspecified,
            modifier = Modifier.size(22.dp),
        )
        Spacer(Modifier.size(8.dp))
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun GradientActionButton(
    text: String,
    iconRes: Int,
    description: String,
    gradient: List<Color>,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        modifier = Modifier
            .heightIn(min = 56.dp)
            .clip(ButtonShape)
            .background(Brush.linearGradient(gradient))
            .semantics { contentDescription = description },
        shape = ButtonShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent,
            contentColor = Color.White,
        ),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
            tint = Color.Unspecified,
            modifier = Modifier.size(22.dp),
        )
        Spacer(Modifier.size(8.dp))
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SavedItemCard(
    item: SavedItem,
    onOpen: () -> Unit,
    onCopy: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit,
) {
    val date = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT)
        .format(Date(item.updatedAt))
    val kindLabel = stringResource(
        if (item.kind == ItemKind.PROMPT) R.string.tab_prompts else R.string.tab_messages
    )
    Card(colors = GlassCardColors, shape = CardShape) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = item.title,
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "$kindLabel · $date",
                style = MaterialTheme.typography.bodyMedium,
                color = GradientMuted,
            )
            Text(
                text = item.body,
                style = MaterialTheme.typography.bodyMedium,
                color = GradientLight,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis,
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SmallActionButton(
                    label = stringResource(R.string.item_open),
                    iconRes = R.drawable.ic_edit,
                    description = stringResource(R.string.cd_open_item, item.title),
                    onClick = onOpen,
                )
                SmallActionButton(
                    label = stringResource(R.string.action_copy),
                    iconRes = R.drawable.ic_copy,
                    description = stringResource(R.string.cd_copy_item, item.title),
                    onClick = onCopy,
                )
                SmallActionButton(
                    label = stringResource(R.string.action_share),
                    iconRes = R.drawable.ic_share,
                    description = stringResource(R.string.cd_share_item, item.title),
                    onClick = onShare,
                )
                SmallActionButton(
                    label = stringResource(R.string.dialog_delete),
                    iconRes = R.drawable.ic_delete,
                    description = stringResource(R.string.cd_delete_item, item.title),
                    tint = Color(0xFFFDA4AF),
                    onClick = onDelete,
                )
            }
        }
    }
}

@Composable
private fun SmallActionButton(
    label: String,
    iconRes: Int,
    description: String,
    tint: Color = Color.White,
    onClick: () -> Unit,
) {
    TextButton(
        onClick = onClick,
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(ButtonShape)
            .background(SurfaceGlassAlt)
            .semantics { contentDescription = description },
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(20.dp),
        )
        Spacer(Modifier.size(6.dp))
        Text(label, fontSize = 14.sp, color = tint)
    }
}
