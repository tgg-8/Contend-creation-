package app.mono.launcher.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import java.util.Locale

/** Was jeden Tag im Journal stehen soll. key = Name in der Antwort des Journal-Skripts. */
enum class Entry(val key: String, val label: String) {
    FOOD("essen", "Essen"),
    TRAINING("training", "Training"),
    WEIGHT("gewicht", "Gewicht"),
    NOTES("gedanken", "Gedanken"),
}

/** Was der Coach einmal pro Woche braucht. */
enum class WeekTask(val key: String, val label: String) {
    PHOTOS("bilder", "Formbilder: vorne, hinten, links, rechts"),
    FOOD("essen", "Essensbilder der Woche"),
    SHEET("mappe", "Arbeitsmappe ausgefüllt"),
    SENT("gesendet", "Per WhatsApp an den Coach geschickt"),
}

data class FoodDay(val date: LocalDate, val logged: Boolean, val eaten: Macros)
data class MealItem(val name: String, val amount: String, val eaten: Macros)
data class Meal(val name: String, val items: List<MealItem>)

/** Check-in: Donnerstag bis Samstag 23:59. */
data class CheckInWindow(val from: LocalDate, val to: LocalDate, val open: Boolean)

fun checkInWindow(today: LocalDate): CheckInWindow {
    val sat = today.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY))
    return CheckInWindow(sat.minusDays(2), sat, today >= sat.minusDays(2))
}

/** Die letzten 7 Tage bis heute, ältester zuerst. */
fun lastWeek(today: LocalDate): List<LocalDate> = (6L downTo 0L).map(today::minusDays)

private fun JSONObject.number(k: String): Double? = if (isNull(k)) null else optDouble(k).takeIf { it.isFinite() }
private fun JSONObject.string(k: String): String? = if (isNull(k)) null else optString(k).ifBlank { null }
private fun JSONObject.date(k: String): LocalDate? = runCatching { LocalDate.parse(getString(k)) }.getOrNull()
private fun JSONArray?.items(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
private fun JSONObject.macros() = Macros(number("kcal"), number("protein"), number("carbs"), number("fat"), null)

/** Essen je Tag aus der Brücke. Fehlt ein Tag, ist er unbekannt und nicht etwa leer. */
fun parseWeek(json: String): Map<LocalDate, FoodDay> = JSONObject(json).optJSONArray("week").items()
    .mapNotNull { d -> d.date("d")?.let { FoodDay(it, d.optBoolean("logged"), d.macros()) } }.associateBy { it.date }

/** Trainings je Tag laut WHOOP. */
fun parseWorkouts(json: String): Map<LocalDate, List<String>> = JSONObject(json).optJSONArray("days").items()
    .mapNotNull { d -> d.date("d")?.let { it to d.optJSONArray("workouts").items().map { w -> "${w.string("name") ?: "Einheit"}, ${w.optInt("min")} min" } } }.toMap()

private val MEAL_NAMES = listOf("breakfast" to "Frühstück", "lunch" to "Mittagessen", "dinner" to "Abendessen", "snack" to "Snacks")

/** Einzelne Lebensmittel eines Tages. Leere Mahlzeiten fallen weg. */
fun parseMeals(json: String): List<Meal> {
    val o = JSONObject(json)
    o.string("error")?.let { throw IllegalStateException(it) }
    val meals = o.optJSONArray("meals").items().associateBy { it.optString("meal") }
    return MEAL_NAMES.mapNotNull { (key, name) ->
        val items = meals[key]?.optJSONArray("entries").items().map { e ->
            val unit = when (e.string("unit")) { "portion" -> "Portion"; null -> ""; else -> e.optString("unit") }
            val amount = e.number("amount")?.let { a -> (if (a % 1.0 == 0.0) "%.0f" else "%.1f").format(Locale.GERMAN, a) + " " + unit }
            MealItem(e.string("name") ?: "Ohne Namen", amount?.trim().orEmpty(), e.macros())
        }
        if (items.isEmpty()) null else Meal(name, items)
    }
}

/** Antwort des Journal-Skripts: welche Felder je Tag ausgefüllt sind, ohne die Werte selbst. */
fun parseJournal(json: String): Map<LocalDate, Set<String>> {
    val days = JSONObject(json).optJSONArray("days") ?: throw IllegalStateException("Journal antwortet gerade nicht")
    return days.items().mapNotNull { d ->
        val filled = d.optJSONArray("filled")
        d.date("d")?.let { it to (0 until (filled?.length() ?: 0)).map { i -> filled!!.optString(i) }.toSet() }
    }.toMap()
}

/** Nur der Web-App-Link eines Google-Skripts mit langem Schlüssel. */
fun journalUrl(text: String?): String? =
    text?.trim()?.takeIf { Regex("""^https://script\.google\.com/macros/s/[\w-]{20,}/exec\?k=[0-9a-f]{40,}$""").matches(it) }

fun tick(day: LocalDate, entry: Entry) = "$day/${entry.key}"
fun tick(window: CheckInWindow, task: WeekTask) = "woche-${window.to}/${task.key}"

/** Offene Einträge eines Tages: weder abgehakt noch im Journal gefunden. */
fun openEntries(day: LocalDate, ticks: Set<String>, journal: Map<LocalDate, Set<String>>?): List<Entry> =
    Entry.entries.filter { tick(day, it) !in ticks && it.key !in journal?.get(day).orEmpty() }

/** Sobald das Journal neu gelesen ist, entscheidet es allein über die Tage, die es kennt. */
fun dropTicks(ticks: Set<String>, days: Set<LocalDate>): Set<String> = ticks.filterNot { t -> days.any { t.startsWith("$it/") } }.toSet()

fun dayName(day: LocalDate, today: LocalDate): String = when (day) {
    today -> "Heute"
    today.minusDays(1) -> "Gestern"
    else -> DateTimeFormatter.ofPattern("EEEE", Locale.GERMAN).format(day)
}

/** Text für Claude: was noch offen ist. Enthält keine Messwerte. */
fun checkInText(today: LocalDate, open: Map<LocalDate, List<Entry>>, tasks: List<WeekTask>): String {
    val f = DateTimeFormatter.ofPattern("EE d.M.", Locale.GERMAN)
    val gaps = open.filterValues { it.isNotEmpty() }.toSortedMap().map { (d, e) -> "- ${f.format(d)}: ${e.joinToString { it.label }}" }
    return listOf("Hilf mir bei meinem wöchentlichen Check-in (${f.format(today.minusDays(6))} bis ${f.format(today)}).",
        "", "Im Journal noch offen:").plus(gaps.ifEmpty { listOf("- nichts") })
        .plus(listOf("", "Für den Coach noch offen:")).plus(tasks.map { "- ${it.label}" }.ifEmpty { listOf("- nichts") })
        .plus(listOf("", "Geh die Punkte einzeln mit mir durch. Trag nichts ein, ohne mich vorher zu fragen.")).joinToString("\n")
}

/** GET mit kurzer Fehlermeldung. Weiterleitungen nur für Google-Skripte, die ihre Antwort so ausliefern. */
suspend fun httpGet(url: String, redirects: Boolean = false): String = http(url, redirects, null)
suspend fun httpPost(url: String, json: String): String = http(url, false, json)

private suspend fun http(url: String, redirects: Boolean, json: String?): String = withContext(Dispatchers.IO) {
    val c = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10_000; readTimeout = 20_000; instanceFollowRedirects = redirects
    }
    try {
        if (json != null) {
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(json.toByteArray()) }
        }
        if (c.responseCode == 404) throw IllegalStateException("Adresse stimmt nicht")
        if (c.responseCode != 200) throw IllegalStateException("Server antwortet gerade nicht")
        c.inputStream.bufferedReader().use { it.readText() }
    } finally { c.disconnect() }
}

/** Haken des Check-ins und Stand des Journals. Bleibt nur auf dem Handy. */
class CheckInStore(private val prefs: Prefs) {
    private val sp get() = prefs.raw
    private val lock = Mutex()

    var ticks by mutableStateOf(sp.getStringSet("checkin_ticks", null)?.toSet() ?: emptySet())
        private set
    var connected by mutableStateOf(sp.contains("journal_url"))
        private set
    var problem by mutableStateOf<String?>(null)
        private set
    var journal by mutableStateOf(sp.getString("journal_json", null)?.let { runCatching { parseJournal(it) }.getOrNull() })
        private set

    fun open(day: LocalDate): List<Entry> = openEntries(day, ticks, journal)
    fun open(window: CheckInWindow): List<WeekTask> = WeekTask.entries.filter { tick(window, it) !in ticks }

    fun toggle(key: String, today: LocalDate) {
        // Haken, die älter als drei Wochen sind, braucht niemand mehr.
        val old = today.minusDays(21)
        val keep = ticks.filter { t -> runCatching { LocalDate.parse(t.removePrefix("woche-").substringBefore('/')) >= old }.getOrDefault(false) }.toSet()
        saveTicks(if (key in ticks) keep - key else keep + key)
    }

    private fun saveTicks(set: Set<String>) {
        ticks = set
        sp.edit().putStringSet("checkin_ticks", set).apply()
    }

    fun connect(url: String) {
        disconnect()
        sp.edit().putString("journal_url", url).apply()
        connected = true
    }

    fun disconnect() {
        sp.edit().remove("journal_url").remove("journal_json").remove("journal_time").apply()
        connected = false; journal = null; problem = null
    }

    /** Höchstens alle 5 Minuten. Offline bleibt der letzte Stand stehen. */
    suspend fun refresh(force: Boolean = false) = lock.withLock {
        val url = sp.getString("journal_url", null) ?: return@withLock
        val age = System.currentTimeMillis() - sp.getLong("journal_time", 0)
        if (!force && journal != null && age in 0 until 5 * 60_000L) return@withLock
        // Haken, die während des Ladens gesetzt werden, bleiben stehen.
        val before = ticks
        val result = runCatching { httpGet(url, redirects = true).let { it to parseJournal(it) } }
        if (sp.getString("journal_url", null) != url) return@withLock
        result.onSuccess { (body, days) ->
            journal = days; problem = null
            saveTicks(dropTicks(before, days.keys) + (ticks - before))
            sp.edit().putString("journal_json", body).putLong("journal_time", System.currentTimeMillis()).apply()
        }.onFailure {
            if (it is kotlinx.coroutines.CancellationException) throw it
            problem = if (it is IllegalStateException) it.message else "Journal gerade nicht erreichbar"
        }
        Unit
    }
}
