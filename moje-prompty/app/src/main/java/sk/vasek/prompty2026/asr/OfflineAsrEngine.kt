package sk.vasek.prompty2026.asr

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class AsrModelInfo(
    val available: Boolean,
    val engine: String = "TinyASR (offline)",
    val language: String = "slovenčina (sk)",
    val model: String = "pl-cs-sk.tzf",
    val license: String = "Apache-2.0",
    val detail: String,
)

sealed interface DictationEvent {
    data class Recording(val seconds: Int, val maxSeconds: Int) : DictationEvent
    data object Transcribing : DictationEvent
    data class Result(val text: String) : DictationEvent
    data class Failure(val message: String) : DictationEvent
}

/** Čisté rozhranie pre offline ASR; implementácia môže byť TinyASR alebo bezpečný fallback. */
interface OfflineAsrEngine {
    val info: AsrModelInfo
    suspend fun startCapture(onEvent: (DictationEvent) -> Unit)
    suspend fun stopAndTranscribe()
    fun cancel()
    fun close()
}

/** Fallback, ktorý nikdy nevymýšľa model: ručné zadávanie a úprava zostávajú plne funkčné. */
class UnavailableAsrEngine(
    override val info: AsrModelInfo,
) : OfflineAsrEngine {
    override suspend fun startCapture(onEvent: (DictationEvent) -> Unit) {
        onEvent(
            DictationEvent.Failure(
                "Offline diktovanie nie je dostupné: ${info.detail} " +
                    "Text môžete napísať alebo upraviť ručne a použiť čistenie, kopírovanie a ukladanie."
            )
        )
    }

    override suspend fun stopAndTranscribe() = Unit
    override fun cancel() = Unit
    override fun close() = Unit
}

object AsrEngineFactory {
    suspend fun create(context: Context): OfflineAsrEngine = withContext(Dispatchers.IO) {
        runCatching { TinyAsrEngine.create(context) }.getOrElse { error ->
            UnavailableAsrEngine(
                AsrModelInfo(
                    available = false,
                    detail = "Nepodarilo sa inicializovať TinyASR (${error.message ?: "neznáma chyba"}).",
                )
            )
        }
    }
}
