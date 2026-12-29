package sk.vasek.stahovac.data

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import sk.vasek.stahovac.domain.DownloadItem
import sk.vasek.stahovac.domain.DownloadState
import sk.vasek.stahovac.domain.DownloadStateMachine
import sk.vasek.stahovac.domain.Formatters
import sk.vasek.stahovac.domain.HlsMediaPlaylist
import sk.vasek.stahovac.domain.HlsParseResult
import sk.vasek.stahovac.domain.HlsParser
import sk.vasek.stahovac.domain.QualityPreference
import sk.vasek.stahovac.domain.StorageLocation
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

/**
 * Sekvenčné sťahovanie na pozadí. Zachováva čiastočné súbory, takže
 * pozastavenie, pokračovanie aj obnova po reštarte stratia čo najmenej dát.
 */
class DownloadEngine(
    private val context: Context,
    val store: DownloadStore,
    private val preferences: Preferences,
    private val network: NetworkClient = NetworkClient()
) {

    /** Poslucháči notifikácií (služba). Rozhranie je zámerne úzke. */
    interface Listener {
        fun onProgress(item: DownloadItem)
        fun onQueueChanged()
    }

    /**
     * Hovorené správy pre TalkBack (napr. „Sťahujem video, 40 percent“).
     * Obrazovky ich zbierajú a oznamujú cez [android.view.View.announceForAccessibility].
     */
    private val _announcements = MutableSharedFlow<String>(
        extraBufferCapacity = 8,
        onBufferOverflow = BufferOverflow.DROP_OLDEST
    )
    val announcements: SharedFlow<String> = _announcements.asSharedFlow()

    private val listeners = CopyOnWriteArrayList<Listener>()
    private val scope = CoroutineScope(SupervisorJob() + SINGLE_THREAD)
    private val jobs = java.util.concurrent.ConcurrentHashMap<String, Job>()
    private val connections = java.util.concurrent.ConcurrentHashMap<String, HttpURLConnection>()
    private var lastAnnouncementAt = 0L
    private var lastAnnouncedPercent = -1

    fun addListener(listener: Listener) {
        if (listener !in listeners) listeners.add(listener)
    }

    fun removeListener(listener: Listener) {
        listeners.remove(listener)
    }

    fun enqueue(item: DownloadItem) {
        if (jobs.containsKey(item.id)) return
        val job = scope.launch {
            try {
                runDownload(item)
            } finally {
                jobs.remove(item.id)
                connections.remove(item.id)
                listeners.forEach { it.onQueueChanged() }
            }
        }
        jobs[item.id] = job
        listeners.forEach { it.onQueueChanged() }
    }

    fun pause(id: String) {
        stopJob(id, DownloadState.PAUSED, DownloadStateMachine.INTERRUPTED_MESSAGE)
    }

    fun cancel(id: String) {
        stopJob(id, DownloadState.CANCELLED, null)
        MediaStorage.cleanupTemp(context, id)
    }

    fun retry(id: String) {
        val item = store.find(id) ?: return
        stopJob(id, DownloadState.CANCELLED, null)
        MediaStorage.cleanupTemp(context, id)
        val ready = store.update(id) {
            it.copy(
                state = DownloadState.QUEUED,
                error = null,
                downloadedBytes = 0L,
                segmentsDone = 0,
                outputUri = null
            )
        } ?: return
        enqueue(ready)
    }

    fun resume(id: String) {
        val item = store.find(id) ?: return
        if (item.state != DownloadState.PAUSED) return
        val ready = store.update(id) { it.copy(state = DownloadState.QUEUED, error = null) } ?: return
        enqueue(ready)
    }

    private fun stopJob(id: String, state: DownloadState, message: String?) {
        jobs.remove(id)?.cancel()
        connections.remove(id)?.disconnect()
        store.update(id) {
            it.copy(
                state = state,
                error = if (state == DownloadState.PAUSED) message else null
            )
        }?.let { listeners.forEach { listener -> listener.onProgress(it) } }
        listeners.forEach { it.onQueueChanged() }
    }

    private suspend fun runDownload(item: DownloadItem) {
        val current = store.find(item.id) ?: return
        if (current.state != DownloadState.QUEUED) return

        val working = store.update(item.id) { it.copy(state = DownloadState.DOWNLOADING, error = null) }
            ?: return
        notifyProgress(working, forceAnnouncement = true)

        try {
            checkConnection()
            if (working.isHls) downloadHls(working) else downloadDirect(working)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (blocked: SecurityException) {
            fail(working.id, blocked.message ?: DownloadStateMachine.IO_MESSAGE)
        } catch (timeout: SocketTimeoutException) {
            fail(working.id, DownloadStateMachine.errorMessage(timeout))
        } catch (io: IOException) {
            fail(working.id, DownloadStateMachine.errorMessage(io))
        } catch (error: Exception) {
            fail(working.id, DownloadStateMachine.STORAGE_MESSAGE)
        }
    }

    private fun checkConnection() {
        if (!NetworkClient.isOnline(context)) {
            throw IOException(DownloadStateMachine.NO_NETWORK_MESSAGE)
        }
        if (preferences.wifiOnly && !NetworkClient.isWifi(context)) {
            throw WifiRequiredException()
        }
    }

    private suspend fun downloadDirect(item: DownloadItem) {
        val part = MediaStorage.partFile(context, item.id)
        var resumeFrom = if (part.isFile) part.length() else 0L
        if (resumeFrom != item.downloadedBytes && item.downloadedBytes > 0L) {
            resumeFrom = 0L
            part.delete()
        }

        var response = network.open(
            item.targetUrl,
            method = "GET",
            rangeFromBytes = resumeFrom.takeIf { it > 0 },
            onConnection = { connections[item.id] = it }
        )
        if (response.code == 416 && resumeFrom > 0L) {
            response.body?.close()
            part.delete()
            resumeFrom = 0L
            response = network.open(
                item.targetUrl,
                method = "GET",
                onConnection = { connections[item.id] = it }
            )
        }
        response.body?.use { body ->
            if (response.code !in 200..299) {
                throw IOException(DownloadStateMachine.httpErrorMessage(response.code))
            }
            val append = response.code == 206 && resumeFrom > 0L
            if (!append) {
                resumeFrom = 0L
                part.delete()
            }
            val total = if (response.code == 206 && response.contentLength > 0) {
                resumeFrom + response.contentLength
            } else {
                response.contentLength.takeIf { it > 0 } ?: item.totalBytes
            }

            var written = resumeFrom
            store.update(item.id) {
                it.copy(totalBytes = total, downloadedBytes = written, segmentsTotal = 0, segmentsDone = 0)
            }?.let { notifyProgress(it) }

            FileOutputStream(part, append).use { out ->
                val buffer = ByteArray(16 * 1024)
                var lastReport = 0L
                while (true) {
                    kotlinx.coroutines.currentCoroutineContext().ensureActive()
                    val read = body.read(buffer)
                    if (read == -1) break
                    out.write(buffer, 0, read)
                    written += read
                    val now = System.currentTimeMillis()
                    if (now - lastReport >= 700L) {
                        lastReport = now
                        store.update(item.id) { it.copy(downloadedBytes = written, totalBytes = total) }
                            ?.let { notifyProgress(it) }
                    }
                }
            }
            store.update(item.id) { it.copy(downloadedBytes = written, totalBytes = total) }
                ?.let { notifyProgress(it) }
            finalize(item, part, response.contentType)
        }
    }

    private suspend fun downloadHls(item: DownloadItem) {
        var playlistUrl = item.targetUrl
        for (level in 0..1) {
            val response = network.open(playlistUrl, onConnection = { connections[item.id] = it })
            val text = response.body?.use {
                NetworkClient.readUpTo(it, HlsParser.MAX_MANIFEST_BYTES.toInt()).toString(Charsets.UTF_8)
            } ?: throw IOException(DownloadStateMachine.IO_MESSAGE)
            if (response.code !in 200..299) {
                throw IOException(DownloadStateMachine.httpErrorMessage(response.code))
            }
            when (val parsed = HlsParser.parse(response.finalUrl, text)) {
                is HlsParseResult.Rejected -> throw SecurityException(parsed.message)
                is HlsParseResult.Master -> {
                    val chosen = HlsParser.selectVariant(parsed.variants, QualityPreference.BEST)
                        ?: throw IOException(HlsParser.INVALID_MESSAGE)
                    playlistUrl = chosen.url
                    store.update(item.id) { it.copy(targetUrl = chosen.url, qualityLabel = chosen.label) }
                }
                is HlsParseResult.Media -> {
                    if (parsed.playlist.isByteRangePlaylist) {
                        throw IOException(
                            "Tento HLS zoznam používa rozsahy bajtov, ktoré aplikácia nepodporuje."
                        )
                    }
                    downloadMediaPlaylist(item, parsed.playlist)
                    return
                }
            }
        }
        throw IOException(HlsParser.INVALID_MESSAGE)
    }

    private suspend fun downloadMediaPlaylist(item: DownloadItem, playlist: HlsMediaPlaylist) {
        val sources = buildList {
            playlist.initMapUrl?.let { add(it) }
            addAll(playlist.segments)
        }
        if (sources.isEmpty()) throw IOException(HlsParser.INVALID_MESSAGE)

        store.update(item.id) {
            it.copy(
                totalBytes = null,
                segmentsTotal = sources.size,
                segmentsDone = 0,
                downloadedBytes = 0L
            )
        }?.let { notifyProgress(it) }

        sources.forEachIndexed { index, url ->
            kotlinx.coroutines.currentCoroutineContext().ensureActive()
            val target = MediaStorage.segmentFile(context, item.id, index)
            if (!target.isFile || target.length() == 0L) {
                val response = network.open(url, onConnection = { connections[item.id] = it })
                response.body?.use { body ->
                    if (response.code !in 200..299) {
                        throw IOException(DownloadStateMachine.httpErrorMessage(response.code))
                    }
                    FileOutputStream(target, false).use { out ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            kotlinx.coroutines.currentCoroutineContext().ensureActive()
                            val read = body.read(buffer)
                            if (read == -1) break
                            out.write(buffer, 0, read)
                        }
                    }
                } ?: throw IOException(DownloadStateMachine.IO_MESSAGE)
            }
            store.update(item.id) {
                it.copy(segmentsDone = index + 1, downloadedBytes = it.downloadedBytes + target.length())
            }?.let { notifyProgress(it) }
        }

        val part = MediaStorage.partFile(context, item.id)
        FileOutputStream(part, false).use { out ->
            val buffer = ByteArray(16 * 1024)
            sources.indices.forEach { index ->
                kotlinx.coroutines.currentCoroutineContext().ensureActive()
                MediaStorage.segmentFile(context, item.id, index).inputStream().use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        out.write(buffer, 0, read)
                    }
                }
            }
        }
        store.update(item.id) {
            it.copy(segmentsDone = sources.size, downloadedBytes = part.length(), totalBytes = part.length())
        }?.let { notifyProgress(it) }
        finalize(item, part, if (playlist.initMapUrl != null) "video/mp4" else "video/mp2t")
        MediaStorage.cleanupTemp(context, item.id, sources.size)
    }

    private fun finalize(item: DownloadItem, part: File, contentType: String?) {
        if (!part.isFile || part.length() == 0L) {
            throw IOException(DownloadStateMachine.STORAGE_MESSAGE)
        }
        val fileName = ensureExtension(item.fileName, item.isHls, contentType)
        val location = if (item.storageLocation == StorageLocation.MEDIA_STORE &&
            android.os.Build.VERSION.SDK_INT >= 29
        ) {
            StorageLocation.MEDIA_STORE
        } else {
            StorageLocation.APP_FILES
        }

        val outputUri = if (location == StorageLocation.MEDIA_STORE) {
            val uri = MediaStorage.createPendingMediaStoreEntry(
                context, fileName, MediaStorage.mimeType(fileName)
            )
            if (uri == null) {
                android.net.Uri.fromFile(copyToAppFile(part, fileName)).toString()
            } else {
                val written = runCatching {
                    context.contentResolver.openOutputStream(uri)?.use { out ->
                        part.inputStream().use { input -> input.copyTo(out) }
                    } ?: throw IOException(DownloadStateMachine.STORAGE_MESSAGE)
                    true
                }.getOrDefault(false)
                if (!written || !MediaStorage.finishMediaStoreEntry(context, uri)) {
                    MediaStorage.discardMediaStoreEntry(context, uri)
                    throw IOException(DownloadStateMachine.STORAGE_MESSAGE)
                }
                uri.toString()
            }
        } else {
            android.net.Uri.fromFile(copyToAppFile(part, fileName)).toString()
        }

        val finalSize = part.length()
        part.delete()
        store.update(item.id) {
            it.copy(
                state = DownloadState.COMPLETED,
                error = null,
                fileName = fileName,
                storageLocation = location,
                outputUri = outputUri,
                downloadedBytes = finalSize,
                totalBytes = finalSize,
                segmentsDone = it.segmentsTotal
            )
        }?.let { notifyProgress(it, forceAnnouncement = true) }
    }

    private fun copyToAppFile(part: File, fileName: String): File {
        val target = MediaStorage.uniqueAppFile(context, fileName)
        val renamed = part.renameTo(target)
        if (!renamed) {
            part.inputStream().use { input ->
                FileOutputStream(target, false).use { output -> input.copyTo(output) }
            }
            part.delete()
        }
        return target
    }

    private fun ensureExtension(name: String, isHls: Boolean, contentType: String?): String {
        if (name.contains('.')) return name
        val ext = when {
            isHls && contentType?.contains("mp4", true) == true -> "mp4"
            isHls -> "ts"
            contentType?.startsWith("audio/") == true -> "m4a"
            contentType?.startsWith("video/") == true -> "mp4"
            else -> "bin"
        }
        return "$name.$ext"
    }

    private fun notifyProgress(item: DownloadItem, forceAnnouncement: Boolean = false) {
        listeners.forEach { it.onProgress(item) }
        val percent = DownloadStateMachine.progressPercent(item)
        val now = System.currentTimeMillis()
        val shouldAnnounce = forceAnnouncement ||
            (preferences.spokenProgress && percent != null &&
                (percent - lastAnnouncedPercent >= 20 || now - lastAnnouncementAt >= 20_000L) &&
                now - lastAnnouncementAt >= 12_000L)

        if (shouldAnnounce) {
            lastAnnouncementAt = now
            lastAnnouncedPercent = percent ?: -1
            val text = when (item.state) {
                DownloadState.COMPLETED -> "Sťahovanie dokončené: ${item.title}"
                DownloadState.FAILED -> "Chyba sťahovania: ${item.title}. ${item.error.orEmpty()}"
                DownloadState.PAUSED -> "Sťahovanie pozastavené: ${item.title}"
                else -> {
                    val pct = percent?.let { "$it percent" } ?: "priebeh sa zisťuje"
                    "Sťahujem ${item.title}, $pct"
                }
            }
            _announcements.tryEmit(text)
        }
    }

    private fun fail(id: String, message: String) {
        val current = store.find(id) ?: return
        // Pozastavenie alebo zrušenie používateľom má prednosť pred chybou odpojeného spojenia.
        if (current.state == DownloadState.PAUSED || current.state == DownloadState.CANCELLED) return
        val state = if (message == DownloadStateMachine.WIFI_ONLY_MESSAGE) {
            DownloadState.PAUSED
        } else {
            DownloadState.FAILED
        }
        store.update(id) { it.copy(state = state, error = message) }
            ?.let { notifyProgress(it, forceAnnouncement = true) }
    }

    private class WifiRequiredException : IOException(DownloadStateMachine.WIFI_ONLY_MESSAGE)

    companion object {
        private val SINGLE_THREAD = Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "vaskov-stahovac").apply { isDaemon = true }
        }.asCoroutineDispatcher()

        fun createItem(
            sourceUrl: String,
            inspection: LinkInspection,
            option: sk.vasek.stahovac.domain.QualityOption,
            preferences: Preferences
        ): DownloadItem {
            val now = System.currentTimeMillis()
            val baseTitle = inspection.title.ifEmpty { Formatters.titleFromUrl(sourceUrl) }
            val extension = when {
                option.isHls -> if (inspection.contentType?.contains("mp4") == true) ".mp4" else ".ts"
                else -> {
                    val fromName = option.url.substringBefore('?').substringAfterLast('.', "")
                    if (fromName.length in 2..5 &&
                        Formatters.mediaKindFrom("x.$fromName") != sk.vasek.stahovac.domain.MediaKind.UNKNOWN
                    ) ".$fromName" else ".mp4"
                }
            }
            val fileName = Formatters.sanitizeFileName(baseTitle + extension)
            return DownloadItem(
                id = "s${now}_${(0..9999).random()}",
                sourceUrl = sourceUrl,
                targetUrl = option.url,
                title = baseTitle,
                fileName = fileName,
                mediaKind = inspection.kind,
                qualityLabel = option.label,
                isHls = option.isHls,
                totalBytes = inspection.sizeBytes,
                state = DownloadState.QUEUED,
                storageLocation = preferences.storageLocation,
                createdAt = now,
                updatedAt = now
            )
        }
    }
}
