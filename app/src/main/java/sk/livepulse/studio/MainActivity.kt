package sk.livepulse.studio

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.random.Random

private const val TEXT_CANCEL = "Zrušiť"
private const val TEXT_CONNECT_UPPER = "PRIPOJIŤ NA LIVE"
private const val TEXT_CONNECT = "Pripojiť na LIVE"

/**
 * Main Android activity hosting the LivePulse Studio UI, pages and dialogs.
 */
class MainActivity : Activity() {
    private enum class ActionSection(val title: String, val subtitle: String) {
        RULES("Pravidlá", "Automatizácie udalostí"),
        SOUNDS("Zvuky", "Tóny udalostí a darčekov"),
        TTS("TTS", "Slovenský hlas a čítanie"),
        GOALS("Ciele", "Ciele komunity"),
        SCORES("Body", "Rebríček komunity")
    }

    private val pages = listOf("Domov", "Chat", "Akcie", "Nastavenia")
    private val navButtons = mutableListOf<Button>()
    private lateinit var session: StudioSession
    private val data: StudioData
        get() = session.data
    private lateinit var pageBody: LinearLayout
    private lateinit var currentContainer: LinearLayout
    private lateinit var statusView: TextView
    private lateinit var liveUsernameInput: EditText
    private lateinit var liveConnectButton: Button
    private lateinit var liveDisconnectButton: Button
    private var lastAnnouncedLiveStatus = ""
    private var listenerRegistered = false
    private var page = 0
    private var actionSection: ActionSection? = null
    private var eventFilter: EventType? = null
    private var pendingPermissionAction: (() -> Unit)? = null

    private val sessionListener = object : StudioListener {
        override fun onStudioDataChanged() {
            refreshStatusOnly()
            if (page == 0 || page == 1) render()
            updateConnectionButtons()
        }

        override fun onLiveStatusChanged(state: LiveConnectionState, status: String) {
            refreshStatusOnly(announceChange = true)
            updateConnectionButtons()
            if (page == 0) render()
        }

        override fun onAnnouncement(message: String) {
            announce(message)
        }
    }

    /** Builds the Android activity and renders the dashboard. */
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        session = StudioSession.get(this)
        buildShell()
        render()
        if (data.liveEnabled && data.liveUsername.isNotBlank() && !session.isConnectionActive()) {
            session.startLive(data.liveUsername)
        }
    }

    /** Registers the session listener and refreshes status when visible. */
    override fun onStart() {
        super.onStart()
        session = StudioSession.get(this)
        if (!listenerRegistered) {
            session.registerListener(sessionListener)
            listenerRegistered = true
        }
        refreshStatusOnly()
        updateConnectionButtons()
    }

    /** Unregisters the session listener when hidden. */
    override fun onStop() {
        if (listenerRegistered) {
            session.unregisterListener(sessionListener)
            listenerRegistered = false
        }
        super.onStop()
    }

    /** Releases session resources and unregisters the listener. */
    override fun onDestroy() {
        if (listenerRegistered) {
            session.unregisterListener(sessionListener)
            listenerRegistered = false
        }
        if (isFinishing) {
            session.releaseIfIdle()
        }
        super.onDestroy()
    }

    /** Handles notification permission result and resumes any pending action. */
    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQUEST_NOTIFICATIONS) return
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (!granted) announce(getString(R.string.notification_permission_denied))
        val pending = pendingPermissionAction
        pendingPermissionAction = null
        pending?.invoke()
        if (::pageBody.isInitialized && page == 3) render()
    }

    private fun buildShell() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xFF071314.toInt())
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(14), dp(20), dp(10))
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        header.addView(ImageView(this).apply {
            setImageResource(R.drawable.logo_vasek)
            contentDescription = "Logo LivePulse Studio"
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
        }, LinearLayout.LayoutParams(dp(58), dp(58)).apply { marginEnd = dp(12) })
        val titles = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titles.addView(TextView(this).apply {
            text = "LIVEPULSE STUDIO"
            textSize = 12f
            setTextColor(0xFF7FB9B1.toInt())
            letterSpacing = 0.15f
            contentDescription = "LivePulse Studio"
        })
        titles.addView(TextView(this).apply {
            text = "LIVE riadenie"
            textSize = 23f
            setTextColor(0xFFFFFFFF.toInt())
            contentDescription = "LIVE riadenie"
        })
        titles.addView(TextView(this).apply {
            text = getString(R.string.app_signature)
            textSize = 13f
            setTextColor(0xFFB6CBC7.toInt())
            contentDescription = getString(R.string.app_signature)
        })
        header.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        top.addView(header)

        statusView = TextView(this).apply {
            textSize = 15f
            setTextColor(0xFFE8F1EF.toInt())
            setPadding(dp(12), dp(12), dp(12), dp(12))
            setBackgroundColor(0xFF143337.toInt())
            minHeight = dp(52)
            gravity = Gravity.CENTER_VERTICAL
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        top.addView(statusView, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(8)
        })

        val connectCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setBackgroundColor(0xFF123033.toInt())
        }
        liveUsernameInput = EditText(this).apply {
            hint = "TikTok meno (napr. @tvoje_meno)"
            contentDescription = "TikTok meno"
            setText(data.liveUsername)
            isSingleLine = true
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF91AAA6.toInt())
            textSize = 18f
            minHeight = dp(60)
            imeOptions = EditorInfo.IME_ACTION_DONE
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_DONE) {
                    startLiveConnection()
                    true
                } else {
                    false
                }
            }
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
                override fun afterTextChanged(s: android.text.Editable?) {
                    val value = s?.toString()?.trim()?.take(StudioDataCodec.MAX_USERNAME).orEmpty()
                    if (!isLiveActive() && value != data.liveUsername) {
                        data.liveUsername = value
                        session.persist()
                    }
                }
            })
        }
        connectCard.addView(liveUsernameInput)
        liveConnectButton = Button(this).apply {
            text = TEXT_CONNECT_UPPER
            minHeight = dp(64)
            textSize = 18f
            setTextColor(0xFFFFFFFF.toInt())
            setBackgroundColor(0xFFFF5C69.toInt())
            contentDescription = TEXT_CONNECT
            setOnClickListener { startLiveConnection() }
        }
        connectCard.addView(liveConnectButton, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(8)
        })
        liveDisconnectButton = Button(this).apply {
            text = "Odpojiť"
            minHeight = dp(60)
            textSize = 16f
            setTextColor(0xFFBFD1CE.toInt())
            contentDescription = "Odpojiť od LIVE a zastaviť čítanie na pozadí"
            setOnClickListener { stopLiveConnection() }
        }
        connectCard.addView(liveDisconnectButton, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(6)
        })
        updateConnectionButtons()
        top.addView(connectCard)
        root.addView(top)

        val scroll = ScrollView(this).apply { isFillViewport = true }
        pageBody = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(8), dp(16), dp(28))
        }
        currentContainer = pageBody
        scroll.addView(pageBody)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        val bottom = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(4), dp(4), dp(4), dp(6))
            setBackgroundColor(0xFF0D2022.toInt())
            contentDescription = "Spodná navigácia"
        }
        pages.forEachIndexed { index, label ->
            val navButton = Button(this).apply {
                text = label
                minHeight = dp(60)
                textSize = 13f
                setOnClickListener { openPage(index) }
            }
            navButtons.add(navButton)
            bottom.addView(navButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        root.addView(bottom)
        setContentView(root)
        updateNavButtons()
    }

    private fun render() {
        statusView.text = liveStatusText()
        updateNavButtons()
        pageBody.removeAllViews()
        currentContainer = pageBody
        when (page) {
            0 -> dashboard()
            1 -> eventsPage()
            2 -> actionsPage()
            3 -> settingsPage()
        }
    }

    private fun openPage(index: Int) {
        val safeIndex = index.coerceIn(0, pages.lastIndex)
        page = safeIndex
        actionSection = null
        render()
        announce("Strana ${safeIndex + 1} z ${pages.size}: ${pages[safeIndex]}")
    }

    private fun openSection(section: ActionSection) {
        page = 2
        actionSection = section
        render()
        announce("Sekcia ${section.title}, strana 1 z 1")
    }

    private fun updateNavButtons() {
        navButtons.forEachIndexed { index, button ->
            val label = pages.getOrElse(index) { "" }
            val selected = index == page
            button.setTextColor(if (selected) 0xFFFF767F.toInt() else 0xFF9FB1AE.toInt())
            button.contentDescription = if (selected) {
                "$label, karta ${index + 1} z ${pages.size}, vybratá"
            } else {
                "$label, karta ${index + 1} z ${pages.size}"
            }
        }
    }

    private fun refreshStatusOnly(announceChange: Boolean = true) {
        if (!::statusView.isInitialized) return
        val status = liveStatusText()
        statusView.text = status
        statusView.contentDescription = status
        if (announceChange && status != lastAnnouncedLiveStatus) {
            lastAnnouncedLiveStatus = status
            statusView.announceForAccessibility(status)
        }
    }

    private fun liveStatusText(): String =
        LiveStatusFormatter.format(data.liveState, data.liveUsername, data.liveStatusMessage)

    private fun isLiveActive(): Boolean =
        session.isConnectionActive() ||
            data.liveState == LiveConnectionState.CONNECTING ||
            data.liveState == LiveConnectionState.CONNECTED ||
            data.liveState == LiveConnectionState.RECONNECTING

    private fun updateConnectionButtons() {
        if (!::liveConnectButton.isInitialized || !::liveDisconnectButton.isInitialized) return
        val active = isLiveActive()
        liveDisconnectButton.visibility = if (active) View.VISIBLE else View.GONE
        liveConnectButton.text = if (active) "Znova pripojiť" else TEXT_CONNECT_UPPER
        liveConnectButton.contentDescription = if (active) "Znova pripojiť na LIVE" else TEXT_CONNECT
    }

    private fun startLiveConnection() {
        val raw = liveUsernameInput.text.toString()
        if (TikTokUsernameParser.parse(raw) == null) {
            session.startLive(raw)
            return
        }
        withNotificationPermission {
            session.startLive(raw)
        }
    }

    private fun stopLiveConnection() {
        session.disconnectLive(markDisabled = true)
        announce("LIVE bolo odpojené")
        render()
    }

    private fun withNotificationPermission(action: () -> Unit) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            action()
            return
        }
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            action()
            return
        }
        pendingPermissionAction = action
        AlertDialog.Builder(this)
            .setTitle(R.string.notification_permission_title)
            .setMessage(R.string.notification_permission_message)
            .setPositiveButton(R.string.notification_permission_allow) { _, _ ->
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
            }
            .setNegativeButton(R.string.notification_permission_deny) { _, _ ->
                val pending = pendingPermissionAction
                pendingPermissionAction = null
                announce(getString(R.string.notification_permission_denied))
                pending?.invoke()
            }
            .setOnCancelListener {
                pendingPermissionAction = null
            }
            .show()
    }

    private fun dashboard() {
        heading("Prehľad")
        liveSummaryCard()
        quickActionsCard()
        backgroundReadingCard()
        eventStatsGrid()
        communityScoresCard()
        activeGoalCard()
        latestEventCard()
    }

    private fun liveSummaryCard() {
        card {
            label("TikTok LIVE")
            label(liveStatusText())
            row {
                val active = isLiveActive()
                actionButton(if (active) "Odpojiť" else TEXT_CONNECT_UPPER,
                    if (active) "Odpojiť od LIVE" else TEXT_CONNECT) {
                    if (active) stopLiveConnection() else startLiveConnection()
                }
            }
        }
    }

    private fun quickActionsCard() {
        card {
            label("Rýchle akcie")
            label("Ovládanie hlasu a stavu bez hľadania v menu.")
            row {
                actionButton("Prečítať stav LIVE", "Oznámiť aktuálny stav LIVE") {
                    announce(liveStatusText())
                }
                actionButton("Zopakovať poslednú vetu", "Zopakovať naposledy prečítanú vetu") {
                    session.repeatLastSpoken()
                }
            }
            row {
                actionButton("Zastaviť hlas", "Zastaviť čítanie a vymazať frontu hlasu") {
                    session.stopSpeech()
                    announce("Hlas zastavený")
                    render()
                }
                val paused = session.speech.isPaused()
                actionButton(if (paused) "Pokračovať v hlase" else "Pozastaviť hlas",
                    if (paused) "Pokračovať v hlasovom čítaní" else "Pozastaviť hlasové čítanie") {
                    if (paused) session.speech.resume() else session.speech.pause()
                    announce(if (paused) "Hlas pokračuje" else "Hlas pozastavený")
                    render()
                }
            }
        }
    }

    private fun backgroundReadingCard() {
        card {
            label("Čítanie na pozadí")
            label("LivePulse číta komentáre aj po minimalizovaní, zatvorení z nedávnych aplikácií alebo pri vypnutej obrazovke. V oznámení „LivePulse číta komentáre“ je tlačidlo Zastaviť.")
        }
    }

    private fun eventStatsGrid() {
        val count = data.events.size
        val stat = listOf(
            "Všetky udalosti" to count,
            "Komentáre" to countType(EventType.COMMENT),
            "Sledovania" to countType(EventType.FOLLOW),
            "Zdieľania" to countType(EventType.SHARE),
            "Darčeky" to countType(EventType.GIFT),
            "Páči sa mi" to countType(EventType.LIKE)
        )
        stat.chunked(2).forEach { pair ->
            row {
                pair.forEach { (name, value) ->
                    card(name, "$value", weight = 1f)
                }
            }
        }
    }

    private fun communityScoresCard() {
        card {
            label("Body komunity")
            label("${data.scores.values.sum()} bodov · ${data.scores.size} členov rebríčka")
        }
    }

    private fun activeGoalCard() {
        val activeGoal = data.goals.firstOrNull { !it.completed }
        card {
            label("Aktívny cieľ")
            label(activeGoal?.let { "${it.name}: ${it.progress}/${it.target} ${it.type.label.lowercase(Locale.ROOT)}" }
                ?: "Zatiaľ nemáš aktívny cieľ")
            if (activeGoal != null) progressBar(activeGoal)
            actionButton("Otvoriť ciele", "Otvoriť stránku cieľov") {
                openSection(ActionSection.GOALS)
            }
        }
    }

    private fun latestEventCard() {
        val latest = data.events.firstOrNull() ?: return
        card {
            label("Posledná udalosť")
            label("${latest.type.label} · ${latest.user}")
            if (latest.text.isNotBlank()) label(latest.text)
            actionButton("Prečítať poslednú udalosť", "Prečítať poslednú udalosť nahlas") {
                session.speakEvent(latest)
            }
        }
    }

    private fun eventsPage() {
        val activity = this
        heading("Chat a udalosti")
        label("${data.events.size} uložených udalostí · najnovšie navrchu")
        val scrollFilters = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            contentDescription = "Filtre udalostí"
        }
        val filters = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        (listOf<EventType?>(null) + EventType.entries).forEach { type ->
            filters.addView(button(type?.label ?: "Všetky", "Filtrovať: ${type?.label ?: "všetky udalosti"}") {
                eventFilter = type
                render()
                announce("Filter: ${type?.label ?: "všetky udalosti"}")
            })
        }
        scrollFilters.addView(filters)
        pageBody.addView(scrollFilters)
        val visible = data.events.filter { eventFilter == null || it.type == eventFilter }
        if (visible.isEmpty()) {
            empty("Zatiaľ tu nie sú žiadne LIVE udalosti. Po pripojení na LIVE sa zobrazia komentáre a darčeky.")
        }
        visible.forEachIndexed { index, event ->
            val position = "položka ${index + 1} z ${visible.size}"
            card {
                val identity = if (event.displayName.isNotBlank()) {
                    "${event.displayName} · ${event.user}"
                } else {
                    event.user
                }
                label("${event.type.label} · $identity")
                if (event.text.isNotBlank()) label(event.text)
                if (event.type == EventType.GIFT) {
                    val giftName = event.giftName.ifBlank { "Darček" }
                    label("$giftName · počet ${event.comboCount.coerceAtLeast(1)} · hodnota ${event.amount}")
                }
                label("${formatTime(event.time)} · ${if (event.read) "prečítané" else "neprečítané"}")
                row {
                    actionButton("Detail", "Detail udalosti, $position") {
                        val giftDetail = if (event.type == EventType.GIFT) {
                            "\nDarček: ${event.giftName.ifBlank { "Neznámy" }}\nPočet: ${event.comboCount.coerceAtLeast(1)}\nHodnota: ${event.amount}"
                        } else {
                            ""
                        }
                        AlertDialog.Builder(activity)
                            .setTitle("Detail udalosti")
                            .setMessage("${event.type.label}\nPoužívateľ: ${event.user}\n${event.text}\nČas: ${formatTime(event.time)}$giftDetail")
                            .setPositiveButton("Zavrieť", null)
                            .show()
                    }
                    actionButton("Prečítať", "Prečítať udalosť od ${event.user}, $position") {
                        session.speakEvent(event)
                    }
                    actionButton("Vymazať", "Vymazať udalosť od ${event.user}, $position") {
                        data.events.removeAll { it.id == event.id }
                        session.persist()
                        render()
                        announce("Udalosť vymazaná")
                    }
                }
            }
        }
        if (data.events.isNotEmpty()) {
            actionButton("Vymazať všetky udalosti", "Vymazať všetky udalosti po potvrdení") {
                AlertDialog.Builder(this)
                    .setTitle("Vymazať udalosti?")
                    .setMessage("Táto akcia sa nedá vrátiť späť.")
                    .setNegativeButton(TEXT_CANCEL, null)
                    .setPositiveButton("Vymazať") { _, _ ->
                        data.events.clear()
                        session.persist()
                        render()
                        announce("Udalosti vymazané")
                    }
                    .show()
            }
        }
    }

    private fun actionsPage() {
        val section = actionSection
        if (section == null) {
            heading("Akcie")
            label("Vyber si oblasť. Každá oblasť má vlastnú obrazovku s tlačidlom Späť.")
            ActionSection.entries.chunked(2).forEach { pair ->
                row {
                    pair.forEach { item ->
                        card(item.title, item.subtitle, weight = 1f) {
                            actionButton("Otvoriť", "Otvoriť ${item.title}") {
                                openSection(item)
                            }
                        }
                    }
                }
            }
            return
        }
        actionButton("Späť na Akcie", "Späť na zoznam akcií") {
            actionSection = null
            render()
            announce("Akcie, strana 1 z ${ActionSection.entries.size + 1}")
        }
        when (section) {
            ActionSection.RULES -> rulesSection()
            ActionSection.SOUNDS -> soundsSection()
            ActionSection.TTS -> ttsSection()
            ActionSection.GOALS -> goalsSection()
            ActionSection.SCORES -> scoresSection()
        }
    }

    private fun rulesSection() {
        heading("Pravidlá")
        label("Automatizuj LIVE udalosti. Pravidlá zostanú uložené v tomto zariadení.")
        actionButton("Pridať pravidlo", "Pridať nové pravidlo") { editRule(null) }
        if (data.rules.isEmpty()) empty("Zatiaľ nemáš pravidlá. Pridaj prvé pravidlo.")
        data.rules.forEachIndexed { index, rule ->
            card {
                label("${index + 1}. ${rule.name}")
                label("${if (rule.enabled) "Zapnuté" else "Vypnuté"} · ${rule.type.label} · ${rule.condition.labelFor(rule.value)} → ${rule.action.label}")
                row {
                    actionButton(if (rule.enabled) "Vypnúť" else "Zapnúť",
                        if (rule.enabled) "Vypnúť pravidlo ${rule.name}" else "Zapnúť pravidlo ${rule.name}") {
                        replaceRule(rule.copy(enabled = !rule.enabled))
                    }
                    actionButton("Upraviť", "Upraviť pravidlo ${rule.name}") { editRule(rule) }
                    actionButton("Zmazať", "Zmazať pravidlo ${rule.name}") {
                        data.rules.removeAll { it.id == rule.id }
                        session.persist()
                        render()
                        announce("Pravidlo vymazané")
                    }
                }
            }
        }
    }

    private fun ttsSection() {
        heading("Hlas a čítanie")
        ttsFiltersCard()
        ttsVoiceCard()
        ttsQueueCard()
        heading("História prečítaného")
        if (data.history.isEmpty()) empty("Zatiaľ nič nebolo prečítané.")
        data.history.take(30).forEach { card(it) }
    }

    private fun ttsFiltersCard() {
        card {
            label("Filtre čítania")
            settingToggle("Komentáre", data.settings.comments) { data.settings = data.settings.copy(comments = it) }
            settingToggle("Nové sledovania", data.settings.follows) { data.settings = data.settings.copy(follows = it) }
            settingToggle("Zdieľania", data.settings.shares) { data.settings = data.settings.copy(shares = it) }
            settingToggle("Veľké darčeky", data.settings.bigGifts) { data.settings = data.settings.copy(bigGifts = it) }
            label("Minimálna hodnota darčeka: ${data.settings.giftThreshold}")
            seekBar(data.settings.giftThreshold.coerceIn(10, 1000), 1000, "Prah veľkého darčeka") {
                data.settings = data.settings.copy(giftThreshold = it.coerceAtLeast(10))
                session.updateSettingsAndPersist()
            }
        }
    }

    private fun ttsVoiceCard() {
        card {
            label("Nastavenie hlasu")
            label("Rýchlosť: ${"%.1f".format(Locale.ROOT, data.settings.speed)}×")
            seekBar(((data.settings.speed - 0.5f) * 10).toInt(), 15, "Rýchlosť hlasu") {
                data.settings = data.settings.copy(speed = (0.5f + it / 10f).coerceIn(0.5f, 2f))
                session.updateSettingsAndPersist()
            }
            label("Výška hlasu: ${"%.1f".format(Locale.ROOT, data.settings.pitch)}×")
            seekBar(((data.settings.pitch - 0.5f) * 10).toInt(), 15, "Výška hlasu") {
                data.settings = data.settings.copy(pitch = (0.5f + it / 10f).coerceIn(0.5f, 2f))
                session.updateSettingsAndPersist()
            }
            row {
                actionButton("Prehrať ukážku hlasu", "Prehrať slovenskú ukážku hlasu") {
                    session.speech.enqueue("LivePulse Studio. Hlas je pripravený čítať LIVE komentáre.", priority = true)
                }
                actionButton(if (session.speech.isPaused()) "Pokračovať" else "Pauza",
                    if (session.speech.isPaused()) "Pokračovať v čítaní" else "Pozastaviť čítanie") {
                    if (session.speech.isPaused()) session.speech.resume() else session.speech.pause()
                    render()
                }
                actionButton("Zastaviť", "Zastaviť čítanie") {
                    session.stopSpeech()
                    render()
                }
            }
        }
    }

    private fun ttsQueueCard() {
        card {
            label("Fronta hlasu")
            label(session.speech.queueDescription())
            label("Fronta je ohraničená na ${NativeSpeech.MAX_QUEUE_ITEMS} položiek. Staré komentáre sa zahadzujú a darčeky majú prednosť.")
            row {
                actionButton("Pokračovať", "Pokračovať v čítaní fronty") {
                    session.speech.resume()
                    announce("Hlas pokračuje")
                }
                actionButton("Vymazať frontu", "Vymazať frontu hlasu") {
                    session.stopSpeech()
                    render()
                    announce("Fronta vymazaná")
                }
                actionButton("Zopakovať poslednú", "Zopakovať poslednú prečítanú vetu") {
                    session.repeatLastSpoken()
                }
            }
        }
    }

    private fun soundsSection() {
        heading("Zvuky")
        eventSoundsCard()
        heading("Zvuky darčekov")
        label("Schválené zvuky: ${GiftSoundId.approvedLabels.joinToString(", ")}.")
        giftSoundsCard()
        giftSoundItems()
        actionButton("Obnoviť predvolený schválený zoznam", "Obnoviť predvolený zoznam schválených zvukov darčekov") {
            data.giftSounds.clear()
            data.giftSounds.addAll(GiftSoundCatalog.defaults.map { it.copy() })
            session.persist()
            render()
            announce("Predvolený zoznam darčekov bol obnovený")
        }
    }

    private fun eventSoundsCard() {
        card {
            label("Tóny udalostí generované v zariadení")
            settingToggle("Zvukové efekty zapnuté", data.soundsEnabled) {
                data.soundsEnabled = it
                session.persist()
            }
            EventType.entries.forEach { type ->
                settingToggle("Tón pri udalosti: ${type.label}", data.soundMask and (1 shl type.ordinal) != 0) { checked ->
                    val bit = 1 shl type.ordinal
                    data.soundMask = if (checked) data.soundMask or bit else data.soundMask and bit.inv()
                    session.persist()
                }
            }
            label("Hlasitosť tónu: ${data.soundVolume} %")
            seekBar(data.soundVolume, 100, "Hlasitosť tónu") {
                data.soundVolume = it.coerceIn(0, 100)
                session.persist()
            }
            actionButton("Prehrať ukážku tónu", "Prehrať ukážkový tón udalosti") {
                session.sounds.play(EventType.GIFT, data.soundVolume)
            }
        }
    }

    private fun giftSoundsCard() {
        card {
            settingToggle("Zvuky darčekov zapnuté", data.soundsEnabled) {
                data.soundsEnabled = it
                session.persist()
            }
            label("Hlasitosť darčekov: ${data.giftSoundVolume} %")
            seekBar(data.giftSoundVolume, 100, "Hlasitosť darčekov") {
                data.giftSoundVolume = it.coerceIn(0, 100)
                session.giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
                session.persist()
            }
            label("Cooldown: ${data.giftCooldownSeconds} s")
            seekBar(data.giftCooldownSeconds, 10, "Cooldown darčekových zvukov") {
                data.giftCooldownSeconds = it.coerceIn(0, 10)
                session.giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
                session.persist()
            }
            settingToggle("Jemný fallback tón pre neznámy alebo zakázaný darček", data.giftFallbackEnabled) {
                data.giftFallbackEnabled = it
                session.persist()
            }
            label("Limit súčasného prehrávania: 1; fronta je ohraničená na ${GiftSoundPlayer.MAX_QUEUE_ITEMS} položiek.")
        }
    }

    private fun giftSoundItems() {
        val activity = this
        data.giftSounds.forEachIndexed { index, gift ->
            card(gift.giftName, if (gift.enabled) "Povolené · ${gift.soundId.label}" else "Zakázané") {
                settingToggle("Povoliť darček ${gift.giftName}", gift.enabled) { enabled ->
                    updateGiftEnabled(index, enabled)
                }
                val spinner = Spinner(activity).apply {
                    adapter = ArrayAdapter(
                        activity,
                        android.R.layout.simple_spinner_dropdown_item,
                        GiftSoundId.entries.map { it.label }
                    )
                    setSelection(gift.soundId.ordinal)
                    contentDescription = "Zvuk pre darček ${gift.giftName}, položka ${index + 1} z ${data.giftSounds.size}"
                    onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                        override fun onNothingSelected(parent: AdapterView<*>?) = Unit
                        override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                            val selected = GiftSoundId.entries.getOrNull(position) ?: return
                            if (selected != gift.soundId) {
                                val current = data.giftSounds.getOrNull(index) ?: return
                                data.giftSounds[index] = current.copy(soundId = selected)
                                session.persist()
                            }
                        }
                    }
                }
                currentContainer.addView(spinner)
                actionButton("Prehrať náhľad", "Prehrať náhľad zvuku ${gift.soundId.label} pre darček ${gift.giftName}") {
                    session.sounds.playGift(gift.soundId, data.giftSoundVolume)
                }
            }
        }
    }

    private fun updateGiftEnabled(index: Int, enabled: Boolean) {
        val current = data.giftSounds.getOrNull(index) ?: return
        data.giftSounds[index] = current.copy(enabled = enabled)
        session.persist()
        render()
    }

    private fun scoresSection() {
        val activity = this
        heading("Body komunity")
        card {
            label("Spolu: ${data.scores.values.sum()} bodov")
            label("Komentár +2 · sledovanie +10 · zdieľanie +5 · darček podľa hodnoty · lajky +0")
            actionButton("Resetovať rebríček", "Resetovať body komunity po potvrdení") {
                AlertDialog.Builder(activity).setTitle("Resetovať body?")
                    .setMessage("Uložené udalosti zostanú zachované.")
                    .setNegativeButton(TEXT_CANCEL, null)
                    .setPositiveButton("Resetovať") { _, _ ->
                        data.scores.clear()
                        session.persist()
                        render()
                        announce("Body boli vynulované")
                    }.show()
            }
        }
        val ranking = data.scores.entries.sortedByDescending { it.value }
        if (ranking.isEmpty()) empty("Rebríček sa naplní po prvých LIVE udalostiach.")
        ranking.forEachIndexed { index, entry ->
            card("${index + 1}. miesto · ${entry.key}", "${entry.value} bodov")
        }
    }

    private fun goalsSection() {
        heading("Ciele")
        label("Sleduj pokrok komunity. Po splnení cieľa sa zobrazí oznámenie.")
        actionButton("Vytvoriť cieľ", "Vytvoriť nový cieľ") { editGoal(null) }
        if (data.goals.isEmpty()) empty("Zatiaľ nemáš ciele.")
        data.goals.forEachIndexed { index, goal ->
            val position = index + 1
            val total = data.goals.size
            card {
                label("Cieľ $position z $total: ${goal.name}${if (goal.completed) " · SPLNENÉ" else ""}")
                label("${goal.progress} / ${goal.target} ${goal.type.label.lowercase(Locale.ROOT)}")
                progressBar(goal)
                row {
                    actionButton("Upraviť", "Upraviť cieľ ${goal.name}, položka $position z $total") { editGoal(goal) }
                    actionButton("Zmazať", "Zmazať cieľ ${goal.name}, položka $position z $total") {
                        data.goals.removeAll { it.id == goal.id }
                        session.persist()
                        render()
                        announce("Cieľ vymazaný")
                    }
                }
            }
        }
    }

    private fun settingsPage() {
        heading("Nastavenia")
        backgroundSettingsCard()
        languageSettingsCard()
        resetSettingsCard()
        aboutCard()
    }

    private fun backgroundSettingsCard() {
        card {
            label("Čítanie na pozadí")
            label("LivePulse číta komentáre na pozadí a zobrazuje trvalé oznámenie „LivePulse číta komentáre“ s tlačidlom Zastaviť.")
            val permissionText = if (notificationsAllowed()) {
                "Oznámenia sú povolené."
            } else {
                "Oznámenia nie sú povolené. Povol ich, aby bolo vidieť trvalé oznámenie s tlačidlom Zastaviť."
            }
            label(permissionText)
            actionButton("Povoliť oznámenia", "Povoliť oznámenia pre čítanie na pozadí") {
                withNotificationPermission {
                    if (notificationsAllowed()) {
                        announce("Oznámenia sú povolené")
                    }
                    if (page == 3) render()
                }
            }
        }
    }

    private fun languageSettingsCard() {
        val activity = this
        card {
            label("Jazyk a režim čítania")
            label("Rozhranie je dostupné v slovenčine.")
            val modes = listOf(StudioDataCodec.READ_MODE_NATURAL, StudioDataCodec.READ_MODE_BRIEF, StudioDataCodec.READ_MODE_SLOW)
            val spinner = Spinner(activity)
            spinner.adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, modes)
            spinner.setSelection(modes.indexOf(data.readMode).coerceAtLeast(0))
            spinner.contentDescription = "Režim čítania"
            spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: AdapterView<*>?) = Unit
                override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
                    val mode = modes.getOrNull(position) ?: return
                    data.readMode = mode
                    if (mode == StudioDataCodec.READ_MODE_SLOW) {
                        data.settings = data.settings.copy(speed = 0.8f)
                    }
                    session.updateSettingsAndPersist()
                }
            }
            currentContainer.addView(spinner)
            label("Prah veľkého darčeka: ${data.settings.giftThreshold}")
            seekBar(data.settings.giftThreshold.coerceIn(10, 1000), 1000, "Prah veľkého darčeka") {
                data.settings = data.settings.copy(giftThreshold = it.coerceAtLeast(10))
                session.updateSettingsAndPersist()
            }
            settingToggle("Hlasové čítanie aktívne", data.ttsEnabled) { enabled ->
                data.ttsEnabled = enabled
                if (!enabled) session.stopSpeech()
                session.persist()
            }
            settingToggle("Zvukové efekty aktívne", data.soundsEnabled) {
                data.soundsEnabled = it
                session.persist()
            }
        }
    }

    private fun resetSettingsCard() {
        val activity = this
        card {
            label("Obnoviť aplikáciu")
            label("Zastaví LIVE a hlas. Vymaže udalosti, nastavenia, pravidlá, body, ciele, históriu a všetky uložené údaje v tomto zariadení.")
            actionButton("Resetovať všetky dáta", "Resetovať všetky dáta a zastaviť LIVE") {
                AlertDialog.Builder(activity).setTitle("Resetovať všetky dáta?")
                    .setMessage("Zastaví LIVE aj čítanie na pozadí a vymaže všetky uložené údaje. Táto akcia sa nedá vrátiť späť.")
                    .setNegativeButton(TEXT_CANCEL, null)
                    .setPositiveButton("Resetovať") { _, _ ->
                        session.resetAll()
                        liveUsernameInput.setText("")
                        render()
                        announce("Dáta boli resetované a LIVE bolo zastavené")
                    }.show()
            }
        }
    }

    private fun aboutCard() {
        card {
            label("O aplikácii")
            label("LivePulse Studio · verzia 1.1.6 (8)")
            label(getString(R.string.app_signature))
            label("Natívna slovenská Android aplikácia pre čítanie TikTok LIVE komentárov, veľkých darčekov, pravidlá, body a ciele.")
        }
    }

    private fun notificationsAllowed(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private data class RuleForm(
        val name: EditText,
        val type: Spinner,
        val condition: Spinner,
        val value: EditText,
        val action: Spinner
    )

    private fun editRule(existing: StudioRule?) {
        val activity = this
        val name = EditText(this).apply {
            hint = "Názov pravidla"
            contentDescription = "Názov pravidla"
            setText(existing?.name ?: "")
        }
        val type = Spinner(this).apply {
            adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, EventType.entries.map { it.label })
            setSelection((existing?.type?.ordinal ?: 0).coerceIn(0, EventType.entries.lastIndex))
            contentDescription = "Typ udalosti pravidla"
        }
        val condition = Spinner(this).apply {
            adapter = ArrayAdapter(
                activity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("Každá udalosť", "Kľúčové slovo", "Minimálna hodnota")
            )
            setSelection((existing?.condition?.ordinal ?: 0).coerceIn(0, RuleCondition.entries.lastIndex))
            contentDescription = "Podmienka pravidla"
        }
        val value = EditText(this).apply {
            hint = "Kľúčové slovo alebo prah"
            contentDescription = "Kľúčové slovo alebo prah"
            setText(existing?.value ?: "")
        }
        val action = Spinner(this).apply {
            adapter = ArrayAdapter(
                activity,
                android.R.layout.simple_spinner_dropdown_item,
                listOf("Hlas", "Zvuk", "Body", "Oznámenie")
            )
            setSelection((existing?.action?.ordinal ?: 0).coerceIn(0, RuleAction.entries.lastIndex))
            contentDescription = "Akcia pravidla"
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
            addView(name)
            addView(type)
            addView(condition)
            addView(value)
            addView(action)
        }
        val form = RuleForm(name, type, condition, value, action)
        AlertDialog.Builder(this).setTitle(if (existing == null) "Nové pravidlo" else "Upraviť pravidlo")
            .setView(fields).setNegativeButton(TEXT_CANCEL, null)
            .setPositiveButton("Uložiť", null).create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        submitRule(dialog, existing, form)
                    }
                }
                dialog.show()
            }
    }

    private fun submitRule(
        dialog: AlertDialog,
        existing: StudioRule?,
        form: RuleForm
    ) {
        val rule = readRuleForm(existing, form) ?: return
        val index = data.rules.indexOfFirst { it.id == rule.id }
        if (existing == null) {
            data.rules.add(rule)
        } else if (index >= 0) {
            data.rules[index] = rule
        }
        session.persist()
        dialog.dismiss()
        render()
    }

    private fun readRuleForm(existing: StudioRule?, form: RuleForm): StudioRule? {
        val ruleName = form.name.text.toString().trim()
        if (ruleName.isBlank()) {
            form.name.error = "Zadaj názov"
            form.name.announceForAccessibility("Zadaj názov pravidla")
            return null
        }
        val selectedCondition = RuleCondition.entries.getOrNull(form.condition.selectedItemPosition)
            ?: RuleCondition.ANY
        val conditionValue = form.value.text.toString().trim()
        if (!validateRuleCondition(form.value, selectedCondition, conditionValue)) return null
        val selectedType = EventType.entries.getOrNull(form.type.selectedItemPosition) ?: EventType.COMMENT
        val selectedAction = RuleAction.entries.getOrNull(form.action.selectedItemPosition) ?: RuleAction.TTS
        return StudioRule(
            existing?.id ?: nextId(),
            ruleName.take(StudioDataCodec.MAX_NAME),
            selectedType,
            selectedCondition,
            conditionValue.take(StudioDataCodec.MAX_TEXT),
            selectedAction,
            existing?.enabled ?: true
        )
    }

    private fun validateRuleCondition(
        valueView: EditText,
        condition: RuleCondition,
        conditionValue: String
    ): Boolean {
        if (condition == RuleCondition.ANY) return true
        if (conditionValue.isBlank()) {
            valueView.error = "Zadaj podmienku"
            return false
        }
        if (condition == RuleCondition.MINIMUM && conditionValue.toIntOrNull() == null) {
            valueView.error = "Zadaj číselný prah"
            return false
        }
        return true
    }

    private fun editGoal(existing: StudioGoal?) {
        val activity = this
        val name = EditText(this).apply {
            hint = "Názov cieľa"
            contentDescription = "Názov cieľa"
            setText(existing?.name ?: "")
        }
        val kind = Spinner(this).apply {
            adapter = ArrayAdapter(activity, android.R.layout.simple_spinner_dropdown_item, GoalType.entries.map { it.label })
            setSelection((existing?.type?.ordinal ?: 0).coerceIn(0, GoalType.entries.lastIndex))
            contentDescription = "Typ cieľa"
        }
        val target = EditText(this).apply {
            hint = "Cieľová hodnota"
            contentDescription = "Cieľová hodnota"
            inputType = InputType.TYPE_CLASS_NUMBER
            setText(existing?.target?.toString() ?: "")
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
            addView(name)
            addView(kind)
            addView(target)
        }
        AlertDialog.Builder(this).setTitle(if (existing == null) "Vytvoriť cieľ" else "Upraviť cieľ")
            .setView(fields).setNegativeButton(TEXT_CANCEL, null).setPositiveButton("Uložiť", null)
            .create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        submitGoal(dialog, existing, name, kind, target)
                    }
                }
                dialog.show()
            }
    }

    private fun submitGoal(
        dialog: AlertDialog,
        existing: StudioGoal?,
        name: EditText,
        kind: Spinner,
        target: EditText
    ) {
        val goalName = name.text.toString().trim()
        val targetValue = target.text.toString().toIntOrNull()
        if (goalName.isBlank()) {
            name.error = "Zadaj názov"
            return
        }
        if (targetValue == null || targetValue < 1) {
            target.error = "Zadaj kladnú hodnotu"
            return
        }
        val safeTarget = targetValue.coerceAtMost(1_000_000)
        val progress = (existing?.progress ?: 0).coerceIn(0, safeTarget)
        val goal = StudioGoal(
            existing?.id ?: nextId(),
            goalName.take(StudioDataCodec.MAX_NAME),
            GoalType.entries.getOrNull(kind.selectedItemPosition) ?: GoalType.FOLLOW,
            safeTarget,
            progress,
            progress >= safeTarget
        )
        if (existing == null) {
            data.goals.add(goal)
        } else {
            val index = data.goals.indexOfFirst { it.id == existing.id }
            if (index >= 0) data.goals[index] = goal
        }
        session.persist()
        dialog.dismiss()
        render()
    }

    private fun replaceRule(rule: StudioRule) {
        val index = data.rules.indexOfFirst { it.id == rule.id }
        if (index >= 0) data.rules[index] = rule
        session.persist()
        render()
    }

    private fun settingToggle(text: String, checked: Boolean, changed: (Boolean) -> Unit) {
        val control = CheckBox(this).apply {
            this.text = text
            isChecked = checked
            textSize = 16f
            setTextColor(0xFFE8ECF7.toInt())
            minHeight = dp(56)
            contentDescription = "$text: ${if (checked) "zapnuté" else "vypnuté"}"
            setOnCheckedChangeListener { view, value ->
                view.contentDescription = "$text: ${if (value) "zapnuté" else "vypnuté"}"
                changed(value)
                session.persist()
            }
        }
        currentContainer.addView(control)
    }

    private fun progressBar(goal: StudioGoal) {
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = goal.target.coerceAtLeast(1)
            progress = goal.progress.coerceIn(0, max)
            contentDescription = "Pokrok cieľa ${goal.name}: ${goal.progress} z ${goal.target}"
            setPadding(0, dp(8), 0, dp(8))
        }
        currentContainer.addView(bar, LinearLayout.LayoutParams(-1, dp(32)))
    }

    private fun seekBar(value: Int, max: Int, description: String, changed: (Int) -> Unit) {
        currentContainer.addView(SeekBar(this).apply {
            this.max = max.coerceAtLeast(1)
            progress = value.coerceIn(0, this.max)
            contentDescription = "$description: $progress"
            minimumHeight = dp(56)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onStartTrackingTouch(seekBar: SeekBar?) = Unit
                override fun onStopTrackingTouch(seekBar: SeekBar?) {
                    changed(seekBar?.progress ?: 0)
                    render()
                }
                override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser) seekBar?.contentDescription = "$description: $progress"
                }
            })
        }, LinearLayout.LayoutParams(-1, dp(56)))
    }

    private fun card(
        title: String? = null,
        subtitle: String? = null,
        weight: Float = 0f,
        content: (LinearLayout.() -> Unit)? = null
    ) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setBackgroundColor(0xFF1A2438.toInt())
            if (title != null) addView(labelView(title, 17f, 0xFFFFFFFF.toInt()))
            if (subtitle != null) addView(labelView(subtitle, 14f, 0xFFC0CAE0.toInt()))
        }
        val params = LinearLayout.LayoutParams(if (weight > 0) 0 else -1, ViewGroup.LayoutParams.WRAP_CONTENT, weight)
        params.setMargins(dp(0), dp(5), dp(0), dp(5))
        currentContainer.addView(box, params)
        if (content != null) {
            val previous = currentContainer
            currentContainer = box
            content.invoke(box)
            currentContainer = previous
        }
    }

    private fun row(content: LinearLayout.() -> Unit) {
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        currentContainer.addView(layout, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT))
        val previous = currentContainer
        currentContainer = layout
        content.invoke(layout)
        currentContainer = previous
    }

    private fun label(text: String) {
        currentContainer.addView(labelView(text, 15f, 0xFFD8DFEF.toInt()).apply {
            setPadding(dp(3), dp(4), dp(3), dp(4))
        })
    }

    private fun labelView(text: String, size: Float, color: Int) = TextView(this).apply {
        this.text = text
        textSize = size
        setTextColor(color)
        setPadding(0, dp(3), 0, dp(3))
        contentDescription = text
    }

    private fun heading(text: String) {
        currentContainer.addView(TextView(this).apply {
            this.text = text
            textSize = 21f
            setTextColor(0xFFFFFFFF.toInt())
            setPadding(dp(2), dp(12), dp(2), dp(7))
            contentDescription = text
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                isAccessibilityHeading = true
            }
        })
    }

    private fun empty(text: String) {
        currentContainer.addView(TextView(this).apply {
            this.text = text
            textSize = 15f
            setTextColor(0xFFAFBAD0.toInt())
            setPadding(dp(8), dp(16), dp(8), dp(16))
            contentDescription = text
        })
    }

    private fun button(text: String, description: String = text, click: () -> Unit) =
        Button(this).apply {
            this.text = text
            contentDescription = description
            minHeight = dp(56)
            textSize = 15f
            setOnClickListener { runCatching { click() } }
        }

    private fun actionButton(text: String, description: String = text, click: () -> Unit) {
        val control = button(text, description, click)
        control.setTextColor(0xFF101727.toInt())
        val width = if (currentContainer.orientation == LinearLayout.HORIZONTAL) 0 else -1
        currentContainer.addView(
            control,
            LinearLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT, if (width == 0) 1f else 0f)
        )
    }

    private fun formatTime(time: Long): String =
        SimpleDateFormat("HH:mm:ss", Locale.forLanguageTag("sk-SK")).format(Date(time))

    private fun countType(type: EventType): Int = data.events.count { it.type == type }

    private fun nextId(): Long = System.currentTimeMillis() * 1000 + Random.nextLong(1000)

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun announce(text: String) {
        runCatching {
            statusView.announceForAccessibility(text)
            Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
        }
    }

    /**
     * Activity request code constants.
     */
    companion object {
        private const val REQUEST_NOTIFICATIONS = 3001
    }
}

private fun RuleCondition.labelFor(value: String): String = when (this) {
    RuleCondition.ANY -> "každá udalosť"
    RuleCondition.KEYWORD -> "obsahuje „$value“"
    RuleCondition.MINIMUM -> "hodnota ≥ $value"
}

private val RuleAction.label: String
    get() = when (this) {
        RuleAction.TTS -> "hlas"
        RuleAction.SOUND -> "zvuk"
        RuleAction.POINTS -> "body"
        RuleAction.NOTICE -> "oznámenie"
    }
