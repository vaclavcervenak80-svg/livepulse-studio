plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val signingKeystorePath = System.getenv("LIVE_PULSE_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val signingKeystorePassword = System.getenv("LIVE_PULSE_KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() }
val signingKeyAlias = System.getenv("LIVE_PULSE_KEY_ALIAS")?.takeIf { it.isNotBlank() }
val signingKeyPassword = System.getenv("LIVE_PULSE_KEY_PASSWORD")?.takeIf { it.isNotBlank() }

val signingVars = mapOf(
    "LIVE_PULSE_KEYSTORE_PATH" to signingKeystorePath,
    "LIVE_PULSE_KEYSTORE_PASSWORD" to signingKeystorePassword,
    "LIVE_PULSE_KEY_ALIAS" to signingKeyAlias,
    "LIVE_PULSE_KEY_PASSWORD" to signingKeyPassword,
)
val missingSigningVars = signingVars.filterValues { it == null }.keys
val isCi = System.getenv("CI").equals("true", ignoreCase = true) ||
    System.getenv("GITHUB_ACTIONS").equals("true", ignoreCase = true)
val hasFixedSigning = missingSigningVars.isEmpty()

if (missingSigningVars.isNotEmpty() && (missingSigningVars.size < signingVars.size || isCi)) {
    throw GradleException(
        "Missing required Android signing environment variables: ${missingSigningVars.joinToString(", ")}. " +
            "Configure GitHub Actions secrets LIVE_PULSE_KEYSTORE_BASE64, LIVE_PULSE_KEYSTORE_PASSWORD, " +
            "LIVE_PULSE_KEY_ALIAS, and LIVE_PULSE_KEY_PASSWORD."
    )
}

android {
    namespace = "sk.livepulse.studio"
    compileSdk = 35

    defaultConfig {
        applicationId = "sk.livepulse.studio"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "1.1.1"
        testInstrumentationRunner = "android.test.InstrumentationTestRunner"
    }

    signingConfigs {
        if (hasFixedSigning) {
            val keystoreFile = file(signingKeystorePath!!)
            if (!keystoreFile.isFile) {
                throw GradleException("LIVE_PULSE_KEYSTORE_PATH does not point to an existing file.")
            }
            create("livePulse") {
                storeFile = keystoreFile
                storePassword = signingKeystorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (hasFixedSigning) {
                signingConfig = signingConfigs.getByName("livePulse")
            }
        }
        getByName("release") {
            if (hasFixedSigning) {
                signingConfig = signingConfigs.getByName("livePulse")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
