package app.mono.launcher.ui

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.mono.launcher.data.AudioNotes
import app.mono.launcher.data.CheckInWindow
import app.mono.launcher.data.Entry
import app.mono.launcher.data.FoodDay
import app.mono.launcher.data.Meal
import app.mono.launcher.data.TodayStore
import app.mono.launcher.data.WeekTask
import app.mono.launcher.data.audioTime
import app.mono.launcher.data.checkInText
import app.mono.launcher.data.checkInWindow
import app.mono.launcher.data.dayName
import app.mono.launcher.data.lastWeek
import app.mono.launcher.data.tick
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun short(d: LocalDate) = DateTimeFormatter.ofPattern("d.M.", Locale.GERMAN).format(d)
private fun toast(context: Context, text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

/** „Journal ✓“ oder „Journal: 2 offen“ für den Startbildschirm. */
fun journalHint(open: Int) = if (open == 0) "Journal ✓" else "Journal: $open offen"

/** Was an einem Punkt noch fehlt, in einem Satz. Yazio und WHOOP geben nur Hinweise, abhaken musst du selbst. */
fun entryLine(entry: Entry, done: Boolean, food: FoodDay?, workouts: List<String>): String = when {
    done -> entry.label
    entry == Entry.FOOD && food?.logged == false -> "Noch kein Essen getrackt"
    entry == Entry.FOOD && food != null -> "Essen ins Journal: ${food.eaten.kcal?.let { ofGoal(it, null, "kcal") } ?: "getrackt"}"
    entry == Entry.TRAINING && workouts.isNotEmpty() -> "Training eintragen: ${workouts.joinToString()}"
    else -> "${entry.label} noch nicht eingetragen"
}

fun windowLine(w: CheckInWindow): String =
    if (w.open) "Offen bis Samstag, ${short(w.to)}, 23:59 Uhr" else "Nächster Check-in: Donnerstag, ${short(w.from)}, bis Samstag, ${short(w.to)}"

/** Ganz unten auf der „Heute“-Seite: fehlende Einträge, Unterlagen für den Coach und Sprachaufnahmen. */
@Composable
fun CheckInBlock(store: TodayStore, today: LocalDate) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val checkIn = store.checkIn
    val window = checkInWindow(today)
    val week = lastWeek(today)
    val food = remember(store.foodWeek()) { store.foodWeek() }
    val workouts = remember(store.workouts()) { store.workouts() }
    var expanded by remember { mutableStateOf<LocalDate?>(today) }
    val meals = remember { mutableStateMapOf<LocalDate, List<Meal>>() }
    var busy by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(checkIn.connected) { checkIn.refresh() }

    /** Lädt die Mahlzeiten eines Tages einmal. null = hat nicht geklappt. */
    suspend fun load(day: LocalDate): List<Meal>? = meals[day] ?: try {
        store.meals(day).also { meals[day] = it }
    } catch (e: CancellationException) { throw e } catch (e: Exception) { null }

    fun shareFood(days: List<LocalDate>) {
        if (busy != null) return
        scope.launch {
            try {
                val images = days.mapIndexedNotNull { i, day ->
                    busy = "Bild ${i + 1} von ${days.size}"
                    load(day)?.takeIf { it.isNotEmpty() }?.let { m -> withContext(Dispatchers.Default) { day to drawFoodImage(day, food[day], m) } }
                }
                if (images.isEmpty()) toast(context, "Yazio antwortet gerade nicht")
                else {
                    val files = withContext(Dispatchers.IO) { saveFoodImages(context, images) }
                    if (images.size < days.size) toast(context, "${days.size - images.size} Tag(e) konnten nicht geladen werden")
                    shareFiles(context, files, "image/png")
                }
            } finally { busy = null }
        }
    }

    Section("Check-in")
    T(windowLine(window), size = 18.sp)
    if (!checkIn.connected) T("Dein Journal ist nicht verbunden. Mono weiß nur, was du hier abhakst.", size = 16.sp, alpha = 0.6f)
    checkIn.problem?.let { T(it, size = 16.sp, alpha = 0.6f) }

    Spacer(Modifier.height(12.dp))
    week.forEach { day ->
        val open = checkIn.open(day)
        Row(Modifier.fillMaxWidth().heightIn(min = 40.dp).tap { expanded = if (expanded == day) null else day }, verticalAlignment = Alignment.CenterVertically) {
            T("${dayName(day, today)}, ${short(day)}", size = 18.sp, alpha = if (open.isEmpty()) 0.45f else 1f, maxLines = 1, modifier = Modifier.weight(1f))
            T(if (open.isEmpty()) "✓" else "${open.size} offen", size = 16.sp, alpha = 0.6f, maxLines = 1)
        }
        if (expanded == day) {
            Entry.entries.forEach { e ->
                val done = e !in open
                CheckRow(entryLine(e, done, food[day], workouts[day].orEmpty()), done) { checkIn.toggle(tick(day, e), today) }
            }
            if (food[day]?.logged == true) {
                meals[day]?.forEach { meal ->
                    T(meal.name, size = 16.sp, alpha = 0.6f, modifier = Modifier.padding(top = 8.dp))
                    meal.items.forEach { item ->
                        T(item.name + if (item.amount.isEmpty()) "" else ", ${item.amount}", size = 16.sp, maxLines = 1)
                        T(macroLine(item.eaten), size = 14.sp, alpha = 0.6f, maxLines = 1)
                    }
                }
                if (meals[day] == null) Action(if (busy == "essen") "Lädt" else "Essen ansehen", enabled = busy == null) {
                    scope.launch { busy = "essen"; try { if (load(day) == null) toast(context, "Yazio antwortet gerade nicht") } finally { busy = null } }
                }
                Action("Essen als Bild teilen", enabled = busy == null) { shareFood(listOf(day)) }
            }
            Spacer(Modifier.height(8.dp))
        }
    }

    Section("Für den Coach")
    WeekTask.entries.forEach { task ->
        val key = tick(window, task)
        CheckRow(task.label, key in checkIn.ticks) { checkIn.toggle(key, today) }
    }
    val tracked = week.filter { food[it]?.logged == true }
    if (tracked.isNotEmpty()) Action(busy?.takeIf { it != "essen" } ?: "Essensbilder teilen (${tracked.size} Tage)", enabled = busy == null) { shareFood(tracked) }
    Action("Yazio öffnen") {
        val app = context.packageManager.getLaunchIntentForPackage("com.yazio.android")
        if (app != null) context.startActivity(app) else toast(context, "Yazio ist nicht installiert")
    }
    Action("Mit Claude durchgehen") { askClaude(context, checkInText(today, week.associateWith(checkIn::open), checkIn.open(window))) }

    AudioSection(today)
}

@Composable
private fun Action(text: String, enabled: Boolean = true, onClick: () -> Unit) =
    T(text, size = 18.sp, alpha = if (enabled) 1f else 0.4f, maxLines = 1, modifier = Modifier.padding(vertical = 8.dp).tap { if (enabled) onClick() })

/** Tägliche Sprachaufnahme: aufnehmen oder vorhandene Datei übernehmen, anhören, teilen, löschen. */
@Composable
private fun AudioSection(today: LocalDate) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val audio = remember { AudioNotes(context.applicationContext) }
    // Im Hintergrund nimmt Android nur Stille auf, deshalb dort sichern und aufhören.
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_STOP) audio.close() }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer); audio.close() }
    }
    // Während der Aufnahme darf der Bildschirm nicht ausgehen.
    val view = LocalView.current
    val recording = audio.recordingSince != null
    DisposableEffect(recording) { view.keepScreenOn = recording; onDispose { view.keepScreenOn = false } }
    var deleting by remember { mutableStateOf<File?>(null) }

    fun record() { if (!audio.start()) toast(context, "Das Mikrofon ist gerade nicht verfügbar") }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) record() else toast(context, "Erlaube Mono das Mikrofon in den App-Einstellungen von Android")
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) scope.launch {
            val ok = withContext(Dispatchers.IO) { audio.copyIn(uri) }
            audio.reload()
            toast(context, if (ok) "Audio übernommen" else "Diese Datei ließ sich nicht lesen")
        }
    }

    Section("Audio")
    val recordedToday = audio.files.any { audioTime(it.name)?.toLocalDate() == today }
    T(if (recordedToday) "Für heute ist ein Audio da." else "Für heute fehlt noch dein Audio.", size = 18.sp)
    T("Bleibt auf dem Handy, bis du es teilst. Dein Coach möchte Sprachnachrichten nur, wenn er danach fragt.", size = 14.sp, alpha = 0.6f)
    val since = audio.recordingSince
    val seconds by produceState(0L, since) {
        value = 0
        while (since != null) { value = (SystemClock.elapsedRealtime() - since) / 1000; delay(250) }
    }
    if (since != null) Action("Stopp und speichern  %d:%02d".format(seconds / 60, seconds % 60)) {
        if (!audio.stop()) toast(context, "Die Aufnahme war zu kurz")
    } else {
        Action("Aufnehmen") {
            if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) record()
            else permission.launch(Manifest.permission.RECORD_AUDIO)
        }
        Action("Audiodatei auswählen") {
            try { picker.launch("audio/*") } catch (e: ActivityNotFoundException) { toast(context, "Keine Dateiauswahl gefunden") }
        }
    }
    audio.files.take(7).forEach { file ->
        val time = audioTime(file.name) ?: return@forEach
        Row(Modifier.fillMaxWidth().heightIn(min = 40.dp), verticalAlignment = Alignment.CenterVertically) {
            if (deleting == file) {
                T("Löschen?", size = 18.sp, modifier = Modifier.weight(1f))
                T("Ja", size = 18.sp, modifier = Modifier.tap { audio.delete(file); deleting = null }.padding(8.dp))
                T("Nein", size = 18.sp, alpha = 0.6f, modifier = Modifier.tap { deleting = null }.padding(8.dp))
            } else {
                T(DateTimeFormatter.ofPattern("EE d.M. HH:mm", Locale.GERMAN).format(time), size = 18.sp, maxLines = 1,
                    modifier = Modifier.weight(1f).tap(onLongClick = { deleting = file }) { audio.togglePlay(file) })
                T(if (audio.playing == file) "Stopp" else "Hören", size = 16.sp, modifier = Modifier.tap { audio.togglePlay(file) }.padding(8.dp))
                T("Teilen", size = 16.sp, modifier = Modifier.tap { shareFiles(context, listOf(file), "audio/*") }.padding(8.dp))
            }
        }
    }
    if (audio.files.isNotEmpty()) T("Lange drücken zum Löschen", size = 14.sp, alpha = 0.5f)
}

/** Öffnet den Teilen-Dialog von Android. Verschickt wird erst, wenn du dort selbst etwas auswählst. */
private fun shareFiles(context: Context, files: List<File>, type: String) {
    val uris = ArrayList(files.map { FileProvider.getUriForFile(context, context.packageName + ".files", it) })
    val send = (if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
    else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)).apply {
        this.type = type
        clipData = ClipData.newRawUri(null, uris[0]).apply { uris.drop(1).forEach { addItem(ClipData.Item(it)) } }
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    runCatching { context.startActivity(Intent.createChooser(send, null)) }.onFailure { toast(context, "Teilen hat nicht geklappt") }
}

/** Übergibt den Text an die Claude-App. Ist sie nicht da, kommt der normale Teilen-Dialog. */
private fun askClaude(context: Context, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    try { context.startActivity(Intent(send).setPackage("com.anthropic.claude")) }
    catch (e: ActivityNotFoundException) { context.startActivity(Intent.createChooser(send, null)) }
}
