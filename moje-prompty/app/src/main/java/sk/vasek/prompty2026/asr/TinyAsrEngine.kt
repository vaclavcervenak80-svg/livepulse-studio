package sk.vasek.prompty2026.asr

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import androidx.core.content.ContextCompat
import org.json.JSONArray
import java.io.File
import kotlin.math.max

/**
 * Offline diktovanie cez natívny engine tinyasr so slovenským modelom (kód sk).
 * Mikrofónny prúd (16 kHz, mono, 16-bit PCM) sa nikdy neodosiela zo zariadenia.
 */
class TinyAsrEngine private constructor(
    override val info: AsrModelInfo,
    private val appContext: Context,
) : OfflineAsrEngine {
    private val engineLock = Mutex()
    private val transcribeLock = Mutex()
    private var recorder: AudioRecord? = null
    private var captureJob: Job? = null
    private var active = false
    private val chunks = mutableListOf<ShortArray>()
    private var totalSamples = 0

    companion object {
        private const val SAMPLE_RATE = 16_000
        const val MAX_RECORD_SECONDS = 120
        private const val CHUNK_SAMPLES = 1600 // 100 ms
        private const val MODEL_ASSET = "tinyasr/pl-cs-sk.tzf"
        private const val VAD_ASSET = "tinyasr/silero_vad.onnx"
        private const val LANG = "sk"

        suspend fun create(context: Context): OfflineAsrEngine = withContext(Dispatchers.IO) {
            val asrFile = copyAsset(context, MODEL_ASSET)
            val vadFile = copyAsset(context, VAD_ASSET)
            val error = NativeTinyAsr.load(asrFile.absolutePath, vadFile.absolutePath)
            if (error != null) {
                return@withContext UnavailableAsrEngine(
                    AsrModelInfo(available = false, detail = error),
                )
            }
            val languages = NativeTinyAsr.languages() ?: ""
            if (!languages.split(',').contains(LANG)) {
                val message = "Načítaný model neobsahuje slovenčinu (kód sk)."
                NativeTinyAsr.free()
                return@withContext UnavailableAsrEngine(AsrModelInfo(available = false, detail = message))
            }
            TinyAsrEngine(
                AsrModelInfo(
                    available = true,
                    detail = "Model pl-cs-sk.tzf (API v${NativeTinyAsr.version()}, jazyky: $languages), " +
                        "Silero VAD, Apache-2.0. Zvuk zostáva výlučne na zariadení.",
                ),
                context.applicationContext,
            )
        }

        private fun copyAsset(context: Context, path: String): File {
            val target = File(context.filesDir, "tinyasr/${File(path).name}")
            val expected = context.assets.open(path).use { it.available() }
            if (target.exists() && target.length() == expected.toLong()) return target
            target.parentFile?.mkdirs()
            val temp = File(target.parentFile, "${target.name}.tmp")
            context.assets.open(path).use { input ->
                temp.outputStream().use { output -> input.copyTo(output) }
            }
            if (!temp.renameTo(target)) {
                temp.copyTo(target, overwrite = true)
                temp.delete()
            }
            return target
        }
    }

    override suspend fun startCapture(onEvent: (DictationEvent) -> Unit) = engineLock.withLock {
        if (active) return@withLock
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            emit(onEvent) { DictationEvent.Failure("Povolenie na mikrofón nie je udelené.") }
            return@withLock
        }
        val minBuffer = AudioRecord.getMinBufferSize(
            SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        val bufferSize = max(minBuffer, CHUNK_SAMPLES * 2 * 4)
        val record = runCatching {
            AudioRecord(
                MediaRecorder.AudioSource.MIC,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferSize,
            )
        }.onFailure {
            emit(onEvent) { DictationEvent.Failure("Nepodarilo sa otvoriť mikrofón: ${it.message ?: "chyba"}") }
            return@withLock
        }.getOrThrow()
        runCatching {
            record.startRecording()
            if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
                throw IllegalStateException("Mikrofón sa nepodarilo spustiť.")
            }
        }.onFailure {
            record.release()
            emit(onEvent) { DictationEvent.Failure("Nepodarilo sa spustiť mikrofón: ${it.message ?: "chyba"}") }
            return@withLock
        }

        recorder = record
        chunks.clear()
        totalSamples = 0
        active = true
        captureJob = withContext(Dispatchers.IO) {
            launch {
                val buffer = ShortArray(CHUNK_SAMPLES)
                var lastReportedSecond = -1
                while (active && isActive) {
                    val read = record.read(buffer, 0, buffer.size)
                    if (read > 0) {
                        chunks.add(buffer.copyOfRange(0, read))
                        totalSamples += read
                        val seconds = totalSamples / SAMPLE_RATE
                        if (seconds != lastReportedSecond) {
                            lastReportedSecond = seconds
                            emit(onEvent) { DictationEvent.Recording(seconds, MAX_RECORD_SECONDS) }
                        }
                        if (seconds >= MAX_RECORD_SECONDS) {
                            active = false
                            stopAndTranscribeInternal(onEvent)
                            break
                        }
                    } else if (read == AudioRecord.ERROR || read == AudioRecord.ERROR_BAD_VALUE) {
                        active = false
                        emit(onEvent) { DictationEvent.Failure("Chyba pri čítaní z mikrofónu.") }
                        break
                    }
                }
            }
        }
    }

    override suspend fun stopAndTranscribe() = engineLock.withLock {
        stopAndTranscribeInternal()
    }

    private suspend fun stopAndTranscribeInternal(onEvent: (DictationEvent) -> Unit = {}) =
        transcribeLock.withLock {
        active = false
        captureJob?.join()
        captureJob = null
        recorder?.let { runCatching { it.stop(); it.release() } }
        recorder = null
        if (totalSamples == 0) return

        emit(onEvent) { DictationEvent.Transcribing }
        if (totalSamples < SAMPLE_RATE / 3) {
            emit(onEvent) {
                DictationEvent.Failure("Záznam je príliš krátky. Hovorte aspoň pol sekundy a potom zastavte.")
            }
            return
        }
        val pcm = ShortArray(totalSamples)
        var offset = 0
        for (chunk in chunks) {
            System.arraycopy(chunk, 0, pcm, offset, chunk.size)
            offset += chunk.size
        }
        val result = withContext(Dispatchers.IO) {
            runCatching { NativeTinyAsr.transcribe(pcm, LANG) }
                .getOrNull()
                ?.let { parsePieces(it) }
        }
        val error = withContext(Dispatchers.IO) { runCatching { NativeTinyAsr.lastError() }.getOrNull() }
        val text = result?.trim()
        if (text.isNullOrEmpty()) {
            emit(onEvent) {
                DictationEvent.Failure(
                    error?.takeIf { it.isNotBlank() }
                        ?: "Zvuk sa nepodarilo rozpoznať. Skúste hovoriť bližšie k mikrofónu alebo text dopíšte ručne."
                )
            }
        } else {
            emit(onEvent) { DictationEvent.Result(text) }
        }
        }

    /** Spojí slová z JSON dielov TinyASR; rešpektuje príznak „join“ (bez medzery). */
    internal fun parsePieces(json: String): String {
        val root = JSONArray(json)
        val sb = StringBuilder()
        for (i in 0 until root.length()) {
            val piece = root.optJSONArray(i) ?: continue
            for (j in 0 until piece.length()) {
                val word = piece.optJSONObject(j) ?: continue
                val token = word.optString("text", "")
                if (token.isEmpty()) continue
                val join = word.optBoolean("join", false)
                if (!join && sb.isNotEmpty() && !sb.endsWith(' ')) sb.append(' ')
                sb.append(token)
            }
        }
        return sb.toString().replace(" {2,}".toRegex(), " ").trim()
    }

    override fun cancel() {
        active = false
        captureJob?.cancel()
        captureJob = null
        recorder?.let { runCatching { it.stop(); it.release() } }
        recorder = null
    }

    override fun close() {
        cancel()
        runCatching { NativeTinyAsr.free() }
    }

    private suspend fun emit(onEvent: (DictationEvent) -> Unit, event: () -> DictationEvent) {
        withContext(Dispatchers.Main.immediate) { onEvent(event()) }
    }
}
