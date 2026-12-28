package app.mono.launcher.ui

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.mono.launcher.data.Food
import app.mono.launcher.data.Race
import app.mono.launcher.data.TodayStore
import app.mono.launcher.data.daysUntil
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Eine Zeile der Checkliste: ○ offen, ● erledigt. */
@Composable
fun CheckRow(text: String, done: Boolean, minHeight: Dp = 40.dp, onLongClick: (() -> Unit)? = null, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = minHeight)
            .semantics { role = Role.Checkbox; stateDescription = if (done) "erledigt" else "offen" }
            .tap(onLongClick = onLongClick, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        T(if (done) "●" else "○", size = 18.sp, alpha = if (done) 0.45f else 1f)
        Spacer(Modifier.width(14.dp))
        T(text, size = 18.sp, alpha = if (done) 0.45f else 1f, maxLines = 1)
    }
}

/**
 * Checkliste auf dem Startbildschirm. Zeigt nur so viele Punkte, wie zwischen Kopf und Favoriten passen,
 * offene zuerst. Die Reihenfolge bleibt beim Abhaken stehen und wird erst beim nächsten Öffnen neu sortiert.
 */
@Composable
fun HomeChecklist(store: TodayStore, today: LocalDate, refreshTick: Int, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val items = store.items
    val done = store.done(today)
    val order = remember(items, today, refreshTick) { val d = store.done(today); items.sortedBy { it in d } }
    BoxWithConstraints(modifier, contentAlignment = Alignment.BottomStart) {
        if (maxHeight < 40.dp) return@BoxWithConstraints
        if (items.isEmpty()) {
            T("Checkliste einrichten", size = 18.sp, alpha = 0.6f, maxLines = 1, modifier = Modifier.padding(vertical = 8.dp).tap(onClick = onOpen))
            return@BoxWithConstraints
        }
        // Zeilen rücken bis 30 dp zusammen, damit möglichst alle Punkte sichtbar sind.
        val space = maxHeight - 36.dp
        val row = (space / items.size).coerceIn(30.dp, 40.dp)
        val fits = (space / row + 0.01f).toInt().coerceIn(0, items.size)
        val hidden = items.size - fits
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth().height(36.dp).tap(onClick = onOpen), verticalAlignment = Alignment.CenterVertically) {
                T("Heute ${items.count { it in done }}/${items.size}" + if (hidden > 0) "  +$hidden weitere" else "", size = 16.sp, alpha = 0.6f, maxLines = 1)
            }
            order.take(fits).forEach { item -> CheckRow(item, item in done, minHeight = row) { store.toggle(item, today) } }
        }
    }
}

/** „Heute“-Seite: Checkliste, Essen, WHOOP, nächster Wettkampf und ganz unten der Check-in. Wischen nach rechts oder Zurück schließt sie. */
@Composable
fun TodayScreen(store: TodayStore, refreshTick: Int, onClose: () -> Unit, onOpenSettings: () -> Unit, jumpToCheckIn: Boolean = false) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val close by rememberUpdatedState(onClose)
    val threshold = with(LocalDensity.current) { 64.dp.toPx() }
    val today by produceState(LocalDate.now(), refreshTick) {
        while (true) { value = LocalDate.now(); delay(30_000) }
    }
    val info = remember(today, store.info(today)) { store.info(today) }
    val done = store.done(today)
    var draft by rememberSaveable { mutableStateOf("") }
    var removing by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    val scroll = rememberScrollState()
    var checkInTop by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { if (jumpToCheckIn) { delay(250); scroll.animateScrollTo(checkInTop) } }

    BackHandler { if (removing != null) removing = null else onClose() }
    LaunchedEffect(refreshTick, store.connected) { store.sync() }
    LaunchedEffect(refreshTick, store.connected) { loading = true; try { store.refresh() } finally { loading = false } }

    Box(
        Modifier.fillMaxSize().background(Color.Black).pointerInput(Unit) {
            var dx = 0f
            detectHorizontalDragGestures(
                onDragStart = { dx = 0f },
                onDragEnd = { if (dx > threshold) close() },
                onHorizontalDrag = { change, amount -> dx += amount; change.consume() },
            )
        }
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .imePadding()
                .verticalScroll(scroll)
                .padding(horizontal = 32.dp)
        ) {
            Spacer(Modifier.height(32.dp))
            T("Heute", size = 32.sp)
            if (store.items.isNotEmpty()) {
                val n = store.items.count { it in done }
                Spacer(Modifier.height(8.dp))
                T(Fmt.bar(n.toFloat() / store.items.size), size = 16.sp, mono = true, maxLines = 1)
                T("$n von ${store.items.size} erledigt" + if (store.waiting) ", noch nicht abgeglichen" else "", size = 16.sp, alpha = 0.6f)
            }

            Spacer(Modifier.height(16.dp))
            store.items.forEach { item ->
                if (removing == item) {
                    Row(Modifier.fillMaxWidth().heightIn(min = 40.dp), verticalAlignment = Alignment.CenterVertically) {
                        T("$item entfernen?", size = 18.sp, maxLines = 1, modifier = Modifier.weight(1f))
                        T("Ja", size = 18.sp, modifier = Modifier.tap { store.remove(item); removing = null }.padding(horizontal = 14.dp, vertical = 8.dp))
                        T("Nein", size = 18.sp, alpha = 0.6f, modifier = Modifier.tap { removing = null }.padding(start = 8.dp, top = 8.dp, bottom = 8.dp))
                    }
                } else CheckRow(item, item in done, onLongClick = { removing = item }) { store.toggle(item, today) }
            }
            fun addDraft() { store.add(draft); draft = "" }
            BasicTextField(
                value = draft,
                onValueChange = { draft = it.take(60) },
                singleLine = true,
                textStyle = TextStyle(color = Color.White, fontSize = 18.sp),
                cursorBrush = SolidColor(Color.White),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { addDraft() }),
                modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                decorationBox = { inner -> Box { if (draft.isEmpty()) T("+ Punkt hinzufügen", size = 18.sp, alpha = 0.5f); inner() } },
            )

            if (!store.connected) {
                Section("WHOOP")
                T("Noch nicht verbunden. Zu den Einstellungen", size = 18.sp, modifier = Modifier.padding(vertical = 8.dp).tap(onClick = onOpenSettings))
            } else {
                info?.race?.let { RaceBlock(it, today) }
                if (info?.food != null || info?.foodError != null) FoodBlock(info.food, info.foodError, today)
                Section("WHOOP" + when { loading -> " · lädt"; store.problem != null -> " · ${store.problem}"; else -> "" })
                val night = info?.night
                if (night == null) T(if (loading) "Werte kommen gleich." else "Noch keine Werte.", size = 18.sp)
                else {
                    T(if (night.date == today) "Letzte Nacht" else "Nacht zum ${short(night.date)}, neuere fehlt noch", size = 16.sp, alpha = 0.6f)
                    night.recovery?.let {
                        T("Recovery $it%", size = 24.sp)
                        T(Fmt.bar(it / 100f), size = 16.sp, mono = true, maxLines = 1)
                        Spacer(Modifier.height(8.dp))
                    }
                    T(listOfNotNull(
                        night.sleepHours?.let { "${dec(it)} h Schlaf" },
                        night.hrv?.let { "HRV $it" },
                        night.restingHr?.let { "Puls $it" },
                    ).joinToString("  "), size = 18.sp)
                }
                info?.load?.let { load ->
                    Section("Belastung " + when (load.date) { today -> "heute"; today.minusDays(1) -> "gestern"; else -> "am ${short(load.date)}" })
                    load.dayStrain?.let { T("Ganzer Tag ${dec(it)} von 21", size = 18.sp) }
                    load.sessions.forEach { s ->
                        Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                            T("${s.name}, ${s.minutes} min", size = 18.sp, maxLines = 1, modifier = Modifier.weight(1f))
                            T(s.strain?.let(::dec) ?: "–", size = 18.sp)
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
                T("Werte neu laden", size = 18.sp, alpha = if (loading) 0.4f else 1f, modifier = Modifier.padding(vertical = 10.dp).tap {
                    if (!loading) scope.launch { loading = true; try { store.sync(); store.refresh(force = true) } finally { loading = false } }
                })
                info?.dashboardUrl?.let { url ->
                    T("Ganzes Dashboard öffnen", size = 18.sp, modifier = Modifier.padding(vertical = 10.dp).tap {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                            .onFailure { Toast.makeText(context, "Kein Browser gefunden", Toast.LENGTH_SHORT).show() }
                    })
                }
            }
            Spacer(Modifier.onGloballyPositioned { checkInTop = it.positionInParent().y.toInt() })
            CheckInBlock(store, today)
            Spacer(Modifier.height(48.dp))
        }
    }
}

@Composable
private fun RaceBlock(race: Race, today: LocalDate) {
    Section("Nächster Wettkampf")
    val n = daysUntil(race.start, today)
    T(race.name + when { n <= 0 -> " läuft"; n == 1L -> " morgen"; else -> " in $n Tagen" }, size = 24.sp)
    T(listOf(if (race.start == race.end) short(race.start) else "${short(race.start)} bis ${short(race.end)}", race.place).filter { it.isNotEmpty() }.joinToString(", "), size = 16.sp, alpha = 0.6f)
    race.todayStep?.let { Spacer(Modifier.height(6.dp)); T("Heute: $it", size = 18.sp) }
}

/** Ernährung aus Yazio: Protein groß mit Balken, der Rest kompakt. */
@Composable
private fun FoodBlock(food: Food?, problem: String?, today: LocalDate) {
    val day = when (food?.date) { null, today -> "heute"; today.minusDays(1) -> "gestern"; else -> "am ${short(food.date)}" }
    Section("Ernährung $day" + (problem?.let { " · $it" } ?: ""))
    if (food == null) { T("Noch keine Werte.", size = 18.sp); return }
    if (!food.logged) T("Noch kein Essen eingetragen", size = 18.sp)
    val e = food.eaten
    val g = food.goal
    if (food.logged) e.protein?.let { p ->
        T("Protein ${ofGoal(p, g.protein, "g")}", size = 24.sp, maxLines = 1)
        g.protein?.takeIf { it > 0 }?.let { T(Fmt.bar((p / it).toFloat()), size = 16.sp, mono = true, maxLines = 1) }
        Spacer(Modifier.height(8.dp))
    }
    @Composable
    fun line(label: String, value: String) = Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        T(label, size = 18.sp, maxLines = 1, modifier = Modifier.weight(1f))
        T(value, size = 18.sp, maxLines = 1)
    }
    if (food.logged) {
        e.kcal?.let { line("Kalorien", ofGoal(it, g.kcal, "kcal")) }
        e.carbs?.let { line("Kohlenhydrate", ofGoal(it, g.carbs, "g")) }
        e.fat?.let { line("Fett", ofGoal(it, g.fat, "g")) }
    }
    e.water?.let { w -> line("Wasser", dec(w / 1000) + (g.water?.takeIf { it > 0 }?.let { " von ${dec(it / 1000)}" } ?: "") + " l") }
}

/** „100 von 200 g“, ohne Ziel nur „100 g“. */
fun ofGoal(value: Double, goal: Double?, unit: String): String {
    fun n(v: Double) = String.format(Locale.GERMAN, "%,.0f", v)
    return n(value) + (goal?.takeIf { it > 0 }?.let { " von ${n(it)}" } ?: "") + " " + unit
}

private fun short(d: LocalDate) = DateTimeFormatter.ofPattern("d.M.", Locale.GERMAN).format(d)
private fun dec(v: Double) = String.format(Locale.GERMAN, "%.1f", v)
