package app.mono.launcher.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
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

    return TodayInfo(
        night, load, race,
        dashboardUrl = o.text("dash")?.takeIf { it.startsWith("https://") },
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

/** Gemeinsame Checkliste von Mono und Dashboard: Punkte und die Haken eines Tages. */
data class SharedList(val items: List<String>, val done: Set<String>)

fun parseList(json: String, today: LocalDate): SharedList {
    fun JSONArray.strings() = (0 until length()).map(::getString)
    val o = JSONObject(json)
    return SharedList(o.getJSONArray("items").strings(), o.getJSONObject("done").optJSONArray(today.toString())?.strings()?.toSet() ?: emptySet())
}

/** Wendet Änderungen an, die der Server noch nicht kennt. */
fun SharedList.with(ops: List<JSONObject>, today: LocalDate): SharedList = ops.fold(this) { l, o ->
    val item = o.getString("item")
    when (o.getString("op")) {
        "add" -> if (item in l.items) l else l.copy(items = l.items + item)
        "remove" -> l.copy(items = l.items - item)
        else -> if (o.getString("day") != today.toString()) l else l.copy(done = if (o.getBoolean("on")) l.done + item else l.done - item)
    }
}

/** Erster Abgleich: eigene Punkte und heutige Haken mitbringen. at = 1 heißt: nichts Neueres überschreiben. */
fun seedOps(l: SharedList, today: LocalDate): List<JSONObject> =
    listOf(JSONObject().put("op", "seed").put("items", JSONArray(l.items))) + l.done.map { checkOp(it, true, today, 1) }

private fun checkOp(item: String, on: Boolean, day: LocalDate, at: Long) =
    JSONObject().put("op", "check").put("day", day.toString()).put("item", item).put("on", on).put("at", at)

/** Tägliche Checkliste, über die private Brücke mit dem Dashboard abgeglichen, und zuletzt geladene Werte. */
class TodayStore(private val prefs: Prefs) {
    private val sp get() = prefs.raw
    private val lock = Mutex()
    private val listLock = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    /** Check-in und Journal. */
    val checkIn = CheckInStore(prefs)

    var items by mutableStateOf(readList("check_items") ?: emptyList())
        private set
    var connected by mutableStateOf(sp.contains("bridge_url"))
        private set
    var problem by mutableStateOf<String?>(null)
        private set
    /** Änderungen an der Checkliste, die noch nicht angekommen sind. */
    var waiting by mutableStateOf(sp.contains("check_queue"))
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
        saveDone(if (item in d) d - item else d + item, today)
        push(checkOp(item, item !in d, today, System.currentTimeMillis()))
    }

    private fun saveDone(set: Set<String>, today: LocalDate) {
        doneItems = set
        doneDay = today.toString()
        sp.edit().putString("check_day", doneDay).putString("check_done", JSONArray(set.toList()).toString()).apply()
    }

    fun add(text: String) {
        val t = text.trim().take(60)
        if (t.isEmpty() || t in items) return
        saveItems(items + t)
        push(JSONObject().put("op", "add").put("item", t).put("at", System.currentTimeMillis()))
    }

    fun remove(item: String) {
        saveItems(items - item)
        push(JSONObject().put("op", "remove").put("item", item).put("at", System.currentTimeMillis()))
    }

    private fun queue(): List<JSONObject> = sp.getString("check_queue", null)
        ?.let { s -> runCatching { JSONArray(s).let { a -> (0 until a.length()).map(a::getJSONObject) } }.getOrNull() }.orEmpty()

    private fun saveQueue(ops: List<JSONObject>) {
        waiting = ops.isNotEmpty()
        sp.edit().apply { if (ops.isEmpty()) remove("check_queue") else putString("check_queue", JSONArray(ops).toString()) }.apply()
    }

    /** Erst merken, dann senden: Ohne Netz geht die Änderung beim nächsten Abgleich raus. */
    private fun push(op: JSONObject) {
        if (!connected) return
        saveQueue((queue() + op).takeLast(150))
        scope.launch { if (waiting) sync() }
    }

    /** Gleicht die Checkliste mit der Brücke ab. Klappt das nicht, bleibt der Stand auf dem Handy. */
    suspend fun sync() = listLock.withLock {
        val url = sp.getString("bridge_url", null) ?: return@withLock
        val sent = queue()
        val now = LocalDate.now()
        val ops = if (sp.getBoolean("check_shared", false)) sent else seedOps(SharedList(items, done(now)), now) + sent
        val body = JSONObject().put("ops", JSONArray(ops)).toString()
        val result = runCatching { httpPost(url.removeSuffix("/app") + "/list", body).also { parseList(it, now) } }
        if (sp.getString("bridge_url", null) != url) return@withLock
        result.onSuccess {
            val today = LocalDate.now()
            val rest = queue().let { q -> val old = sent.map(JSONObject::toString).toSet(); q.filter { it.toString() !in old } }
            val list = parseList(it, today).with(rest, today)
            saveQueue(rest)
            saveItems(list.items)
            saveDone(list.done, today)
            sp.edit().putBoolean("check_shared", true).apply()
        }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
        Unit
    }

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
        sp.edit().remove("bridge_url").remove("today_json").remove("today_time").remove("check_queue").remove("check_shared").apply()
        connected = false; waiting = false; json = null; problem = null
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
