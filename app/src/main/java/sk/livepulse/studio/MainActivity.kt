package sk.livepulse.studio

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.*
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.random.Random

class MainActivity : Activity() {
    private val pages = listOf("Domov", "Chat", "Akcie", "Nastavenia")
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var store: PreferenceStore
    private lateinit var credentials: SecureCredentialStore
    private lateinit var liveConnection: LiveConnection
    private lateinit var data: StudioData
    private lateinit var speech: NativeSpeech
    private lateinit var sounds: PulseSounds
    private lateinit var giftSounds: GiftSoundPlayer
    private val giftDeduplicator = GiftMessageDeduplicator()
    private lateinit var eventSource: EventSource
    private lateinit var pageBody: LinearLayout
    private lateinit var currentContainer: LinearLayout
    private lateinit var statusView: TextView
    private lateinit var liveUsernameInput: EditText
    private var page = 0
    private var eventFilter: EventType? = null
    private var soundVolume = 70
    private var lastQueuedTts: String? = null
    private val users = listOf("Miro", "Eva", "Nina", "Tomáš", "Lukáš", "Zuzana")
    private val sampleComments = listOf(
        "Ahoj, super prenos!", "Ako sa dnes máš?", "Toto je výborný tip",
        "Kedy bude ďalší stream?", "Ďakujem za odpoveď!"
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = PreferenceStore(this)
        credentials = SecureCredentialStore(this)
        data = store.load()
        soundVolume = data.soundVolume
        data.simulatorRunning = false
        liveConnection = LiveConnection(this, ::addEvent) { state, message ->
            runOnUiThread {
                data.liveState = state
                data.liveStatusMessage = message ?: ""
                persist()
                statusView.text = liveStatusText()
                render()
            }
        }
        eventSource = InternalSimulator(handler, { data.simulatorIntervalSeconds * 1000L }) {
            sampleEvent(EventType.entries.random())
        }
        speech = NativeSpeech(this, { spoken ->
            runOnUiThread {
                data.history.add(0, spoken)
                if (data.history.size > 100) data.history.removeAt(data.history.lastIndex)
                persist()
                if (page == 3) render()
            }
        }, { message -> handler.post { announce(message) } })
        speech.configure(data.settings)
        sounds = PulseSounds()
        giftSounds = GiftSoundPlayer(sounds)
        giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
        buildShell()
        render()
        if (data.liveEnabled && data.liveUsername.isNotBlank() && data.liveConfig.connectorUrl.isNotBlank()) {
            liveConnection.connect(data.liveUsername, data.liveConfig.connectorUrl, credentials.loadApiKey())
        }
    }

    private fun buildShell() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(0xFF071314.toInt())
        }
        val top = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(16), dp(20), dp(10))
        }
        top.addView(TextView(this).apply {
            text = "LIVEPULSE STUDIO"
            textSize = 12f
            setTextColor(0xFF7FB9B1.toInt())
            letterSpacing = 0.15f
        })
        top.addView(TextView(this).apply {
            text = "LIVE riadenie"
            textSize = 23f
            setTextColor(0xFFFFFFFF.toInt())
            setPadding(0, dp(3), 0, dp(10))
            contentDescription = "LivePulse Studio. LIVE riadenie."
        })
        statusView = TextView(this).apply {
            textSize = 14f
            setTextColor(0xFFE8F1EF.toInt())
            setPadding(dp(12), dp(10), dp(12), dp(10))
            setBackgroundColor(0xFF143337.toInt())
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        top.addView(statusView)

        val connectCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(12), dp(14), dp(12))
            setBackgroundColor(0xFF123033.toInt())
        }
        liveUsernameInput = EditText(this).apply {
            hint = "@tvoj_username"
            setText(data.liveUsername)
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF91AAA6.toInt())
            textSize = 17f
            minHeight = dp(52)
            contentDescription = "TikTok používateľské meno"
        }
        connectCard.addView(liveUsernameInput)
        val connectRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val connectButton = Button(this).apply {
            text = "PRIPOJIŤ"
            minHeight = dp(52)
            setTextColor(0xFFFFFFFF.toInt())
            setBackgroundColor(0xFFFF5C69.toInt())
            contentDescription = "Pripojiť skutočný TikTok LIVE"
            setOnClickListener {
                val username = liveUsernameInput.text.toString()
                data.liveUsername = username.trim()
                data.liveConfig = data.liveConfig.copy(username = data.liveUsername)
                data.liveEnabled = data.liveConfig.connectorUrl.isNotBlank()
                persist()
                liveConnection.connect(username, data.liveConfig.connectorUrl, credentials.loadApiKey())
                announce(if (data.liveConfig.connectorUrl.isBlank())
                    "Najprv nastav konektorový endpoint." else "Pripájanie k TikTok LIVE.")
            }
        }
        connectRow.addView(connectButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val disconnectButton = Button(this).apply {
            text = "Odpojiť"
            minHeight = dp(52)
            setTextColor(0xFFBFD1CE.toInt())
            setOnClickListener {
                data.liveEnabled = false
                persist()
                liveConnection.stop()
                announce("Pripojenie zastavené")
            }
        }
        connectRow.addView(disconnectButton, LinearLayout.LayoutParams(dp(110), ViewGroup.LayoutParams.WRAP_CONTENT))
        connectCard.addView(connectRow)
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
            contentDescription = "Spodná mobilná navigácia"
        }
        pages.forEachIndexed { index, label ->
            bottom.addView(Button(this).apply {
                text = label
                minHeight = dp(56)
                textSize = 12f
                setTextColor(if (index == page) 0xFFFF767F.toInt() else 0xFF9FB1AE.toInt())
                contentDescription = "Otvoriť $label"
                setOnClickListener { page = index; render(); announce("Obrazovka: $label") }
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        root.addView(bottom)
        setContentView(root)
    }

    private fun render() {
        statusView.text = liveStatusText()
        pageBody.removeAllViews()
        currentContainer = pageBody
        when (page) {
            0 -> dashboard()
            1 -> eventsPage()
            2 -> actionsPage()
            3 -> settingsPage()
        }
    }

    private fun liveStatusText(): String {
        val live = when (data.liveState) {
            LiveConnectionState.CONNECTED -> "LIVE · PRIPOJENÉ"
            LiveConnectionState.CONNECTING -> "PRIPÁJANIE"
            LiveConnectionState.RECONNECTING -> "OBNOVUJEM PRIPOJENIE"
            LiveConnectionState.ERROR -> "CHYBA · ${data.liveStatusMessage}"
            LiveConnectionState.OFFLINE -> "ODPOJENÉ"
        }
        val simulator = if (data.simulatorRunning) " · TESTOVACÍ SIMULÁTOR BEŽÍ" else ""
        return "$live$simulator"
    }

    private fun actionsPage() {
        heading("Akcie a udalosti")
        val features = listOf(
            "Pravidlá" to "Automatizácie",
            "Zvuky" to "Tóny udalostí",
            "TTS" to "Slovenský hlas",
            "Darčeky/ciele" to "Ciele komunity",
            "Overlay" to "Pre stream",
            "Body" to "Rebríček"
        )
        features.chunked(2).forEach { pair ->
            row {
                pair.forEach { (title, subtitle) ->
                    card(title, subtitle, weight = 1f) {
                        actionButton("Otvoriť") {
                            page = when (title) {
                                "Pravidlá" -> 2
                                "Zvuky" -> 2
                                "TTS" -> 2
                                "Darčeky/ciele" -> 2
                                "Overlay" -> 2
                                else -> 2
                            }
                            render()
                        }
                    }
                }
            }
        }
        rulesPage()
        soundsPage()
        ttsPage()
        goalsPage()
        scoresPage()
        simulatorPage()
    }

    private fun dashboard() {
        heading("Prehľad")
        val count = data.events.size
        card {
            label("TikTok LIVE")
            label(if (data.liveState == LiveConnectionState.CONNECTED)
                "LIVE pripojené · ${data.liveUsername.ifBlank { "@" }}"
                else "Skutočné komentáre vyžadujú nastavený bezpečný konektor.")
            row {
                actionButton(if (data.liveState == LiveConnectionState.CONNECTED) "Odpojené" else "Pripojiť") {
                    if (data.liveState == LiveConnectionState.CONNECTED) {
                        data.liveEnabled = false
                        persist()
                        liveConnection.stop()
                    } else {
                        data.liveEnabled = true
                        persist()
                        liveConnection.connect(data.liveUsername, data.liveConfig.connectorUrl, credentials.loadApiKey())
                    }
                }
            }
        }
        card {
            label("Testovací režim")
            label(if (data.simulatorRunning) "Beží · každých ${data.simulatorIntervalSeconds} sekundy" else "Zastavený · testovacie dáta")
            row {
                actionButton(if (data.simulatorRunning) "Pozastaviť" else "Spustiť simulátor") {
                    setSimulator(!data.simulatorRunning)
                }
                actionButton("Zastaviť hlas") { stopSpeech(); announce("Fronta hlasu zastavená") }
            }
            row {
                actionButton(if (speech.isPaused()) "Pokračovať v hlase" else "Pozastaviť hlas") {
                    if (speech.isPaused()) speech.resume() else speech.pause()
                    announce(if (speech.isPaused()) "Hlas pozastavený" else "Hlas pokračuje")
                    render()
                }
            }
        }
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
        card {
            label("Body komunity")
            label("${data.scores.values.sum()} bodov · ${data.scores.size} členov rebríčka")
        }
        val activeGoal = data.goals.firstOrNull { !it.completed }
        card {
            label("Aktívny cieľ")
            label(activeGoal?.let { "${it.name}: ${it.progress}/${it.target} ${it.type.label.lowercase()}" }
                ?: "Zatiaľ nemáš aktívny cieľ")
            if (activeGoal != null) progressBar(activeGoal)
            actionButton("Otvoriť ciele") { page = 6; render() }
        }
        heading("Rýchle testovanie")
        row {
            actionButton("Test komentára") { addEvent(PulseEvent(nextId(), EventType.COMMENT, "Testovací divák", "Ahoj, toto je test hlasu")) }
            actionButton("Test darčeka") { addEvent(PulseEvent(nextId(), EventType.GIFT, "Testovací divák", amount = data.settings.giftThreshold)) }
        }
    }

    private fun eventsPage() {
        heading("Udalosti")
        label("${data.events.size} uložených udalostí · najnovšie navrchu")
        val filters = horizontal()
        (listOf<EventType?>(null) + EventType.entries).forEach { type ->
            filters.addView(button(type?.label ?: "Všetky", "Filtrovať: ${type?.label ?: "všetky udalosti"}") {
                eventFilter = type
                render()
            })
        }
        pageBody.addView(filters)
        val visible = data.events.filter { eventFilter == null || it.type == eventFilter }
        if (visible.isEmpty()) empty("Zatiaľ tu nie sú žiadne udalosti. Skús simulátor.")
        visible.forEach { event ->
            card {
                val identity = if (event.displayName.isNotBlank())
                    "${event.displayName} · ${event.user}" else event.user
                label("${event.type.label} · $identity · ${event.source}")
                if (event.text.isNotBlank()) label(event.text)
                if (event.type == EventType.GIFT) {
                    val giftName = event.giftName.ifBlank { "Darček" }
                    label("$giftName · počet ${event.comboCount.coerceAtLeast(1)} · hodnota ${event.amount}")
                }
                label("${formatTime(event.time)} · ${if (event.read) "prečítané" else "neprečítané"}")
                row {
                    actionButton("Detail") {
                        val giftDetail = if (event.type == EventType.GIFT)
                            "\nDarček: ${event.giftName.ifBlank { "Neznámy" }}\nPočet: ${event.comboCount}\nHodnota: ${event.amount}"
                        else ""
                        AlertDialog.Builder(this@MainActivity)
                            .setTitle("Detail udalosti")
                            .setMessage("${event.type.label}\nPoužívateľ: ${event.user}\n${event.text}\nČas: ${formatTime(event.time)}$giftDetail")
                            .setPositiveButton("Zavrieť", null).show()
                    }
                    actionButton("Prečítať") { speakEvent(event) }
                    actionButton("Vymazať") {
                        data.events.removeAll { it.id == event.id }
                        persist(); render(); announce("Udalosť vymazaná")
                    }
                }
            }
        }
        if (data.events.isNotEmpty()) actionButton("Vymazať všetky udalosti") {
            AlertDialog.Builder(this).setTitle("Vymazať udalosti?")
                .setMessage("Táto akcia sa nedá vrátiť späť.")
                .setNegativeButton("Zrušiť", null).setPositiveButton("Vymazať") { _, _ ->
                    data.events.clear(); persist(); render(); announce("Udalosti vymazané")
                }.show()
        }
    }

    private fun rulesPage() {
        heading("Pravidlá")
        label("Automatizuj testovacie udalosti. Pravidlá zostanú uložené v tomto zariadení.")
        actionButton("Pridať pravidlo") { editRule(null) }
        if (data.rules.isEmpty()) empty("Zatiaľ nemáš pravidlá. Pridaj prvé pravidlo.")
        data.rules.forEach { rule ->
            card {
                label(rule.name)
                label("${if (rule.enabled) "Zapnuté" else "Vypnuté"} · ${rule.type.label} · ${rule.condition.labelFor(rule.value)} → ${rule.action.label}")
                row {
                    actionButton(if (rule.enabled) "Vypnúť" else "Zapnúť") {
                        replaceRule(rule.copy(enabled = !rule.enabled))
                    }
                    actionButton("Upraviť") { editRule(rule) }
                    actionButton("Zmazať") {
                        data.rules.removeAll { it.id == rule.id }; persist(); render()
                    }
                }
            }
        }
    }

    private fun ttsPage() {
        heading("Hlas a čítanie")
        card {
            label("Filtre čítania")
            settingToggle("Komentáre", data.settings.comments) { data.settings = data.settings.copy(comments = it) }
            settingToggle("Nové sledovania", data.settings.follows) { data.settings = data.settings.copy(follows = it) }
            settingToggle("Zdieľania", data.settings.shares) { data.settings = data.settings.copy(shares = it) }
            settingToggle("Veľké darčeky", data.settings.bigGifts) { data.settings = data.settings.copy(bigGifts = it) }
            label("Minimálna hodnota darčeka: ${data.settings.giftThreshold}")
            seekBar(data.settings.giftThreshold.coerceIn(10, 1000), 1000, "Prah veľkého darčeka") {
                data.settings = data.settings.copy(giftThreshold = it.coerceAtLeast(10))
                persist()
            }
        }
        card {
            label("Nastavenie hlasu")
            label("Rýchlosť: ${"%.1f".format(Locale.ROOT, data.settings.speed)}×")
            seekBar(((data.settings.speed - 0.5f) * 10).toInt(), 15, "Rýchlosť hlasu") {
                data.settings = data.settings.copy(speed = (0.5f + it / 10f).coerceIn(0.5f, 2f))
                speech.configure(data.settings); persist()
            }
            label("Výška hlasu: ${"%.1f".format(Locale.ROOT, data.settings.pitch)}×")
            seekBar(((data.settings.pitch - 0.5f) * 10).toInt(), 15, "Výška hlasu") {
                data.settings = data.settings.copy(pitch = (0.5f + it / 10f).coerceIn(0.5f, 2f))
                speech.configure(data.settings); persist()
            }
            row {
                actionButton("Otestovať hlas") { speech.enqueue("Ahoj, toto je test slovenského hlasu LivePulse Studio.") }
                actionButton(if (speech.isPaused()) "Pokračovať" else "Pauza") {
                    if (speech.isPaused()) speech.resume() else speech.pause()
                    render()
                }
                actionButton("Zastaviť") { stopSpeech(); render() }
            }
        }
        card {
            label("Fronta hlasu")
            label(speech.queueDescription())
            row {
                actionButton("Pokračovať") { speech.resume(); announce("Hlas pokračuje") }
                actionButton("Vymazať frontu") { stopSpeech(); render(); announce("Fronta vymazaná") }
            }
        }
        heading("História prečítaného")
        if (data.history.isEmpty()) empty("Zatiaľ nič nebolo prečítané.")
        data.history.take(30).forEach { card(it) }
    }

    private fun soundsPage() {
        heading("Zvuky")
        card {
            label("Originálne tóny vygenerované v zariadení")
            settingToggle("Zvukové efekty zapnuté", data.soundsEnabled) {
                data.soundsEnabled = it; persist()
            }
            EventType.entries.forEach { type ->
                settingToggle("Tón pri udalosti: ${type.label}", data.soundMask and (1 shl type.ordinal) != 0) { checked ->
                    val bit = 1 shl type.ordinal
                    data.soundMask = if (checked) data.soundMask or bit else data.soundMask and bit.inv()
                    persist()
                }
            }
            label("Hlasitosť tónu: $soundVolume %")
            seekBar(soundVolume, 100, "Hlasitosť tónu") { soundVolume = it; data.soundVolume = it; persist() }
            actionButton("Otestovať tón") { sounds.play(EventType.GIFT, data.soundVolume) }
        }
        heading("Zvuky darčekov")
        label("Každý povolený darček má stabilne priradený originálny, programovo generovaný tón.")
        card {
            settingToggle("Zvuky darčekov zapnuté", data.soundsEnabled) {
                data.soundsEnabled = it
                persist()
            }
            label("Hlasitosť darčekov: ${data.giftSoundVolume} %")
            seekBar(data.giftSoundVolume, 100, "Hlasitosť darčekov") {
                data.giftSoundVolume = it
                giftSounds.configure(it, data.giftCooldownSeconds)
                persist()
            }
            label("Cooldown: ${data.giftCooldownSeconds} s")
            seekBar(data.giftCooldownSeconds, 10, "Cooldown darčekových zvukov") {
                data.giftCooldownSeconds = it
                giftSounds.configure(data.giftSoundVolume, it)
                persist()
            }
            settingToggle("Jemný fallback tón pre neznámy alebo zakázaný darček", data.giftFallbackEnabled) {
                data.giftFallbackEnabled = it
                persist()
            }
            label("Limit súčasného prehrávania: 1; fronta je ohraničená na 24 položiek.")
        }
        data.giftSounds.forEachIndexed { index, gift ->
            card(gift.giftName, if (gift.enabled) "Povolené · ${gift.soundId.label}" else "Zakázané") {
                settingToggle("Povoliť darček", gift.enabled) { enabled ->
                    data.giftSounds[index] = gift.copy(enabled = enabled)
                    persist()
                    render()
                }
                val spinner = Spinner(this@MainActivity).apply {
                    adapter = ArrayAdapter(
                        this@MainActivity,
                        android.R.layout.simple_spinner_dropdown_item,
                        GiftSoundId.entries.map { it.label }
                    )
                    setSelection(gift.soundId.ordinal)
                    contentDescription = "Zvuk pre darček ${gift.giftName}"
                    onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                        override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                        override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                            val selected = GiftSoundId.entries[position]
                            if (selected != gift.soundId) {
                                data.giftSounds[index] = gift.copy(soundId = selected)
                                persist()
                            }
                        }
                    }
                }
                currentContainer.addView(spinner)
                actionButton("Prehrať náhľad") {
                    sounds.playGift(gift.soundId, data.giftSoundVolume)
                }
            }
        }
        actionButton("Obnoviť predvolený schválený zoznam") {
            data.giftSounds.clear()
            data.giftSounds.addAll(GiftSoundCatalog.defaults)
            persist()
            render()
            announce("Predvolený zoznam darčekov bol obnovený")
        }
    }

    private fun scoresPage() {
        heading("Body komunity")
        card {
            label("Spolu: ${data.scores.values.sum()} bodov")
            label("Komentár +2 · sledovanie +10 · zdieľanie +5 · darček podľa hodnoty · lajky +0")
            actionButton("Resetovať rebríček") {
                AlertDialog.Builder(this@MainActivity).setTitle("Resetovať body?")
                    .setMessage("Uložené udalosti zostanú zachované.")
                    .setNegativeButton("Zrušiť", null).setPositiveButton("Resetovať") { _, _ ->
                        data.scores.clear(); persist(); render(); announce("Body boli vynulované")
                    }.show()
            }
        }
        val ranking = data.scores.entries.sortedByDescending { it.value }
        if (ranking.isEmpty()) empty("Rebríček sa naplní pri testovaní udalostí.")
        ranking.forEachIndexed { index, entry ->
            card("${index + 1}. miesto · ${entry.key}", "${entry.value} bodov")
        }
    }

    private fun goalsPage() {
        heading("Ciele")
        label("Sleduj pokrok komunity. Po splnení cieľa sa zobrazí oznámenie.")
        actionButton("Vytvoriť cieľ") { editGoal(null) }
        if (data.goals.isEmpty()) empty("Zatiaľ nemáš ciele.")
        data.goals.forEach { goal ->
            card {
                label("${goal.name}${if (goal.completed) " · SPLNENÉ" else ""}")
                label("${goal.progress} / ${goal.target} ${goal.type.label.lowercase()}")
                progressBar(goal)
                row {
                    actionButton("Upraviť") { editGoal(goal) }
                    actionButton("Zmazať") {
                        data.goals.removeAll { it.id == goal.id }; persist(); render()
                    }
                }
            }
        }
    }

    private fun simulatorPage() {
        heading("Simulátor udalostí")
        card {
            label("Iba jasne označené interné testovacie dáta. Tieto udalosti sa nepoužívajú ako skutočný LIVE chat.")
            row {
                actionButton(if (data.simulatorRunning) "Pozastaviť" else "Spustiť") {
                    setSimulator(!data.simulatorRunning)
                }
                actionButton("Zastaviť") { setSimulator(false) }
            }
            label("Interval: ${data.simulatorIntervalSeconds} sekundy")
            seekBar(data.simulatorIntervalSeconds, 30, "Interval simulátora v sekundách") {
                data.simulatorIntervalSeconds = it.coerceAtLeast(1)
                persist(); render()
            }
            actionButton("Vygenerovať náhodnú udalosť") { generateRandomEvent() }
        }
        heading("Jednorazové testy")
        EventType.entries.forEach { type ->
            actionButton("Test: ${type.label}") {
                addEvent(sampleEvent(type))
            }
        }
        actionButton("Test komentára s emoji a zátvorkami") {
            addEvent(PulseEvent(nextId(), EventType.COMMENT, "Testovací divák", "Ahoj 😀 (toto sa nečíta) svet"))
        }
        actionButton("Test opakovaného spamu") {
            addEvent(PulseEvent(nextId(), EventType.COMMENT, "Spamový účet", "spam spam spam spam"))
        }
        row {
            actionButton("Test malého darčeka") { addEvent(PulseEvent(nextId(), EventType.GIFT, "Testovací divák", amount = (data.settings.giftThreshold - 1).coerceAtLeast(1), messageId = "test-small-${nextId()}", source = "TESTOVACÍ SIMULÁTOR", giftId = "rose", giftName = "Rose", comboCount = 1)) }
            actionButton("Test veľkého darčeka") { addEvent(PulseEvent(nextId(), EventType.GIFT, "Testovací divák", amount = data.settings.giftThreshold, messageId = "test-big-${nextId()}", source = "TESTOVACÍ SIMULÁTOR", giftId = "lion", giftName = "Lion", comboCount = 3)) }
        }
    }

    private fun settingsPage() {
        heading("Nastavenia")
        card {
            label("TikTok LIVE konektor")
            label("Podporovaný je WebSocket endpoint, ktorý poskytuje overené JSON udalosti. Aplikácia nescrapuje a neobchádza ochrany.")
            val connector = EditText(this@MainActivity).apply {
                hint = "wss://server.example/live"
                setText(data.liveConfig.connectorUrl)
                setTextColor(0xFFFFFFFF.toInt())
                setHintTextColor(0xFF91AAA6.toInt())
                contentDescription = "URL konektorového WebSocket endpointu"
            }
            currentContainer.addView(connector)
            val apiKey = EditText(this@MainActivity).apply {
                hint = "API kľúč konektora (voliteľné)"
                setText("")
                inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
                setTextColor(0xFFFFFFFF.toInt())
                setHintTextColor(0xFF91AAA6.toInt())
                contentDescription = "API kľúč konektora"
            }
            currentContainer.addView(apiKey)
            actionButton("Uložiť nastavenie konektora") {
                val url = connector.text.toString().trim()
                data.liveConfig = data.liveConfig.copy(connectorUrl = url)
                credentials.saveApiKey(apiKey.text.toString().trim())
                persist()
                announce("Nastavenie konektora uložené")
            }
            label("API kľúč je šifrovane uložený v Android Keystore. Kľúč sa nezobrazuje ani sa neukladá do zdrojového kódu.")
        }
        card {
            label("Jazyk")
            label("Rozhranie je dostupné v slovenčine.")
            label("Režim čítania")
            val modes = listOf("Prirodzený", "Stručný", "Pomaly")
            val spinner = Spinner(this@MainActivity)
            spinner.adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, modes)
            spinner.setSelection(modes.indexOf(data.readMode).coerceAtLeast(0))
            spinner.contentDescription = "Režim čítania"
            spinner.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    data.readMode = modes[position]
                    if (data.readMode == "Pomaly") data.settings = data.settings.copy(speed = 0.8f)
                    persist()
                }
            }
            currentContainer.addView(spinner)
            label("Prah veľkého darčeka: ${data.settings.giftThreshold}")
            seekBar(data.settings.giftThreshold.coerceIn(10, 1000), 1000, "Prah veľkého darčeka") {
                data.settings = data.settings.copy(giftThreshold = it.coerceAtLeast(10)); persist()
            }
            settingToggle("Hlasové čítanie aktívne", data.ttsEnabled) { enabled ->
                data.ttsEnabled = enabled
                if (!enabled) stopSpeech()
            }
            settingToggle("Zvukové efekty aktívne", data.soundsEnabled) {
                data.soundsEnabled = it; persist()
            }
        }
        card {
            label("Obnoviť aplikáciu")
            label("Vymaže udalosti, nastavenia, pravidlá, body aj ciele v tomto zariadení.")
            actionButton("Resetovať všetky dáta") {
                AlertDialog.Builder(this@MainActivity).setTitle("Resetovať všetky dáta?")
                    .setMessage("Táto akcia sa nedá vrátiť späť.")
                    .setNegativeButton("Zrušiť", null).setPositiveButton("Resetovať") { _, _ ->
                        setSimulator(false); stopSpeech(); store.reset()
                        data = StudioData(); persist(); render(); announce("Dáta boli resetované")
                    }.show()
            }
        }
        card {
            label("O aplikácii")
            label("LivePulse Studio · verzia 1.1.0")
            label("Natívna Android aplikácia pre LIVE chat, pravidlá, udalosti, bodový systém, TTS a simulátor.")
            label("Skutočné pripojenie vyžaduje vlastný autorizovaný konektor; CI ho nemôže overiť.")
        }
    }

    private fun addEvent(event: PulseEvent) {
        data.events.add(0, event)
        if (data.events.size > 300) data.events.removeAt(data.events.lastIndex)
        if (event.type == EventType.GIFT && giftDeduplicator.accept(event)) {
            val giftSound = GiftSoundPolicy.resolve(data.giftSounds, event.giftId, event.giftName)
            if (giftSound != null) {
                giftSounds.enqueue(giftSound)
            } else if (data.giftFallbackEnabled) {
                giftSounds.enqueue(GiftSoundId.GLASS)
            }
        }
        val points = Scoring.points(event)
        if (points > 0) data.scores[event.user] = (data.scores[event.user] ?: 0) + points
        val completed = mutableListOf<String>()
        data.goals.indices.forEach { index ->
            val previous = data.goals[index]
            val next = GoalProgress.apply(previous, event)
            data.goals[index] = next
            if (!previous.completed && next.completed) completed.add(next.name)
        }
        val matchingRules = data.rules.filter { it.matches(event) }
        val ruleControlsTts = data.rules.any {
            it.enabled && it.type == event.type && it.action == RuleAction.TTS
        }
        val matchingTtsRule = matchingRules.any { it.action == RuleAction.TTS }
        val spoken = if (data.ttsEnabled && (!ruleControlsTts || matchingTtsRule)) {
            TtsPolicy.prepare(eventForSpeech(event), data.settings, lastQueuedTts ?: data.history.firstOrNull())
        } else null
        if (spoken != null) {
            speech.enqueue(spoken)
            if (event.type == EventType.COMMENT) lastQueuedTts = spoken
            data.events[0] = event.copy(read = true)
        }
        matchingRules.forEach { rule ->
            when (rule.action) {
                RuleAction.TTS -> Unit
                RuleAction.SOUND -> if (data.soundsEnabled) sounds.play(event.type, data.soundVolume)
                RuleAction.POINTS -> data.scores[event.user] = (data.scores[event.user] ?: 0) + 1
                RuleAction.NOTICE -> announce("Pravidlo ${rule.name}: ${event.type.label} od ${event.user}")
            }
        }
        if (event.type != EventType.GIFT &&
            data.soundsEnabled && data.soundMask and (1 shl event.type.ordinal) != 0) {
            sounds.play(event.type, data.soundVolume)
        }
        completed.forEach { name ->
            announce("Cieľ splnený: $name")
            if (data.ttsEnabled) TtsPolicy.cleanForSpeech("Cieľ splnený: $name")?.let(speech::enqueue)
            if (data.soundsEnabled) sounds.play(EventType.GIFT, data.soundVolume)
        }
        persist()
        render()
    }

    private fun speakEvent(event: PulseEvent) {
        val text = if (data.ttsEnabled) TtsPolicy.prepare(eventForSpeech(event), data.settings,
            lastQueuedTts ?: data.history.firstOrNull()) else null
        if (text == null) announce("Táto udalosť neprešla filtrami hlasu")
        else {
            speech.enqueue(text)
            if (event.type == EventType.COMMENT) lastQueuedTts = text
            val index = data.events.indexOfFirst { it.id == event.id }
            if (index >= 0) data.events[index] = event.copy(read = true)
            persist(); render(); announce("Udalosť pridaná do fronty hlasu")
        }
    }

    private fun setSimulator(running: Boolean) {
        data.simulatorRunning = running
        if (running) eventSource.start(::addEvent) else eventSource.stop()
        persist(); render()
        announce(if (running) "Simulátor spustený" else "Simulátor zastavený")
    }

    private fun generateRandomEvent() = addEvent(sampleEvent(EventType.entries.random()))

    private fun eventForSpeech(event: PulseEvent) =
        if (data.readMode == "Stručný" && event.type == EventType.COMMENT) {
            event.copy(text = event.text.take(120))
        } else event

    private fun stopSpeech() {
        speech.stop()
        lastQueuedTts = null
    }

    private fun sampleEvent(type: EventType): PulseEvent {
        val user = users.random()
        return when (type) {
            EventType.COMMENT -> PulseEvent(nextId(), type, user, sampleComments.random())
            EventType.FOLLOW, EventType.SHARE, EventType.LIKE -> PulseEvent(nextId(), type, user)
            EventType.GIFT -> {
                val gift = GiftSoundCatalog.defaults.random()
                PulseEvent(nextId(), type, user, amount = Random.nextInt(10, 301),
                    messageId = "sim-gift-${nextId()}",
                    source = "TESTOVACÍ SIMULÁTOR",
                    giftId = gift.giftId, giftName = gift.giftName,
                    comboCount = Random.nextInt(1, 5))
            }
        }
    }

    private fun editRule(existing: StudioRule?) {
        val name = EditText(this).apply { hint = "Názov pravidla"; setText(existing?.name ?: "") }
        val type = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, EventType.entries.map { it.label })
            setSelection((existing?.type?.ordinal ?: 0))
        }
        val condition = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("Každá udalosť", "Kľúčové slovo", "Minimálna hodnota"))
            setSelection(existing?.condition?.ordinal ?: 0)
        }
        val value = EditText(this).apply { hint = "Kľúčové slovo alebo prah"; setText(existing?.value ?: "") }
        val action = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("Hlas", "Zvuk", "Body", "Oznámenie"))
            setSelection(existing?.action?.ordinal ?: 0)
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
            addView(name); addView(type); addView(condition); addView(value); addView(action)
        }
        AlertDialog.Builder(this).setTitle(if (existing == null) "Nové pravidlo" else "Upraviť pravidlo")
            .setView(fields).setNegativeButton("Zrušiť", null)
            .setPositiveButton("Uložiť", null).create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val ruleName = name.text.toString().trim()
                        if (ruleName.isBlank()) { name.error = "Zadaj názov"; return@setOnClickListener }
                        val selectedCondition = RuleCondition.entries[condition.selectedItemPosition]
                        val conditionValue = value.text.toString().trim()
                        if (selectedCondition != RuleCondition.ANY && conditionValue.isBlank()) {
                            value.error = "Zadaj podmienku"; return@setOnClickListener
                        }
                        if (selectedCondition == RuleCondition.MINIMUM && conditionValue.toIntOrNull() == null) {
                            value.error = "Zadaj číselný prah"; return@setOnClickListener
                        }
                        val rule = StudioRule(existing?.id ?: nextId(), ruleName, EventType.entries[type.selectedItemPosition],
                            selectedCondition, conditionValue,
                            RuleAction.entries[action.selectedItemPosition], existing?.enabled ?: true)
                        if (existing == null) data.rules.add(rule) else replaceRule(rule)
                        persist(); dialog.dismiss(); render()
                    }
                }
                dialog.show()
            }
    }

    private fun editGoal(existing: StudioGoal?) {
        val name = EditText(this).apply { hint = "Názov cieľa"; setText(existing?.name ?: "") }
        val kind = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, GoalType.entries.map { it.label })
            setSelection(existing?.type?.ordinal ?: 0)
        }
        val target = EditText(this).apply {
            hint = "Cieľová hodnota"; inputType = android.text.InputType.TYPE_CLASS_NUMBER
            setText(existing?.target?.toString() ?: "")
        }
        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0)
            addView(name); addView(kind); addView(target)
        }
        AlertDialog.Builder(this).setTitle(if (existing == null) "Vytvoriť cieľ" else "Upraviť cieľ")
            .setView(fields).setNegativeButton("Zrušiť", null).setPositiveButton("Uložiť", null)
            .create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val goalName = name.text.toString().trim()
                        val targetValue = target.text.toString().toIntOrNull()
                        if (goalName.isBlank()) { name.error = "Zadaj názov"; return@setOnClickListener }
                        if (targetValue == null || targetValue < 1) { target.error = "Zadaj kladnú hodnotu"; return@setOnClickListener }
                        val goal = StudioGoal(existing?.id ?: nextId(), goalName, GoalType.entries[kind.selectedItemPosition],
                            targetValue, existing?.progress?.coerceAtMost(targetValue) ?: 0,
                            (existing?.progress ?: 0) >= targetValue)
                        if (existing == null) data.goals.add(goal) else {
                            val index = data.goals.indexOfFirst { it.id == existing.id }
                            if (index >= 0) data.goals[index] = goal
                        }
                        persist(); dialog.dismiss(); render()
                    }
                }
                dialog.show()
            }
    }

    private fun replaceRule(rule: StudioRule) {
        val index = data.rules.indexOfFirst { it.id == rule.id }
        if (index >= 0) data.rules[index] = rule
        persist(); render()
    }

    private fun settingToggle(text: String, checked: Boolean, changed: (Boolean) -> Unit) {
        val control = CheckBox(this).apply {
            this.text = text
            isChecked = checked
            textSize = 16f
            setTextColor(0xFFE8ECF7.toInt())
            minHeight = dp(52)
            contentDescription = text
            setOnCheckedChangeListener { _, value -> changed(value); persist() }
        }
        currentContainer.addView(control)
    }

    private fun progressBar(goal: StudioGoal) {
        val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = goal.target.coerceAtLeast(1)
            progress = goal.progress
            contentDescription = "Pokrok cieľa ${goal.name}: ${goal.progress} z ${goal.target}"
            setPadding(0, dp(8), 0, dp(8))
        }
        currentContainer.addView(bar, LinearLayout.LayoutParams(-1, dp(28)))
    }

    private fun seekBar(value: Int, max: Int, description: String, changed: (Int) -> Unit) {
        currentContainer.addView(SeekBar(this).apply {
            this.max = max.coerceAtLeast(1)
            progress = value.coerceIn(0, this.max)
            contentDescription = "$description: $progress"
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
        }, LinearLayout.LayoutParams(-1, dp(52)))
    }

    private fun card(title: String? = null, subtitle: String? = null, weight: Float = 0f, content: (LinearLayout.() -> Unit)? = null) {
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

    private fun horizontal() = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }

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
            minHeight = dp(48)
            setOnClickListener { click() }
        }

    private fun actionButton(text: String, click: () -> Unit) {
        val control = button(text, text, click)
        control.setTextColor(0xFF101727.toInt())
        val width = if (currentContainer.orientation == LinearLayout.HORIZONTAL) 0 else -1
        currentContainer.addView(control, LinearLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT,
            if (width == 0) 1f else 0f))
    }

    private fun formatTime(time: Long) = SimpleDateFormat("HH:mm:ss", Locale.forLanguageTag("sk-SK")).format(Date(time))
    private fun countType(type: EventType) = data.events.count { it.type == type }
    private fun nextId() = System.currentTimeMillis() * 1000 + Random.nextLong(1000)
    private fun persist() = store.save(data)
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun announce(text: String) {
        statusView.announceForAccessibility(text)
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
    }

    override fun onDestroy() {
        liveConnection.stop()
        eventSource.stop()
        giftSounds.clear()
        data.simulatorRunning = false
        persist()
        speech.close()
        sounds.close()
        super.onDestroy()
    }
}

private fun RuleCondition.labelFor(value: String) = when (this) {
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
