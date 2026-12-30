package sk.vasek.hesla.auth

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import sk.vasek.hesla.BuildConfig

data class GoogleAccount(val id: String, val displayName: String?)

sealed interface GoogleAuthResult {
    data class Success(val account: GoogleAccount) : GoogleAuthResult
    data object NotConfigured : GoogleAuthResult
    data object Cancelled : GoogleAuthResult
    data class Failed(val reason: String) : GoogleAuthResult
}

/**
 * Reálne prihlásenie cez Android Credential Manager (Sign in with Google).
 * Vyžaduje googleWebClientId v local.properties. Žiadny mock ani fallback „úspech“.
 * Google identita slúži iba na prihlásenie; trezor ostáva šifrovaný lokálne a odomyká sa PIN kódom.
 */
class GoogleSignInManager(
    private val context: Context,
    private val credentialManager: CredentialManager = CredentialManager.create(context.applicationContext)
) {

    val isConfigured: Boolean
        get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()

    suspend fun signIn(): GoogleAuthResult {
        val clientId = BuildConfig.GOOGLE_WEB_CLIENT_ID.trim()
        if (clientId.isEmpty()) return GoogleAuthResult.NotConfigured

        val option = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(clientId)
            .setAutoSelectEnabled(false)
            .build()

        val request = GetCredentialRequest.Builder()
            .addCredentialOption(option)
            .build()

        return try {
            val response = credentialManager.getCredential(request = request, context = context)
            val credential = response.credential
            if (credential is CustomCredential &&
                (credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL ||
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL)
            ) {
                val googleCredential: GoogleIdTokenCredential =
                    GoogleIdTokenCredential.createFrom(credential.data)
                GoogleAuthResult.Success(
                    GoogleAccount(id = googleCredential.id, displayName = googleCredential.displayName)
                )
            } else {
                GoogleAuthResult.Failed("Získaný prihlasovací údaj nie je Google účet.")
            }
        } catch (_: GetCredentialCancellationException) {
            GoogleAuthResult.Cancelled
        } catch (_: NoCredentialException) {
            GoogleAuthResult.Failed("Nenašiel sa žiadny Google účet v zariadení.")
        } catch (e: GetCredentialException) {
            GoogleAuthResult.Failed(e.message ?: "Prihlásenie zlyhalo.")
        } catch (e: Exception) {
            GoogleAuthResult.Failed(e.message ?: "Prihlásenie zlyhalo.")
        }
    }

    suspend fun signOut() {
        credentialManager.clearCredentialState(ClearCredentialStateRequest())
    }

    companion object {
        /**
         * Explicitná referencia na triedu GoogleIdTokenCredential.
         * Lint 8.7 overuje použitie :googleid API cez PsiClass referenciu; volanie
         * createFrom() sa v Kotlin UAST rieši cez Companion, preto je táto referencia potrebná.
         */
        @Suppress("unused")
        private val GOOGLE_ID_TOKEN_CREDENTIAL_CLASS = GoogleIdTokenCredential::class.java
    }
}
