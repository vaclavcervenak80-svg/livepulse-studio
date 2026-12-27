package sk.vaskov.prehravac

import android.Manifest
import android.content.pm.PackageManager
import android.database.Cursor
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.database.ContentObserver
import android.provider.MediaStore
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import java.util.Locale

data class Song(val id: Long, val title: String, val artist: String, val uri: String)

class MainActivity : ComponentActivity() {
    private var player: ExoPlayer? = null
    private val songs = mutableListOf<Song>()
    private lateinit var list: LinearLayout
    private lateinit var nowPlaying: TextView
    private lateinit var playPause: Button
    private var currentIndex = -1
    private var mediaObserver: ContentObserver? = null
    private val refreshHandler = Handler(Looper.getMainLooper())
    private val refreshTask = Runnable { if (hasAudioPermission()) loadSongs() }
    private val permissionRequest = 41

    private val purple = Color.rgb(143, 92, 255)
    private val appBackground = Color.rgb(18, 16, 31)
    private val panel = Color.rgb(36, 31, 57)
    private val white = Color.WHITE

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        player = ExoPlayer.Builder(this).build()
        buildScreen()
        requestAudioPermission()
    }

    private fun buildScreen() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(22, 28, 22, 18)
            setBackgroundColor(appBackground)
        }

        val title = TextView(this).apply {
            text = "Môj prehrávač 2026"
            textSize = 27f
            setTextColor(white)
            contentDescription = "Môj prehrávač 2026"
        }
        root.addView(title)

        val refresh = makeButton("Obnoviť hudbu") { requestAudioPermission() }
        val refreshParams = LinearLayout.LayoutParams(-1, 52).apply { setMargins(0, 10, 0, 12) }
        root.addView(refresh, refreshParams)

        val subtitle = TextView(this).apply {
            text = "Tvoja hudba. Tvoj rytmus."
            textSize = 15f
            setTextColor(Color.LTGRAY)
            setPadding(0, 6, 0, 18)
        }
        root.addView(subtitle)

        nowPlaying = TextView(this).apply {
            text = "Vyber skladbu zo svojej knižnice"
            textSize = 17f
            setTextColor(white)
            setBackgroundColor(panel)
            setPadding(16, 18, 16, 18)
            gravity = Gravity.CENTER_VERTICAL
        }
        root.addView(nowPlaying)

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 18)
        }
        controls.addView(makeButton("Predchádzajúca") { previousSong() }, weighted())
        playPause = makeButton("Prehrať") { togglePlayback() }
        controls.addView(playPause, weighted())
        controls.addView(makeButton("Ďalšia") { nextSong() }, weighted())
        root.addView(controls)

        val libraryTitle = TextView(this).apply {
            text = "MOJA KNIŽNICA"
            textSize = 13f
            setTextColor(purple)
            setPadding(2, 4, 2, 10)
        }
        root.addView(libraryTitle)

        val scroll = ScrollView(this)
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))

        setContentView(root)
    }

    private fun weighted() = LinearLayout.LayoutParams(0, 54, 1f).apply {
        setMargins(3, 0, 3, 0)
    }

    private fun makeButton(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        textSize = 12f
        setTextColor(white)
        setBackgroundColor(purple)
        contentDescription = label
        setOnClickListener { action() }
    }

    private fun hasAudioPermission(): Boolean {
        val permission = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO
                         else Manifest.permission.READ_EXTERNAL_STORAGE
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun requestAudioPermission() {
        val permission = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO
                         else Manifest.permission.READ_EXTERNAL_STORAGE
        if (hasAudioPermission()) {
            loadSongs()
        } else {
            ActivityCompat.requestPermissions(this, arrayOf(permission), permissionRequest)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        if (requestCode == permissionRequest && results.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            loadSongs()
        } else {
            nowPlaying.text = "Bez povolenia nemôžem zobraziť hudbu v telefóne."
        }
    }

    private fun loadSongs() {
        if (!hasAudioPermission()) return
        songs.clear()
        val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val projection = arrayOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST
        )
        val selection = "${MediaStore.Audio.Media.IS_MUSIC} != 0"
        val sort = MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC"
        val cursor: Cursor? = contentResolver.query(collection, projection, selection, null, sort)
        cursor?.use {
            val idCol = it.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
            val titleCol = it.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
            val artistCol = it.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
            while (it.moveToNext()) {
                val id = it.getLong(idCol)
                val uri = android.content.ContentUris.withAppendedId(collection, id).toString()
                songs.add(Song(id, it.getString(titleCol) ?: "Neznáma skladba",
                    it.getString(artistCol) ?: "Neznámy interpret", uri))
            }
        }
        renderSongs()
        nowPlaying.text = if (songs.isEmpty()) "Knižnica je prázdna – pridaj hudbu do telefónu." else "V knižnici je ${songs.size} skladieb. Vyber si, čo si vypočuješ."
    }

    private fun renderSongs() {
        list.removeAllViews()
        if (songs.isEmpty()) {
            list.addView(TextView(this).apply {
                text = "Zatiaľ sa nenašli žiadne hudobné súbory."
                textSize = 16f
                setTextColor(white)
                setPadding(8, 18, 8, 18)
            })
            return
        }
        songs.forEachIndexed { index, song ->
            val item = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(14, 12, 14, 12)
                setBackgroundColor(panel)
                isFocusable = true
                isClickable = true
                contentDescription = "Skladba ${song.title}, interpret ${song.artist}. Dvojitým ťuknutím prehráš."
                setOnClickListener { playSong(index) }
            }
            item.addView(TextView(this).apply {
                text = song.title
                textSize = 16f
                setTextColor(white)
            })
            item.addView(TextView(this).apply {
                text = song.artist
                textSize = 13f
                setTextColor(Color.LTGRAY)
            })
            val params = LinearLayout.LayoutParams(-1, -2).apply { setMargins(0, 0, 0, 8) }
            list.addView(item, params)
        }
    }

    private fun playSong(index: Int) {
        if (index !in songs.indices) return
        currentIndex = index
        val song = songs[index]
        player?.setMediaItem(MediaItem.fromUri(song.uri))
        player?.prepare()
        player?.play()
        nowPlaying.text = "Teraz hrá: ${song.title} – ${song.artist}"
        playPause.text = "Pozastaviť"
    }

    private fun togglePlayback() {
        val p = player ?: return
        if (currentIndex < 0 && songs.isNotEmpty()) {
            playSong(0)
        } else if (p.isPlaying) {
            p.pause()
            playPause.text = "Prehrať"
        } else {
            p.play()
            playPause.text = "Pozastaviť"
        }
    }

    private fun previousSong() {
        if (songs.isNotEmpty()) playSong(if (currentIndex <= 0) songs.lastIndex else currentIndex - 1)
    }

    private fun nextSong() {
        if (songs.isNotEmpty()) playSong(if (currentIndex >= songs.lastIndex) 0 else currentIndex + 1)
    }

    override fun onStart() {
        super.onStart()
        if (mediaObserver == null) {
            mediaObserver = object : ContentObserver(refreshHandler) {
                override fun onChange(selfChange: Boolean) {
                    refreshHandler.removeCallbacks(refreshTask)
                    refreshHandler.postDelayed(refreshTask, 700)
                }
            }
            contentResolver.registerContentObserver(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true, mediaObserver!!)
        }
        if (hasAudioPermission()) loadSongs()
    }

    override fun onStop() {
        mediaObserver?.let { contentResolver.unregisterContentObserver(it) }
        mediaObserver = null
        refreshHandler.removeCallbacks(refreshTask)
        super.onStop()
    }

    override fun onDestroy() {
        player?.release()
        player = null
        super.onDestroy()
    }
}
