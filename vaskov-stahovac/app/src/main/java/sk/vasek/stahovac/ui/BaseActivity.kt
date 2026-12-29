package sk.vasek.stahovac.ui

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.appbar.MaterialToolbar
import sk.vasek.stahovac.R
import sk.vasek.stahovac.VaskovApp
import sk.vasek.stahovac.data.Preferences
import sk.vasek.stahovac.service.DownloadService

abstract class BaseActivity : AppCompatActivity() {

    protected val app: VaskovApp get() = application as VaskovApp
    protected val prefs: Preferences get() = app.preferences

    /** Veľkosť textu sa aplikuje pred vytvorením rozloženia aj pre TalkBack. */
    override fun attachBaseContext(newBase: Context) {
        val factor = Preferences(newBase.applicationContext).textScale.factor
        val config = Configuration(newBase.resources.configuration).apply { fontScale = factor }
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.decorView.importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_YES
    }

    protected fun setupToolbar(title: String) {
        val toolbar = findViewById<MaterialToolbar>(R.id.toolbar) ?: return
        toolbar.title = title
        toolbar.setNavigationContentDescription(R.string.back_cd)
        toolbar.setNavigationOnClickListener { finish() }
    }

    protected fun announce(text: String) {
        window.decorView.announceForAccessibility(text)
    }

    protected fun announceProgress(text: String) {
        if (prefs.spokenProgress) announce(text)
    }

    protected fun showMessage(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show()
        announce(text)
    }

    protected fun startDownloadAction(action: String, id: String) {
        val intent = Intent(this, DownloadService::class.java).apply {
            this.action = action
            putExtra(DownloadService.EXTRA_ID, id)
        }
        androidx.core.content.ContextCompat.startForegroundService(this, intent)
    }
}
