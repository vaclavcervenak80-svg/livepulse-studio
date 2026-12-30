package sk.vasek.prompty2026.asr

import kotlin.jvm.JvmName

/** Priame JNI volania knižnice tinyasr (Apache-2.0) cez vlastný mostík v cpp/tinyasr_jni.cpp. */
internal object NativeTinyAsr {
    init {
        System.loadLibrary("tinyasr_jni")
    }

    @JvmName("nativeVersion")
    external fun version(): Int

    /** Vráti null pri úspechu, inak text chyby. */
    @JvmName("nativeLoad")
    external fun load(asrPath: String, vadPath: String): String?

    @JvmName("nativeFree")
    external fun free()

    /** Čiarkou oddelené kódy jazykov prítomné v načítanom modeli. */
    @JvmName("nativeLanguages")
    external fun languages(): String?

    @JvmName("nativeLastError")
    external fun lastError(): String?

    /** Vráti JSON pole dielov slov ({"text","start","end","join"}), alebo null pri chybe. */
    @JvmName("nativeTranscribe")
    external fun transcribe(pcm: ShortArray, lang: String): String?
}
