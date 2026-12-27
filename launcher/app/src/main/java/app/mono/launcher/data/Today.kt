package app.mono.launcher.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.temporal.ChronoUnit

data class Session(val name: String, val minutes: Int, val strain: Double?)
data class Night(val date: LocalDate, val recovery: Int?, val sleepHours: Double?, val hrv: Int?, val restingHr: Int?)
data class Load(val date: LocalDate, val dayStrain: Double?, val sessions: List<Session>)
data class Race(val name: String, val place: String, val start: LocalDate, val end: LocalDate, val todayStep: String?)

/** Nährwerte eines Tages aus Yazio. null = Yazio liefert den Wert nicht. Wasser in ml, sonst g bzw. kcal. */
data class Macros(val kcal: Double?, val protein: Double?, val carbs: Double?, val fat: Double?, val water: Double?)
data class Food(val date: LocalDate, val logged: Boolean, val eaten: Macros, val goal: Macros)

/** Alles, was die „Heute“-Seite aus der privaten Brücke anzeigt. */
data class TodayInfo(
    val night: Night?,
    val load: Load?,
    val race: Race?,
    val dashboardUrl: String?,
    val defaultChecklist: List<String>,
    val error: String?,
    val food: Food? = null,
    val foodError: String? = null,
)

/** Liest die Antwort der Brücke. Fehlende Werte bleiben null, sie werden nie zu 0. */
fun parseToday(json: String, today: LocalDate): TodayInfo {
    val o = JSONObject(json)
    fun JSONObject.num(k: String): Double? = if (isNull(k)) null else optDouble(k).takeIf { it.isFinite() }
    fun JSONObject.text(k: String): String? = if (isNull(k)) null else optString(k).ifBlank { null }
    fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
    fun JSONObject.day(k: String): LocalDate? = runCatching { LocalDate.parse(getString(k)) }.getOrNull()

    val days = o.optJSONArray("days").objects().mapNotNull { d -> d.day("d")?.let { it to d } }.sortedBy { it.first }
    val night = days.lastOrNull { (_, d) -> d.num("rec") != null || d.num("sleep") != null }?.let { (date, d) ->
        Night(date, d.num("rec")?.toInt(), d.num("sleep"), d.num("hrv")?.toInt(), d.num("rhr")?.toInt())
    }
    val load = days.map { (date, d) ->
        Load(date, d.num("strain"), d.optJSONArray("workouts").objects().map {
            Session(it.text("name") ?: "Einheit", it.optInt("min"), it.num("strain"))
        })
    }.lastOrNull { it.sessions.isNotEmpty() }

    val race = o.optJSONArray("races").objects().mapNotNull { r ->
        val start = r.day("start") ?: return@mapNotNull null
        val end = r.day("end") ?: start
        if (end < today) return@mapNotNull null
        val steps = r.optJSONArray("steps")
        val step = (0 until (steps?.length() ?: 0)).mapNotNull { steps?.optJSONArray(it) }
            .firstOrNull { it.optString(0) == today.toString() }?.optString(1)?.ifBlank { null }
        Race(r.text("name") ?: "Wettkampf", r.text("place") ?: "", start, end, step)
    }.minByOrNull { it.start }

    fun macros(m: JSONObject?) = Macros(m?.num("kcal"), m?.num("protein"), m?.num("carbs"), m?.num("fat"), m?.num("water"))
    val food = o.optJSONObject("food")?.let { f ->
        f.day("d")?.let { Food(it, f.optBoolean("logged"), macros(f), macros(f.optJSONObject("goals"))) }
    }

    val check = o.optJSONArray("check")
    return TodayInfo(
        night, load, race,
        dashboardUrl = o.text("dash")?.takeIf { it.startsWith("https://") },
        defaultChecklist = (0 until (check?.length() ?: 0)).mapNotNull { check?.optString(it)?.ifBlank { null } },
        error = o.text("error"),
        food = food,
        foodError = o.text("foodError"),
    )
}

/** Fällt WHOOP oder Yazio aus, bleiben nur für diesen Teil die letzten echten Werte stehen. */
fun mergeToday(old: String?, new: String): String {
    val before = old?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return new
    val o = JSONObject(new)
    if (!o.isNull("error")) before.optJSONArray("days")?.let { o.put("days", it) }
    if (!o.isNull("foodError")) before.optJSONObject("food")?.let { o.put("food", it) }
    if (!o.isNull("weekError")) before.optJSONArray("week")?.let { o.put("week", it) }
    return o.toString()
}

/**
 * Macht aus dem kopierten Link (…/status, …/mcp oder …/app) die Abruf-Adresse, sonst null.
 * Nur https und nur mit langem geheimen Schlüssel im Pfad.
 */
fun bridgeUrl(text: String?): String? =
    Regex("""^(https://[a-z0-9.-]+/[0-9a-f]{40,})/(status|mcp|app)/?$""").find(text?.trim().orEmpty())?.let { it.groupValues[1] + "/app" }

fun daysUntil(date: LocalDate, today: LocalDate): Long = ChronoUnit.DAYS.between(today, date)

/** Tägliche Checkliste (nur auf dem Handy gespeichert) und zuletzt geladene Werte. */
class TodayStore(private val prefs: Prefs) {
    private val sp get() = prefs.raw
    private val lock = Mutex()

    /** Check-in und Journal. */
    val checkIn = CheckInStore(prefs)

    var items by mutableStateOf(readList("check_items") ?: emptyList())
        private set
    var connected by mutableStateOf(sp.contains("bridge_url"))
        private set
    var problem by mutableStateOf<String?>(null)
        private set
    private var json by mutableStateOf(sp.getString("today_json", null))
    private var doneDay by mutableStateOf(sp.getString("check_day", null))
    private var doneItems by mutableStateOf(readList("check_done")?.toSet() ?: emptySet())

    fun info(today: LocalDate): TodayInfo? = json?.let { runCatching { parseToday(it, today) }.getOrNull() }

    fun foodWeek(): Map<LocalDate, FoodDay> = json?.let { runCatching { parseWeek(it) }.getOrNull() }.orEmpty()
    fun workouts(): Map<LocalDate, List<String>> = json?.let { runCatching { parseWorkouts(it) }.getOrNull() }.orEmpty()

    /** Lebensmittel eines Tages, direkt über die Brücke. Wird nicht gespeichert. */
    suspend fun meals(day: LocalDate): List<Meal> =
        parseMeals(httpGet((sp.getString("bridge_url", null) ?: throw IllegalStateException("Nicht verbunden")) + "?day=$day"))

    /** Haken gelten nur für ihren Tag. Am nächsten Morgen ist die Liste wieder leer. */
    fun done(today: LocalDate): Set<String> = if (doneDay == today.toString()) doneItems else emptySet()

    fun toggle(item: String, today: LocalDate) {
        val d = done(today)
        doneItems = if (item in d) d - item else d + item
        doneDay = today.toString()
        sp.edit().putString("check_day", doneDay).putString("check_done", JSONArray(doneItems.toList()).toString()).apply()
    }

    fun add(text: String) {
        val t = text.trim().take(60)
        if (t.isNotEmpty() && t !in items) saveItems(items + t)
    }

    fun remove(item: String) = saveItems(items - item)

    private fun saveItems(list: List<String>) {
        items = list
        sp.edit().putString("check_items", JSONArray(list).toString()).apply()
    }

    fun connect(url: String) {
        disconnect()
        sp.edit().putString("bridge_url", url).apply()
        connected = true
    }

    fun disconnect() {
        sp.edit().remove("bridge_url").remove("today_json").remove("today_time").apply()
        connected = false; json = null; problem = null
    }

    /** Lädt neu, wenn die Werte älter als 15 Minuten sind. Offline bleiben die alten Werte stehen. */
    suspend fun refresh(force: Boolean = false) = lock.withLock {
        val url = sp.getString("bridge_url", null) ?: return@withLock
        val age = System.currentTimeMillis() - sp.getLong("today_time", 0)
        if (!force && json != null && age in 0 until 15 * 60_000L) return@withLock
        val result = runCatching { httpGet(url).also { parseToday(it, LocalDate.now()) } }
        // Während des Ladens getrennt oder neu verbunden: altes Ergebnis verwerfen.
        if (sp.getString("bridge_url", null) != url) return@withLock
        result.onSuccess { body ->
            val new = parseToday(body, LocalDate.now())
            problem = new.error
            val merged = mergeToday(json, body)
            json = merged
            sp.edit().putString("today_json", merged)
                .putLong("today_time", if (new.error == null && new.foodError == null) System.currentTimeMillis() else 0).apply()
            if (!sp.contains("check_items")) saveItems((new.defaultChecklist + items).distinct())
        }.onFailure {
            if (it is kotlinx.coroutines.CancellationException) throw it
            problem = if (it is IllegalStateException) it.message else "Keine Verbindung"
        }
        Unit
    }

    private fun readList(key: String): List<String>? = sp.getString(key, null)?.let { s ->
        runCatching { JSONArray(s).let { a -> (0 until a.length()).map(a::getString) } }.getOrNull()
    }
}
