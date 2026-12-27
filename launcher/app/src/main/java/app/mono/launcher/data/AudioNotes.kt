package app.mono.launcher.data

import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.File
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

private val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss")

/** Zeitpunkt aus dem Dateinamen, sonst null (z. B. halbfertige Aufnahme). */
fun audioTime(name: String): LocalDateTime? = runCatching { LocalDateTime.parse(name.substringBeforeLast('.'), STAMP) }.getOrNull()

/** Tägliche Sprachaufnahmen. Sie liegen nur im privaten Ordner der App, bis du sie teilst. */
class AudioNotes(private val context: Context) {
    private val dir = File(context.filesDir, "audio").apply { mkdirs() }
    private var recorder: MediaRecorder? = null
    private var player: MediaPlayer? = null
    private val draft = File(dir, "aufnahme.tmp")

    /** Neueste zuerst. */
    var files by mutableStateOf(list())
        private set
    /** Startzeit der laufenden Aufnahme (elapsedRealtime), sonst null. */
    var recordingSince by mutableStateOf<Long?>(null)
        private set
    var playing by mutableStateOf<File?>(null)
        private set

    private fun list() = dir.listFiles().orEmpty().filter { audioTime(it.name) != null }.sortedByDescending { it.name }

    fun start(): Boolean {
        stopPlaying()
        val r = MediaRecorder(context)
        return runCatching {
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            r.setAudioEncodingBitRate(96_000)
            r.setAudioSamplingRate(44_100)
            r.setOutputFile(draft)
            r.prepare(); r.start()
            recorder = r; recordingSince = SystemClock.elapsedRealtime()
        }.onFailure { r.release(); draft.delete() }.isSuccess
    }

    /** false, wenn nichts Brauchbares aufgenommen wurde (Android meldet das bei sehr kurzen Aufnahmen). */
    fun stop(): Boolean {
        val r = recorder ?: return false
        recorder = null; recordingSince = null
        val ok = runCatching { r.stop() }.isSuccess
        r.release()
        val saved = ok && draft.renameTo(File(dir, LocalDateTime.now().format(STAMP) + ".m4a"))
        if (!saved) draft.delete()
        files = list()
        return saved
    }

    /** Übernimmt eine Aufnahme aus einer anderen App. Blockiert, also im Hintergrund aufrufen. */
    fun copyIn(uri: Uri): Boolean = runCatching {
        val ext = when (context.contentResolver.getType(uri)) { "audio/mpeg" -> "mp3"; "audio/ogg" -> "ogg"; "audio/x-wav", "audio/wav" -> "wav"; else -> "m4a" }
        val target = File(dir, LocalDateTime.now().format(STAMP) + "." + ext)
        runCatching { context.contentResolver.openInputStream(uri)!!.use { i -> target.outputStream().use { i.copyTo(it) } } }
            .onFailure { target.delete() }.getOrThrow()
    }.isSuccess

    fun reload() { files = list() }

    fun togglePlay(file: File) {
        val same = playing == file
        stopPlaying()
        if (same) return
        val p = MediaPlayer()
        runCatching {
            p.setDataSource(file.path); p.setOnCompletionListener { stopPlaying() }
            p.prepare(); p.start()
            player = p; playing = file
        }.onFailure { p.release() }
    }

    fun stopPlaying() { player?.release(); player = null; playing = null }

    fun delete(file: File) { if (playing == file) stopPlaying(); file.delete(); files = list() }

    /** Beim Verlassen der Seite: Aufnahme sichern, Wiedergabe beenden. */
    fun close() { stop(); stopPlaying() }
}
