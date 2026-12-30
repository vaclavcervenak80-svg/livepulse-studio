package sk.livepulse.studio

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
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
import android.widget.FrameLayout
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
private const val DEVELOPER_EMAIL = "vaclavcervenak80@gmail.com"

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
    private val ui: StitchUi by lazy { StitchUi(this) }
    private lateinit var pageBody: LinearLayout
    private lateinit var currentContainer: LinearLayout
    private lateinit var statusBanner: LinearLayout
    private lateinit var statusDot: View
    private lateinit var statusView: TextView
    private lateinit var liveUsernameInput: EditText
    private lateinit var liveConnectButton: Button
    private lateinit var liveDisconnectButton: Button
    private var lastAnnouncedLiveStatus = ""
    private var listenerRegistered = false
    private var page = 0
    private var actionSection: ActionSection? = null
    private var developerContactOpen = false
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
        applyWindowColors()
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

    /** Handles system back navigation from the developer contact screen. */
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onBackPressed() {
        if (developerContactOpen) {
            closeDeveloperContact()
        } else {
            super.onBackPressed()
        }
    }

    @Suppress("DEPRECATION")
    private fun applyWindowColors() {
        window.statusBarColor = StitchColors.BG_PRIMARY
        window.navigationBarColor = StitchColors.BG_PRIMARY
        window.decorView.systemUiVisibility = window.decorView.systemUiVisibility and
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
    }

    private fun buildShell() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = ui.rootBackground()
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(10))
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val logoBadge = FrameLayout(this).apply {
            background = ui.logoBadgeBackground()
        }
        logoBadge.addView(ImageView(this).apply {
            setImageResource(R.drawable.logo_vasek)
            contentDescription = "Logo LivePulse Studio"
            scaleType = ImageView.ScaleType.FIT_CENTER
            adjustViewBounds = true
        }, FrameLayout.LayoutParams(dp(48), dp(48), Gravity.CENTER))
        header.addView(logoBadge, LinearLayout.LayoutParams(dp(64), dp(64)).apply { marginEnd = dp(14) })
        val titles = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titles.addView(TextView(this).apply {
            text = "LIVEPULSE STUDIO"
            textSize = 12f
            setTextColor(StitchColors.AZURE)
            typeface = Typeface.DEFAULT_BOLD
            letterSpacing = 0.16f
            contentDescription = "LivePulse Studio"
        })
        titles.addView(TextView(this).apply {
            text = "LIVE riadenie"
            textSize = 24f
            setTextColor(StitchColors.TEXT_PRIMARY)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, dp(2), 0, dp(2))
            contentDescription = "LIVE riadenie"
        })
        titles.addView(TextView(this).apply {
            text = getString(R.string.app_signature)
            textSize = 13f
            setTextColor(StitchColors.PURPLE_SOFT)
            contentDescription = getString(R.string.app_signature)
        })
        header.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        top.addView(header)

        statusBanner = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(16), dp(12), dp(16), dp(12))
        }
        statusDot = View(this).apply {
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        statusBanner.addView(statusDot, LinearLayout.LayoutParams(dp(10), dp(10)).apply {
            marginEnd = dp(12)
        })
        statusView = TextView(this).apply {
            textSize = 15f
            setTextColor(StitchColors.TEXT_PRIMARY)
            gravity = Gravity.CENTER_VERTICAL
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        statusBanner.addView(statusView, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        top.addView(statusBanner, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(14)
        })
        updateStatusBannerStyle()

        val connectCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = ui.cardBackground()
            setPadding(dp(16), dp(16), dp(16), dp(16))
        }
        liveUsernameInput = EditText(this).apply {
            hint = "TikTok meno (napr. @tvoje_meno)"
            contentDescription = "TikTok meno"
            setText(data.liveUsername)
            isSingleLine = true
            setTextColor(StitchColors.WHITE)
            setHintTextColor(StitchColors.TEXT_MUTED)
            textSize = 18f
            minHeight = dp(60)
            background = getDrawable(R.drawable.edit_text_stitch_background)
            backgroundTintList = null
            setPadding(dp(14), dp(10), dp(14), dp(10))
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
            setTextColor(StitchColors.WHITE)
            background = ui.buttonBackground(ButtonVisualStyle.PRIMARY)
            backgroundTintList = null
            stateListAnimator = null
            isAllCaps = false
            letterSpacing = 0.04f
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(10), dp(16), dp(10))
            contentDescription = TEXT_CONNECT
            setOnClickListener { startLiveConnection() }
        }
        connectCard.addView(liveConnectButton, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(12)
        })
        liveDisconnectButton = Button(this).apply {
            text = "Odpojiť"
            minHeight = dp(60)
            textSize = 16f
            setTextColor(StitchColors.DANGER_TEXT)
            background = ui.buttonBackground(ButtonVisualStyle.DANGER)
            backgroundTintList = null
            stateListAnimator = null
            isAllCaps = false
            typeface = ui.mediumTypeface
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(10), dp(16), dp(10))
            contentDescription = "Odpojiť od LIVE a zastaviť čítanie na pozadí"
            setOnClickListener { stopLiveConnection() }
        }
        connectCard.addView(liveDisconnectButton, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(10)
        })
        updateConnectionButtons()
        top.addView(connectCard, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(14)
        })
        root.addView(top)

        val scroll = ScrollView(this).apply { isFillViewport = true }
        pageBody = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(8), dp(16), dp(28))
        }
        currentContainer = pageBody
        scroll.addView(pageBody)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        root.addView(View(this).apply {
            setBackgroundColor(StitchColors.DIVIDER)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(-1, dp(1)))

        val bottom = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(dp(10), dp(8), dp(10), dp(10))
            setBackgroundColor(StitchColors.BOTTOM_BAR)
            contentDescription = "Spodná navigácia"
        }
        pages.forEachIndexed { index, label ->
            val navButton = Button(this).apply {
                text = label
                minHeight = dp(60)
                textSize = 13f
                minWidth = 0
                minimumWidth = 0
                isAllCaps = false
                letterSpacing = 0.01f
                typeface = ui.mediumTypeface
                gravity = Gravity.CENTER
                stateListAnimator = null
                backgroundTintList = null
                setPadding(dp(4), dp(6), dp(4), dp(6))
                setOnClickListener { openPage(index) }
            }
            navButtons.add(navButton)
            bottom.addView(navButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                marginStart = if (index == 0) 0 else dp(4)
            })
        }
        root.addView(bottom)
        setContentView(root)
        updateNavButtons()
    }

    private fun render() {
        statusView.text = liveStatusText()
        updateStatusBannerStyle()
        updateNavButtons()
        pageBody.removeAllViews()
        currentContainer = pageBody
        if (developerContactOpen) {
            developerContactPage()
            return
        }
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
        developerContactOpen = false
        render()
        announce("Strana ${safeIndex + 1} z ${pages.size}: ${pages[safeIndex]}")
    }

    private fun openSection(section: ActionSection) {
        page = 2
        actionSection = section
        developerContactOpen = false
        render()
        announce("Sekcia ${section.title}, strana 1 z 1")
    }

    private fun updateNavButtons() {
        navButtons.forEachIndexed { index, button ->
            val label = pages.getOrElse(index) { "" }
            val selected = index == page
            button.setTextColor(if (selected) StitchColors.AZURE else StitchColors.TEXT_MUTED)
            button.background = ui.navBackground(selected)
            button.setPadding(dp(4), dp(6), dp(4), dp(6))
            button.contentDescription = if (selected) {
                "$label, karta ${index + 1} z ${pages.size}, vybratá"
            } else {
                "$label, karta ${index + 1} z ${pages.size}"
            }
        }
    }

    private fun updateStatusBannerStyle() {
        if (!::statusBanner.isInitialized || !::statusDot.isInitialized) return
        statusBanner.background = ui.statusBannerBackground(data.liveState)
        statusBanner.setPadding(dp(16), dp(12), dp(16), dp(12))
        statusDot.background = ui.statusDot(data.liveState)
    }

    private fun refreshStatusOnly(announceChange: Boolean = true) {
        if (!::statusView.isInitialized) return
        val status = liveStatusText()
        statusView.text = status
        statusView.contentDescription = status
        updateStatusBannerStyle()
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
            cardTitle("TikTok LIVE")
            label(liveStatusText())
            row {
                val active = isLiveActive()
                actionButton(if (active) "Odpojiť" else TEXT_CONNECT_UPPER,
                    if (active) "Odpojiť od LIVE" else TEXT_CONNECT,
                    if (active) ButtonVisualStyle.DANGER else ButtonVisualStyle.ACCENT) {
                    if (active) stopLiveConnection() else startLiveConnection()
                }
            }
        }
    }

    private fun quickActionsCard() {
        card {
            cardTitle("Rýchle akcie")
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
            cardTitle("Čítanie na pozadí")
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
                    card(name, "$value", weight = 1f, statStyle = true)
                }
            }
        }
    }

    private fun communityScoresCard() {
        card {
            cardTitle("Body komunity")
            label("${data.scores.values.sum()} bodov · ${data.scores.size} členov rebríčka")
        }
    }

    private fun activeGoalCard() {
        val activeGoal = data.goals.firstOrNull { !it.completed }
        card {
            cardTitle("Aktívny cieľ")
            label(activeGoal?.let { "${it.name}: ${it.progress}/${it.target} ${it.type.label.lowercase(Locale.ROOT)}" }
                ?: "Zatiaľ nemáš aktívny cieľ")
            if (activeGoal != null) progressBar(activeGoal)
            actionButton("Otvoriť ciele", "Otvoriť stránku cieľov", ButtonVisualStyle.ACCENT) {
                openSection(ActionSection.GOALS)
            }
        }
    }

    private fun latestEventCard() {
        val latest = data.events.firstOrNull() ?: return
        card {
            cardTitle("Posledná udalosť")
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
        val filters = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        (listOf<EventType?>(null) + EventType.entries).forEach { type ->
            val selected = eventFilter == type
            val chip = button(type?.label ?: "Všetky", "Filtrovať: ${type?.label ?: "všetky udalosti"}") {
                eventFilter = type
                render()
                announce("Filter: ${type?.label ?: "všetky udalosti"}")
            }
            chip.apply {
                minHeight = dp(48)
                textSize = 14f
                background = ui.chipBackground(selected)
                backgroundTintList = null
                setTextColor(if (selected) StitchColors.WHITE else StitchColors.TEXT_BODY)
                typeface = if (selected) Typeface.DEFAULT_BOLD else ui.mediumTypeface
                setPadding(dp(18), dp(8), dp(18), dp(8))
                isSelected = selected
            }
            filters.addView(chip, LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                marginStart = dp(3)
                marginEnd = dp(3)
            })
        }
        scrollFilters.addView(filters)
        pageBody.addView(scrollFilters, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(6)
            bottomMargin = dp(10)
        })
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
                cardTitle("${event.type.label} · $identity")
                if (event.text.isNotBlank()) label(event.text)
                if (event.type == EventType.GIFT) {
                    val giftName = event.giftName.ifBlank { "Darček" }
                    label("$giftName · počet ${event.comboCount.coerceAtLeast(1)} · hodnota ${event.amount}")
                }
                metaLabel("${formatTime(event.time)} · ${if (event.read) "prečítané" else "neprečítané"}")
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
                            actionButton("Otvoriť", "Otvoriť ${item.title}", ButtonVisualStyle.ACCENT) {
                                openSection(item)
                            }
                        }
                    }
                    if (pair.size == 1) {
                        val spacer = View(this@MainActivity).apply {
                            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                        }
                        addView(spacer, LinearLayout.LayoutParams(0, 1, 1f).apply {
                            marginStart = dp(5)
                            marginEnd = dp(5)
                        })
                    }
                }
            }
            return
        }
        actionButton("Späť na Akcie", "Späť na zoznam akcií", ButtonVisualStyle.SECONDARY) {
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
                cardTitle("${index + 1}. ${rule.name}")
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
            cardTitle("Filtre čítania")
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
            cardTitle("Nastavenie hlasu")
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
            cardTitle("Fronta hlasu")
            label(session.speech.queueDescription())
            metaLabel("Fronta je ohraničená na ${NativeSpeech.MAX_QUEUE_ITEMS} položiek. Staré komentáre sa zahadzujú a darčeky majú prednosť.")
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
            cardTitle("Tóny udalostí generované v zariadení")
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
            metaLabel("Limit súčasného prehrávania: 1; fronta je ohraničená na ${GiftSoundPlayer.MAX_QUEUE_ITEMS} položiek.")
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
                    adapter = stringAdapter(GiftSoundId.entries.map { it.label })
                    styleSpinner(this)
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
                currentContainer.addView(spinner, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(4)
                    bottomMargin = dp(8)
                })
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
            cardTitle("Spolu: ${data.scores.values.sum()} bodov")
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
                cardTitle("Cieľ $position z $total: ${goal.name}${if (goal.completed) " · SPLNENÉ" else ""}")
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
            cardTitle("Čítanie na pozadí")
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
            cardTitle("Jazyk a režim čítania")
            label("Rozhranie je dostupné v slovenčine.")
            val modes = listOf(StudioDataCodec.READ_MODE_NATURAL, StudioDataCodec.READ_MODE_BRIEF, StudioDataCodec.READ_MODE_SLOW)
            val spinner = Spinner(activity)
            spinner.adapter = stringAdapter(modes)
            styleSpinner(spinner)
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
            cardTitle("Obnoviť aplikáciu")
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
            cardTitle("O aplikácii")
            label("LivePulse Studio · verzia 1.1.8 (10)")
            label(getString(R.string.app_signature))
            metaLabel("Natívna slovenská Android aplikácia pre čítanie TikTok LIVE komentárov, veľkých darčekov, pravidlá, body a ciele.")
            actionButton("Kontakt na vývojára", "Otvoriť kontaktné informácie na vývojára") {
                openDeveloperContact()
            }
        }
    }

    private fun openDeveloperContact() {
        page = 3
        developerContactOpen = true
        render()
        announce("Kontakt na vývojára")
    }

    private fun closeDeveloperContact() {
        developerContactOpen = false
        render()
        announce("Nastavenia")
    }

    private fun developerContactPage() {
        actionButton("Späť na Nastavenia", "Späť na nastavenia", ButtonVisualStyle.SECONDARY) {
            closeDeveloperContact()
        }
        heading("Kontakt na vývojára")
        label("Kontaktné informácie vývojára aplikácie LivePulse Studio.")
        card {
            cardTitle("Vývojár aplikácie")
            label("E-mail: $DEVELOPER_EMAIL")
            actionButton(
                "Napísať e-mail",
                "Otvoriť e-mailovú aplikáciu pre adresu $DEVELOPER_EMAIL",
                ButtonVisualStyle.ACCENT
            ) {
                sendEmailToDeveloper()
            }
        }
    }

    private fun sendEmailToDeveloper() {
        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$DEVELOPER_EMAIL"))
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            announce("E-mailová aplikácia nie je dostupná")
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
        val name = EditText(this).apply {
            hint = "Názov pravidla"
            contentDescription = "Názov pravidla"
            setText(existing?.name ?: "")
            styleDialogEditText(this)
        }
        val type = Spinner(this).apply {
            adapter = stringAdapter(EventType.entries.map { it.label })
            styleSpinner(this)
            setSelection((existing?.type?.ordinal ?: 0).coerceIn(0, EventType.entries.lastIndex))
            contentDescription = "Typ udalosti pravidla"
        }
        val condition = Spinner(this).apply {
            adapter = stringAdapter(
                listOf("Každá udalosť", "Kľúčové slovo", "Minimálna hodnota")
            )
            styleSpinner(this)
            setSelection((existing?.condition?.ordinal ?: 0).coerceIn(0, RuleCondition.entries.lastIndex))
            contentDescription = "Podmienka pravidla"
        }
        val value = EditText(this).apply {
            hint = "Kľúčové slovo alebo prah"
            contentDescription = "Kľúčové slovo alebo prah"
            setText(existing?.value ?: "")
            styleDialogEditText(this)
        }
        val action = Spinner(this).apply {
            adapter = stringAdapter(
                listOf("Hlas", "Zvuk", "Body", "Oznámenie")
            )
            styleSpinner(this)
            setSelection((existing?.action?.ordinal ?: 0).coerceIn(0, RuleAction.entries.lastIndex))
            contentDescription = "Akcia pravidla"
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(8), dp(24), dp(12))
            listOf(name, type, condition, value, action).forEach { field ->
                addView(field, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(10)
                })
            }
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
        val name = EditText(this).apply {
            hint = "Názov cieľa"
            contentDescription = "Názov cieľa"
            setText(existing?.name ?: "")
            styleDialogEditText(this)
        }
        val kind = Spinner(this).apply {
            adapter = stringAdapter(GoalType.entries.map { it.label })
            styleSpinner(this)
            setSelection((existing?.type?.ordinal ?: 0).coerceIn(0, GoalType.entries.lastIndex))
            contentDescription = "Typ cieľa"
        }
        val target = EditText(this).apply {
            hint = "Cieľová hodnota"
            contentDescription = "Cieľová hodnota"
            inputType = InputType.TYPE_CLASS_NUMBER
            setText(existing?.target?.toString() ?: "")
            styleDialogEditText(this)
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(8), dp(24), dp(12))
            listOf(name, kind, target).forEach { field ->
                addView(field, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(10)
                })
            }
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

    private fun stringAdapter(items: List<String>) =
        ArrayAdapter(this, R.layout.spinner_item, items).apply {
            setDropDownViewResource(R.layout.spinner_dropdown_item)
        }

    private fun styleSpinner(spinner: Spinner) {
        spinner.background = getDrawable(R.drawable.spinner_stitch_background)
        spinner.backgroundTintList = null
        spinner.setPadding(dp(14), dp(8), dp(40), dp(8))
        spinner.minimumHeight = dp(56)
        spinner.setPopupBackgroundDrawable(getDrawable(R.drawable.spinner_popup_background))
    }

    private fun styleDialogEditText(edit: EditText) {
        edit.setTextColor(StitchColors.TEXT_PRIMARY)
        edit.setHintTextColor(StitchColors.TEXT_MUTED)
        edit.textSize = 16f
        edit.minHeight = dp(56)
        edit.background = getDrawable(R.drawable.edit_text_stitch_background)
        edit.backgroundTintList = null
        edit.setPadding(dp(14), dp(10), dp(14), dp(10))
    }

    private fun settingToggle(text: String, checked: Boolean, changed: (Boolean) -> Unit) {
        val control = CheckBox(this).apply {
            this.text = text
            isChecked = checked
            textSize = 16f
            setTextColor(StitchColors.TEXT_BODY)
            buttonTintList = ui.checkBoxTint()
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
            progressDrawable = ui.progressDrawable()
            setPadding(0, 0, 0, 0)
        }
        currentContainer.addView(bar, LinearLayout.LayoutParams(-1, dp(12)).apply {
            topMargin = dp(8)
            bottomMargin = dp(8)
        })
    }

    private fun seekBar(value: Int, max: Int, description: String, changed: (Int) -> Unit) {
        currentContainer.addView(SeekBar(this).apply {
            this.max = max.coerceAtLeast(1)
            progress = value.coerceIn(0, this.max)
            contentDescription = "$description: $progress"
            progressTintList = ui.tint(StitchColors.PURPLE)
            progressBackgroundTintList = ui.tint(StitchColors.TRACK_BG)
            thumbTintList = ui.tint(StitchColors.AZURE)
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
        statStyle: Boolean = false,
        content: (LinearLayout.() -> Unit)? = null
    ) {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = ui.cardBackground()
            setPadding(dp(16), dp(14), dp(16), dp(14))
            if (title != null) {
                addView(labelView(title, if (statStyle) 14f else 17f,
                    if (statStyle) StitchColors.TEXT_SUBTITLE else StitchColors.TEXT_PRIMARY, bold = !statStyle))
            }
            if (subtitle != null) {
                addView(labelView(subtitle, if (statStyle) 26f else 14f,
                    if (statStyle) StitchColors.AZURE_SOFT else StitchColors.TEXT_SUBTITLE, bold = statStyle).apply {
                    if (statStyle) setPadding(0, dp(4), 0, dp(2))
                })
            }
        }
        val params = LinearLayout.LayoutParams(
            if (weight > 0) 0 else ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            weight
        )
        if (weight > 0) {
            params.setMargins(dp(5), dp(6), dp(5), dp(6))
        } else {
            params.setMargins(0, dp(7), 0, dp(7))
        }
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
        currentContainer.addView(layout, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = -dp(5)
            marginEnd = -dp(5)
            topMargin = dp(2)
            bottomMargin = dp(2)
        })
        val previous = currentContainer
        currentContainer = layout
        content.invoke(layout)
        currentContainer = previous
    }

    private fun label(text: String) {
        currentContainer.addView(labelView(text, 15f, StitchColors.TEXT_BODY).apply {
            setPadding(dp(2), dp(4), dp(2), dp(4))
        })
    }

    private fun cardTitle(text: String) {
        currentContainer.addView(labelView(text, 17f, StitchColors.TEXT_PRIMARY, bold = true).apply {
            setPadding(0, dp(2), 0, dp(6))
        })
    }

    private fun metaLabel(text: String) {
        currentContainer.addView(labelView(text, 13f, StitchColors.TEXT_MUTED).apply {
            setPadding(dp(2), dp(4), dp(2), dp(4))
        })
    }

    private fun labelView(text: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply {
        this.text = text
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setLineSpacing(dp(2).toFloat(), 1.0f)
        setPadding(0, dp(3), 0, dp(3))
        contentDescription = text
    }

    private fun heading(text: String) {
        currentContainer.addView(TextView(this).apply {
            this.text = text
            textSize = 22f
            setTextColor(StitchColors.TEXT_PRIMARY)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(2), dp(14), dp(2), dp(8))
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
            setTextColor(StitchColors.TEXT_SUBTITLE)
            setLineSpacing(dp(2).toFloat(), 1.0f)
            background = ui.emptyBackground()
            setPadding(dp(18), dp(18), dp(18), dp(18))
            contentDescription = text
        }, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(8)
            bottomMargin = dp(8)
        })
    }

    private fun button(text: String, description: String = text, click: () -> Unit) =
        Button(this).apply {
            this.text = text
            contentDescription = description
            minHeight = dp(52)
            minWidth = 0
            minimumWidth = 0
            textSize = 14f
            isAllCaps = false
            typeface = ui.mediumTypeface
            gravity = Gravity.CENTER
            stateListAnimator = null
            background = ui.buttonBackground(ButtonVisualStyle.SECONDARY)
            backgroundTintList = null
            setTextColor(StitchColors.TEXT_PRIMARY)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            setOnClickListener { runCatching { click() } }
        }

    private fun actionButton(
        text: String,
        description: String = text,
        style: ButtonVisualStyle = defaultButtonStyle(text),
        click: () -> Unit
    ) {
        val control = button(text, description, click)
        control.background = ui.buttonBackground(style)
        val inRow = currentContainer.orientation == LinearLayout.HORIZONTAL
        control.setPadding(if (inRow) dp(10) else dp(14), dp(8), if (inRow) dp(10) else dp(14), dp(8))
        control.setTextColor(
            when (style) {
                ButtonVisualStyle.PRIMARY -> StitchColors.WHITE
                ButtonVisualStyle.SECONDARY -> StitchColors.TEXT_PRIMARY
                ButtonVisualStyle.ACCENT -> StitchColors.PURPLE_LIGHT
                ButtonVisualStyle.DANGER -> StitchColors.DANGER_TEXT
            }
        )
        if (style == ButtonVisualStyle.PRIMARY) {
            control.typeface = Typeface.DEFAULT_BOLD
        }
        if (inRow) {
            control.textSize = 13.5f
        }
        val width = if (inRow) 0 else ViewGroup.LayoutParams.MATCH_PARENT
        currentContainer.addView(
            control,
            LinearLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT, if (inRow) 1f else 0f).apply {
                if (inRow) {
                    marginStart = dp(4)
                    marginEnd = dp(4)
                    topMargin = dp(8)
                    bottomMargin = dp(4)
                } else {
                    topMargin = dp(8)
                    bottomMargin = dp(4)
                }
            }
        )
    }

    private fun defaultButtonStyle(text: String): ButtonVisualStyle = when {
        text.startsWith("Vymazať") || text.startsWith("Zmazať") || text.startsWith("Resetovať") ->
            ButtonVisualStyle.DANGER
        text == "Pridať pravidlo" || text == "Vytvoriť cieľ" ->
            ButtonVisualStyle.PRIMARY
        else -> ButtonVisualStyle.SECONDARY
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
