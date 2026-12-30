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
val hasCompleteSigning = missingSigningVars.isEmpty()
val hasPartialSigning = !hasCompleteSigning && missingSigningVars.size < signingVars.size

if (hasPartialSigning) {
    throw GradleException(
        "Incomplete Android signing configuration. Missing environment variables: " +
            "${missingSigningVars.joinToString(", ")}. Configure all of LIVE_PULSE_KEYSTORE_PATH, " +
            "LIVE_PULSE_KEYSTORE_PASSWORD, LIVE_PULSE_KEY_ALIAS and LIVE_PULSE_KEY_PASSWORD, " +
            "or leave all of them unset for a local unsigned/debug build."
    )
}

android {
    namespace = "sk.livepulse.studio"
    compileSdk = 35

    defaultConfig {
        applicationId = "sk.livepulse.studio"
        minSdk = 26
        targetSdk = 35
        versionCode = 10
        versionName = "1.1.8"
        testInstrumentationRunner = "android.test.InstrumentationTestRunner"
    }

    signingConfigs {
        if (hasCompleteSigning) {
            val keystoreFile = file(signingKeystorePath ?: "")
            if (!keystoreFile.isFile) {
                throw GradleException("LIVE_PULSE_KEYSTORE_PATH does not point to an existing keystore file.")
            }
            create("livePulseDebug") {
                storeFile = keystoreFile
                storePassword = signingKeystorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
            }
            create("livePulseRelease") {
                storeFile = keystoreFile
                storePassword = signingKeystorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (hasCompleteSigning) {
                signingConfig = signingConfigs.getByName("livePulseDebug")
            }
        }
        getByName("release") {
            if (hasCompleteSigning) {
                signingConfig = signingConfigs.getByName("livePulseRelease")
            }
            isMinifyEnabled = false
            isDebuggable = false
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

gradle.taskGraph.whenReady {
    val releaseRequested = allTasks.any { task ->
        task.name.contains("Release", ignoreCase = true) &&
            (task.name.startsWith("assemble") || task.name.startsWith("bundle") || task.name.startsWith("package"))
    }
    if (releaseRequested && !hasCompleteSigning) {
        throw GradleException(
            "Release builds require mandatory signing secrets. Set LIVE_PULSE_KEYSTORE_PATH " +
                "(decoded from LIVE_PULSE_KEYSTORE_BASE64 in CI), LIVE_PULSE_KEYSTORE_PASSWORD, " +
                "LIVE_PULSE_KEY_ALIAS and LIVE_PULSE_KEY_PASSWORD. Never commit a keystore or passwords."
        )
    }
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
