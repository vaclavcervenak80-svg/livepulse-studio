package sk.vasek.hesla.ui

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import sk.vasek.hesla.R
import sk.vasek.hesla.auth.GoogleAccount
import sk.vasek.hesla.auth.GoogleAuthResult
import sk.vasek.hesla.auth.GoogleSignInManager
import sk.vasek.hesla.data.PasswordEntry
import sk.vasek.hesla.data.VaultRepository
import sk.vasek.hesla.data.WrongPinException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class VaultUiState(
    val hasVault: Boolean = false,
    val isUnlocked: Boolean = false,
    val entries: List<PasswordEntry> = emptyList(),
    val googleAccount: GoogleAccount? = null,
    val biometricEnabled: Boolean = false,
    val biometricAvailable: Boolean = false,
    val announcement: String? = null,
    val error: String? = null
)

class VaultViewModel(
    application: Application,
    private val repository: VaultRepository = VaultRepository.fromContext(application)
) : AndroidViewModel(application) {

    private val _state = MutableStateFlow(VaultUiState())
    val state: StateFlow<VaultUiState> = _state.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        _state.update {
            it.copy(
                hasVault = repository.hasVault(),
                isUnlocked = repository.isUnlocked(),
                entries = if (repository.isUnlocked()) repository.entries() else emptyList(),
                biometricEnabled = repository.biometricEnabled(),
                biometricAvailable = repository.biometricAvailable()
            )
        }
    }

    fun announce(message: String) {
        _state.update { it.copy(announcement = message) }
    }

    fun clearAnnouncement() {
        _state.update { it.copy(announcement = null) }
    }

    fun clearError() {
        _state.update { it.copy(error = null) }
    }

    fun setupPin(pin: CharArray, onSuccess: () -> Unit) {
        runCatching { repository.setupPin(pin) }
            .onSuccess {
                refresh()
                announce(getString(R.string.vault_unlocked_announcement, 0))
                onSuccess()
            }
            .onFailure {
                _state.update { s -> s.copy(error = getString(R.string.error_generic)) }
            }
    }

    fun unlockWithPin(pin: CharArray, onSuccess: () -> Unit) {
        runCatching { repository.unlockWithPin(pin) }
            .onSuccess {
                refresh()
                announce(getString(R.string.vault_unlocked_announcement, repository.entries().size))
                onSuccess()
            }
            .onFailure { e ->
                val message = if (e is WrongPinException) {
                    getString(R.string.welcome_wrong_pin)
                } else {
                    getString(R.string.error_generic)
                }
                _state.update { s -> s.copy(error = message) }
                announce(message)
            }
    }

    fun completeBiometricUnlock() {
        refresh()
        announce(getString(R.string.vault_unlocked_announcement, repository.entries().size))
    }

    fun lock() {
        repository.lock()
        refresh()
        val message = getString(R.string.vault_locked_announcement)
        announce(message)
    }

    fun saveEntry(entry: PasswordEntry): PasswordEntry? {
        val result = runCatching { repository.upsert(entry) }
        return result.fold(
            onSuccess = { saved ->
                refresh()
                announce(getString(R.string.vault_saved_announcement))
                saved
            },
            onFailure = {
                _state.update { s -> s.copy(error = getString(R.string.error_storage)) }
                null
            }
        )
    }

    fun deleteEntry(id: String): Boolean {
        val result = runCatching { repository.delete(id) }
        return result.fold(
            onSuccess = {
                refresh()
                announce(getString(R.string.vault_deleted_announcement))
                true
            },
            onFailure = {
                _state.update { s -> s.copy(error = getString(R.string.error_storage)) }
                false
            }
        )
    }

    fun changePin(oldPin: CharArray, newPin: CharArray): Boolean {
        val result = runCatching { repository.changePin(oldPin, newPin) }
        return result.fold(
            onSuccess = {
                refresh()
                announce(getString(R.string.settings_pin_updated))
                true
            },
            onFailure = { e ->
                val message = if (e is WrongPinException) {
                    getString(R.string.welcome_wrong_pin)
                } else {
                    getString(R.string.error_generic)
                }
                _state.update { s -> s.copy(error = message) }
                announce(message)
                false
            }
        )
    }

    fun setBiometricEnabled(enabled: Boolean): Boolean {
        val result = runCatching { repository.setBiometricEnabled(enabled) }
        return result.fold(
            onSuccess = {
                refresh()
                announce(getString(if (enabled) R.string.settings_biometric_enabled else R.string.settings_biometric_disabled))
                true
            },
            onFailure = {
                _state.update { s -> s.copy(error = getString(R.string.error_generic)) }
                false
            }
        )
    }

    fun signInWithGoogle(context: Context) {
        viewModelScope.launch {
            val manager = GoogleSignInManager(context)
            when (val result = manager.signIn()) {
                is GoogleAuthResult.Success -> {
                    _state.update { it.copy(googleAccount = result.account, error = null) }
                    val name = result.account.displayName ?: result.account.id
                    announce(getString(R.string.welcome_google_signed_in, name))
                }
                GoogleAuthResult.NotConfigured -> {
                    val message = getString(R.string.welcome_google_not_configured)
                    _state.update { it.copy(error = message) }
                    announce(message)
                }
                GoogleAuthResult.Cancelled -> {
                    val message = getString(R.string.welcome_google_cancelled)
                    _state.update { it.copy(error = message) }
                    announce(message)
                }
                is GoogleAuthResult.Failed -> {
                    val message = getString(R.string.welcome_google_failed, result.reason)
                    _state.update { it.copy(error = message) }
                    announce(message)
                }
            }
        }
    }

    fun signOutGoogle(context: Context) {
        viewModelScope.launch {
            runCatching { GoogleSignInManager(context).signOut() }
            _state.update { it.copy(googleAccount = null) }
            announce(getString(R.string.welcome_google_cancelled))
        }
    }

    fun repositoryForBiometrics(): VaultRepository = repository

    private fun getString(id: Int, vararg args: Any): String =
        getApplication<Application>().getString(id, *args)
}
