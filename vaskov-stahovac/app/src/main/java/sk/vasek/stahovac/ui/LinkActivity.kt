package sk.vasek.stahovac.ui

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.LinearLayout
import android.widget.RadioButton
import androidx.lifecycle.lifecycleScope
import com.google.android.material.radiobutton.MaterialRadioButton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import sk.vasek.stahovac.R
import sk.vasek.stahovac.data.DownloadEngine
import sk.vasek.stahovac.data.LinkInspection
import sk.vasek.stahovac.data.LinkInspector
import sk.vasek.stahovac.databinding.ActivityLinkBinding
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.QualityOption
import sk.vasek.stahovac.domain.QualitySelector
import sk.vasek.stahovac.service.DownloadService
import java.io.IOException
import java.net.SocketTimeoutException

class LinkActivity : BaseActivity() {

    companion object {
        const val EXTRA_SHARED_URL = "zdielany_odkaz"
        const val EXTRA_SHARED_FLAG = "je_zdielany"
    }

    private lateinit var binding: ActivityLinkBinding
    private val inspector = LinkInspector()
    private var inspection: LinkInspection? = null
    private var options: List<QualityOption> = emptyList()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLinkBinding.inflate(layoutInflater)
        setContentView(binding.root)
        setupToolbar(getString(R.string.link_heading))

        binding.btnPaste.setOnClickListener { pasteFromClipboard() }
        binding.btnCheck.setOnClickListener { checkLink() }
        binding.btnStartDownload.setOnClickListener { startDownload() }

        if (intent.getBooleanExtra(EXTRA_SHARED_FLAG, false)) {
            val shared = intent.getStringExtra(EXTRA_SHARED_URL).orEmpty()
            binding.editUrl.setText(shared)
            announce(getString(R.string.link_shared_received))
            checkLink()
        }
    }

    private fun pasteFromClipboard() {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        val text = clipboard?.primaryClip?.getItemAt(0)?.text?.toString()?.trim().orEmpty()
        if (text.isEmpty()) {
            showError(getString(R.string.link_clipboard_empty))
            return
        }
        binding.editUrl.setText(text)
        binding.editUrl.setSelection(text.length)
        hideError()
        announce(getString(R.string.link_paste))
    }

    private fun checkLink() {
        val raw = binding.editUrl.text?.toString().orEmpty()
        hideError()
        binding.previewCard.visibility = View.GONE
        binding.btnStartDownload.visibility = View.GONE
        inspection = null
        options = emptyList()

        if (raw.isBlank()) {
            showError(getString(R.string.link_empty_error))
            return
        }

        binding.btnCheck.isEnabled = false
        binding.btnCheck.text = getString(R.string.link_checking)
        lifecycleScope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching { inspector.inspect(raw) }
            }
            binding.btnCheck.isEnabled = true
            binding.btnCheck.text = getString(R.string.link_check)
            result.onSuccess { found ->
                showInspection(found)
            }.onFailure { error ->
                showError(friendlyMessage(error))
            }
        }
    }

    private fun showInspection(found: LinkInspection) {
        inspection = found
        options = found.options
        binding.textName.text = getString(R.string.link_name, found.title)
        binding.textType.text = getString(R.string.link_type, found.contentType ?: found.kind.slovakLabel)
        binding.textSize.text = if (found.sizeBytes != null) {
            getString(R.string.link_size, Formatters.formatBytes(found.sizeBytes))
        } else {
            getString(R.string.link_size_unknown)
        }

        binding.qualityGroup.removeAllViews()
        val preselected = QualitySelector.select(options, prefs.defaultQuality)
        options.forEachIndexed { index, option ->
            val radio = MaterialRadioButton(this).apply {
                id = View.generateViewId()
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
                minimumHeight = dp(72)
                setPadding(dp(12), dp(12), dp(12), dp(12))
                text = option.label
                textSize = 18f
                setTextColor(getColor(R.color.ink))
                buttonTintList = getColorStateList(R.color.primary)
                contentDescription = getString(R.string.link_quality_cd, option.label) +
                    if (option.detail.isNotEmpty()) ", ${option.detail}" else ""
                isChecked = preselected?.id == option.id || (preselected == null && index == 0)
            }
            binding.qualityGroup.addView(radio)
        }

        binding.previewCard.visibility = View.VISIBLE
        binding.btnStartDownload.visibility = View.VISIBLE
        announce(
            "${getString(R.string.link_preview_heading)}. ${found.title}. " +
                binding.textType.text + ". " + binding.textSize.text
        )
    }

    private fun startDownload() {
        val found = inspection ?: return
        val checkedId = binding.qualityGroup.checkedRadioButtonId
        val checkedIndex = (0 until binding.qualityGroup.childCount).firstOrNull {
            binding.qualityGroup.getChildAt(it).id == checkedId
        } ?: 0
        val option = options.getOrNull(checkedIndex) ?: options.firstOrNull() ?: return

        val item = DownloadEngine.createItem(
            sourceUrl = binding.editUrl.text?.toString().orEmpty(),
            inspection = found,
            option = option,
            preferences = prefs
        )
        app.store.upsert(item)
        startDownloadAction(DownloadService.ACTION_ENQUEUE, item.id)
        showMessage(getString(R.string.download_started, item.title))
        startActivity(Intent(this, DownloadsActivity::class.java))
        finish()
    }

    private fun friendlyMessage(error: Throwable): String = when (error) {
        is SecurityException -> error.message ?: "Odkaz nie je povolený."
        is SocketTimeoutException ->
            "Vypršal čas pripojenia alebo odozvy servera. Skúste to znova."
        is IOException -> error.message?.takeIf { it.startsWith("Server") || it.startsWith("Sťahovanie") }
            ?: "Sťahovanie sa nepodarilo dokončiť. Skontrolujte pripojenie a skúste to znova."
        else -> "Odkaz sa nepodarilo overiť. Skúste to znova."
    }

    private fun showError(message: String) {
        binding.errorText.text = message
        binding.errorText.visibility = View.VISIBLE
        announce(message)
    }

    private fun hideError() {
        binding.errorText.visibility = View.GONE
        binding.errorText.text = ""
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
