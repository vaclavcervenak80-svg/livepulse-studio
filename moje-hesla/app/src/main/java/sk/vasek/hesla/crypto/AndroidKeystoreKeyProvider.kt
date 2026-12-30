package sk.vasek.hesla.crypto

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** Poskytuje kľúče uložené výlučne v Android Keystore (hardvér / TEE, neexportovateľné). */
interface KeystoreKeyProvider {
    fun deviceKey(): SecretKey
    fun biometricKey(): SecretKey?
    fun biometricKeyAvailable(): Boolean
}

class AndroidKeystoreKeyProvider(
    context: Context,
    private val deviceAlias: String = "moje_hesla_device_key_v1",
    private val biometricAlias: String = "moje_hesla_biometric_key_v1"
) : KeystoreKeyProvider {

    private val keyStore: KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private val biometricManager = androidx.biometric.BiometricManager.from(context)

    override fun deviceKey(): SecretKey = getOrCreate(
        alias = deviceAlias,
        requireUserAuthentication = false
    )

    override fun biometricKey(): SecretKey? =
        if (biometricKeyAvailable()) getOrCreate(biometricAlias, requireUserAuthentication = true) else null

    override fun biometricKeyAvailable(): Boolean {
        val status = biometricManager.canAuthenticate(
            androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
        )
        return status == androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun getOrCreate(alias: String, requireUserAuthentication: Boolean): SecretKey {
        (keyStore.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.secretKey?.let { return it }
        val specBuilder = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .setUserAuthenticationRequired(requireUserAuthentication)

        if (requireUserAuthentication) {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
                specBuilder.setUserAuthenticationParameters(
                    30,
                    KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL
                )
            } else {
                @Suppress("DEPRECATION")
                specBuilder.setUserAuthenticationValidityDurationSeconds(30)
            }
        }

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(specBuilder.build())
        return generator.generateKey()
    }
}
