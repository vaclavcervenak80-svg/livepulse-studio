package sk.vasek.stahovac.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.MediaKind
import sk.vasek.stahovac.domain.StorageLocation
import java.io.File

/**
 * Atomické ukladanie zoznamu sťahovaní do súkromného súboru aplikácie.
 *
 * Zoznam je zároveň reaktívny ([items]), takže Compose obrazovky sa
 * aktualizujú bez ručného oslovovania poslucháčov.
 */
class DownloadStore(context: Context) {

    private val file = File(context.filesDir, "stiahnutia.json")
    private val lock = Any()

    private val _items = MutableStateFlow<List<DownloadItem>>(emptyList())

    /** Aktuálny zoznam všetkých položiek (sťahované, dokončené, prerušené). */
    val items: StateFlow<List<DownloadItem>> = _items.asStateFlow()

    init {
        val loaded = loadFromDisk()
        // Po reštarte sa žiadne sťahovanie nespustí samo – iba sa označí ako pozastavené.
        val restored = DownloadStateMachine.restoreAfterRestart(loaded)
        if (restored != loaded) writeToDisk(restored)
        _items.value = restored
    }

    fun all(): List<DownloadItem> = _items.value

    fun find(id: String): DownloadItem? = _items.value.firstOrNull { it.id == id }

    fun active(): List<DownloadItem> = _items.value.filter { it.state in ACTIVE_STATES }

    fun completed(): List<DownloadItem> =
        _items.value.filter { it.state == DownloadState.COMPLETED }
            .sortedByDescending { it.updatedAt }

    fun upsert(item: DownloadItem): DownloadItem {
        val updated = item.copy(updatedAt = System.currentTimeMillis())
        synchronized(lock) {
            commit(_items.value.filterNot { it.id == item.id } + updated)
        }
        return updated
    }

    fun update(id: String, transform: (DownloadItem) -> DownloadItem): DownloadItem? {
        synchronized(lock) {
            val current = _items.value.firstOrNull { it.id == id } ?: return null
            val updated = transform(current).copy(updatedAt = System.currentTimeMillis())
            commit(_items.value.map { if (it.id == id) updated else it })
            return updated
        }
    }

    fun remove(id: String) {
        synchronized(lock) {
            commit(_items.value.filterNot { it.id == id })
        }
    }

    private fun commit(list: List<DownloadItem>) {
        writeToDisk(list)
        _items.value = list
    }

    private fun loadFromDisk(): List<DownloadItem> {
        if (!file.exists()) return emptyList()
        return runCatching {
            val root = JSONObject(file.readText(Charsets.UTF_8))
            val array = root.optJSONArray("polozky") ?: JSONArray()
            (0 until array.length()).mapNotNull { index ->
                parseItem(array.optJSONObject(index) ?: return@mapNotNull null)
            }
        }.getOrDefault(emptyList())
    }

    private fun writeToDisk(list: List<DownloadItem>) {
        val root = JSONObject()
        val array = JSONArray()
        list.forEach { array.put(serializeItem(it)) }
        root.put("polozky", array)
        val temp = File(file.parentFile, "stiahnutia.json.tmp")
        temp.writeText(root.toString(), Charsets.UTF_8)
        if (!temp.renameTo(file)) {
            file.writeText(root.toString(), Charsets.UTF_8)
            temp.delete()
        }
    }

    private fun serializeItem(item: DownloadItem) = JSONObject().apply {
        put("id", item.id)
        put("zdrojova_url", item.sourceUrl)
        put("cielova_url", item.targetUrl)
        put("nazov", item.title)
        put("subor", item.fileName)
        put("druh", item.mediaKind.name)
        put("kvalita", item.qualityLabel)
        put("je_hls", item.isHls)
        put("celkove_bajty", item.totalBytes ?: JSONObject.NULL)
        put("stiahnute_bajty", item.downloadedBytes)
        put("casti_celkom", item.segmentsTotal)
        put("casti_hotovo", item.segmentsDone)
        put("stav", item.state.name)
        put("chyba", item.error ?: JSONObject.NULL)
        put("ukladanie", item.storageLocation.name)
        put("vystup_uri", item.outputUri ?: JSONObject.NULL)
        put("vytvorene", item.createdAt)
        put("aktualizovane", item.updatedAt)
        put("pozicia_ms", item.playbackPositionMs)
        put("dlzka_ms", item.durationMs)
    }

    private fun parseItem(json: JSONObject): DownloadItem? {
        val id = json.optString("id").ifEmpty { return null }
        return DownloadItem(
            id = id,
            sourceUrl = json.optString("zdrojova_url"),
            targetUrl = json.optString("cielova_url").ifEmpty { json.optString("zdrojova_url") },
            title = json.optString("nazov"),
            fileName = json.optString("subor"),
            mediaKind = runCatching { MediaKind.valueOf(json.optString("druh")) }
                .getOrDefault(MediaKind.UNKNOWN),
            qualityLabel = json.optString("kvalita"),
            isHls = json.optBoolean("je_hls"),
            totalBytes = json.optLongOrNull("celkove_bajty"),
            downloadedBytes = json.optLong("stiahnute_bajty"),
            segmentsTotal = json.optInt("casti_celkom"),
            segmentsDone = json.optInt("casti_hotovo"),
            state = runCatching { DownloadState.valueOf(json.optString("stav")) }
                .getOrDefault(DownloadState.FAILED),
            error = json.optStringOrNull("chyba"),
            storageLocation = runCatching { StorageLocation.valueOf(json.optString("ukladanie")) }
                .getOrDefault(StorageLocation.APP_FILES),
            outputUri = json.optStringOrNull("vystup_uri"),
            createdAt = json.optLong("vytvorene"),
            updatedAt = json.optLong("aktualizovane"),
            playbackPositionMs = json.optLong("pozicia_ms"),
            durationMs = json.optLong("dlzka_ms")
        )
    }

    private fun JSONObject.optLongOrNull(key: String): Long? {
        val value = opt(key)
        return when (value) {
            null, JSONObject.NULL -> null
            is Number -> value.toLong()
            is String -> value.toLongOrNull()
            else -> null
        }
    }

    private fun JSONObject.optStringOrNull(key: String): String? {
        val value = opt(key)
        return if (value == null || value == JSONObject.NULL) null else value.toString()
    }

    companion object {
        private val ACTIVE_STATES = setOf(
            DownloadState.QUEUED, DownloadState.DOWNLOADING, DownloadState.PAUSED, DownloadState.FAILED
        )
    }
}
