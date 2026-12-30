package sk.vasek.stahovac

import android.app.Application
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.data.DownloadStore
import sk.vasek.stahovac.data.Preferences

class VaskovApp : Application() {

    lateinit var preferences: Preferences
        private set
    lateinit var store: DownloadStore
        private set
    lateinit var engine: DownloadEngine
        private set

    override fun onCreate() {
        super.onCreate()
        preferences = Preferences(this)
        // Konštruktor obnoví stav prerušených sťahovaní po reštarte zariadenia.
        store = DownloadStore(this)
        engine = DownloadEngine(this, store, preferences)
    }
}
