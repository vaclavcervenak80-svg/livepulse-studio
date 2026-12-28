package sk.livepulse.studio

private fun StudioSession.markInvalidUsername(announceIt: Boolean) {
    liveConnection.stop()
    clearLiveSessionState()
    data.liveEnabled = false
    data.liveState = LiveConnectionState.ERROR
    data.liveStatusMessage = LiveStatusFormatter.invalidUsername()
    persist()
    listeners.notifyStatus(LiveConnectionState.ERROR, LiveStatusFormatter.invalidUsername())
    if (announceIt) listeners.announce(LiveStatusFormatter.invalidUsername())
}

private fun StudioSession.storeLiveUsername(parsed: String) {
    data.liveUsername = parsed
    data.liveEnabled = true
    persist()
}

/**
 * Starts LIVE reading for a username, launching the background service when possible.
 */
fun StudioSession.startLive(rawUsername: String) {
    runOnMain(mainHandler) {
        val parsed = TikTokUsernameParser.parse(rawUsername)
        if (parsed == null) {
            markInvalidUsername(announceIt = true)
        } else {
            clearLiveSessionState()
            storeLiveUsername(parsed)
            val started = LiveReadingService.startReading(appContext, parsed)
            if (!started) connectInternal(parsed)
        }
    }
}

/**
 * Connects directly to TikTok LIVE without starting a new background service request.
 */
fun StudioSession.connectInternal(rawUsername: String) {
    runOnMain(mainHandler) {
        val parsed = TikTokUsernameParser.parse(rawUsername)
        if (parsed == null) {
            markInvalidUsername(announceIt = false)
        } else {
            clearLiveSessionState()
            storeLiveUsername(parsed)
            liveConnection.connect(parsed)
        }
    }
}

/**
 * Disconnects LIVE reading and optionally disables automatic reconnect on startup.
 */
fun StudioSession.disconnectLive(markDisabled: Boolean = true) {
    runOnMain(mainHandler) {
        if (markDisabled) {
            data.liveEnabled = false
            persist()
        }
        clearLiveSessionState()
        liveConnection.stop()
    }
}

/**
 * Stops LIVE reading after the system ends the background foreground-service time window.
 */
fun StudioSession.disconnectAfterSystemTimeout() {
    runOnMain(mainHandler) {
        disconnectLive(markDisabled = true)
        listeners.announce("Čítanie na pozadí bolo ukončené systémom. Pripojte sa znova.")
    }
}

/**
 * Resets all stored data, stops LIVE reading and restores default settings.
 */
fun StudioSession.resetAll() {
    runOnMain(mainHandler) {
        data.liveEnabled = false
        clearLiveSessionState()
        liveConnection.stop()
        store.reset()
        data = StudioData()
        speech.configure(data.settings)
        giftSounds.configure(data.giftSoundVolume, data.giftCooldownSeconds)
        persist()
        LiveReadingService.stopReading(appContext)
        listeners.notifyDataChanged()
        listeners.notifyStatus(LiveConnectionState.OFFLINE, LiveStatusFormatter.offline())
        listeners.announce("Dáta boli resetované a LIVE bolo zastavené")
    }
}

/**
 * Speaks a single stored event when it passes the speech filters.
 */
fun StudioSession.speakEvent(event: PulseEvent) {
    runOnMain(mainHandler) {
        val text = if (data.ttsEnabled) {
            TtsPolicy.prepare(
                speechEventForMode(data.readMode, event),
                data.settings,
                lastQueuedTts ?: data.history.firstOrNull()
            )
        } else {
            null
        }
        if (text == null) {
            listeners.announce("Táto udalosť neprešla filtrami hlasu")
        } else if (!speech.enqueue(text, priority = event.type == EventType.GIFT)) {
            listeners.announce("Hlasová fronta je plná")
        } else {
            if (event.type == EventType.COMMENT) lastQueuedTts = text
            val index = data.events.indexOfFirst { it.id == event.id }
            if (index >= 0) data.events[index] = event.copy(read = true)
            persist()
            listeners.notifyDataChanged()
            listeners.announce("Udalosť pridaná do fronty hlasu")
        }
    }
}

/**
 * Stops current speech and clears the speech queue.
 */
fun StudioSession.stopSpeech() {
    runOnMain(mainHandler) {
        speech.stop()
        lastQueuedTts = null
    }
}

/**
 * Repeats the most recently spoken sentence with priority.
 */
fun StudioSession.repeatLastSpoken() {
    runOnMain(mainHandler) {
        val last = data.history.firstOrNull()
        if (last.isNullOrBlank()) {
            listeners.announce("Zatiaľ nie je čo zopakovať")
        } else {
            speech.enqueue(last, priority = true)
            listeners.announce("Opakujem poslednú vetu")
        }
    }
}

/**
 * Applies changed TTS settings and persists studio data.
 */
fun StudioSession.updateSettingsAndPersist() {
    speech.configure(data.settings)
    persist()
}
