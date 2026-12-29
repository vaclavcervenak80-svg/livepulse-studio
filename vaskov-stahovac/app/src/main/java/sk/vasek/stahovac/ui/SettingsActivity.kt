package sk.vasek.stahovac.ui

import android.os.Build
import android.os.Bundle
import androidx.appcompat.app.AlertDialog
import sk.vasek.stahovac.R
import sk.vasek.stahovac.databinding.ActivitySettingsBinding
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.StorageLocation
import sk.vasek.stahovac.domain.TextScale

class SettingsActivity : BaseActivity() {

    private lateinit var binding: ActivitySettingsBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)
        setupToolbar(getString(R.string.settings_heading))

        refreshValues()

        binding.rowQuality.setOnClickListener { chooseQuality() }
        binding.rowTextScale.setOnClickListener { chooseTextScale() }
        binding.rowStorage.setOnClickListener { chooseStorage() }

        binding.switchWifi.isChecked = prefs.wifiOnly
        binding.switchWifi.setOnCheckedChangeListener { _, checked ->
            prefs.wifiOnly = checked
            announce("Iba cez Wi-Fi: ${if (checked) "zapnuté" else "vypnuté"}")
        }

        binding.switchSpoken.isChecked = prefs.spokenProgress
        binding.switchSpoken.setOnCheckedChangeListener { _, checked ->
            prefs.spokenProgress = checked
            announce("Hovorený priebeh: ${if (checked) "zapnuté" else "vypnuté"}")
        }
    }

    private fun refreshValues() {
        binding.valueQuality.text = prefs.defaultQuality.slovakLabel
        binding.valueTextScale.text = prefs.textScale.slovakLabel
        binding.valueStorage.text = prefs.storageLocation.slovakLabel
    }

    private fun chooseQuality() {
        val options = QualityPreference.entries
        showSingleChoice(
            getString(R.string.settings_quality),
            options.map { it.slovakLabel },
            options.indexOf(prefs.defaultQuality)
        ) { index ->
            prefs.defaultQuality = options[index]
            refreshValues()
            announce("Predvolená kvalita: ${options[index].slovakLabel}")
        }
    }

    private fun chooseTextScale() {
        val options = TextScale.entries
        showSingleChoice(
            getString(R.string.settings_text_scale),
            options.map { it.slovakLabel },
            options.indexOf(prefs.textScale)
        ) { index ->
            prefs.textScale = options[index]
            recreate()
            announce("Veľkosť textu: ${options[index].slovakLabel}")
        }
    }

    private fun chooseStorage() {
        val options = if (Build.VERSION.SDK_INT >= 29) {
            StorageLocation.entries
        } else {
            listOf(StorageLocation.APP_FILES)
        }
        showSingleChoice(
            getString(R.string.settings_storage),
            options.map { it.slovakLabel },
            options.indexOf(prefs.storageLocation).coerceAtLeast(0)
        ) { index ->
            prefs.storageLocation = options[index]
            refreshValues()
            announce("Miesto ukladania: ${options[index].slovakLabel}")
        }
    }

    private fun showSingleChoice(
        title: String,
        labels: List<String>,
        selected: Int,
        onSelected: (Int) -> Unit
    ) {
        AlertDialog.Builder(this)
            .setTitle(title)
            .setSingleChoiceItems(labels.toTypedArray(), selected) { dialog, which ->
                dialog.dismiss()
                onSelected(which)
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }
}
