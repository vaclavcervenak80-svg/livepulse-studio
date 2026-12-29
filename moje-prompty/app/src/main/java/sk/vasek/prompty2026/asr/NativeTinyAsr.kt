package sk.vasek.prompty2026.asr

/** Priame JNI volania knižnice tinyasr (Apache-2.0) cez vlastný mostík v cpp/tinyasr_jni.cpp. */
internal object NativeTinyAsr {
    init {
        System.loadLibrary("tinyasr_jni")
    }

    external fun version(): Int

    /** Vráti null pri úspechu, inak text chyby. */
    external fun load(asrPath: String, vadPath: String): String?

    external fun free()

    /** Čiarkou oddelené kódy jazykov prítomné v načítanom modeli. */
    external fun languages(): String?

    external fun lastError(): String?

    /** Vráti JSON pole dielov slov ({"text","start","end","join"}), alebo null pri chybe. */
    external fun transcribe(pcm: ShortArray, lang: String): String?
}
