package app.mono.launcher

import app.mono.launcher.data.Entry
import app.mono.launcher.data.WeekTask
import app.mono.launcher.data.audioTime
import app.mono.launcher.data.checkInText
import app.mono.launcher.data.checkInWindow
import app.mono.launcher.data.dropTicks
import app.mono.launcher.data.journalUrl
import app.mono.launcher.data.lastWeek
import app.mono.launcher.data.mergeToday
import app.mono.launcher.data.openEntries
import app.mono.launcher.data.parseJournal
import app.mono.launcher.data.parseMeals
import app.mono.launcher.data.parseWeek
import app.mono.launcher.data.parseWorkouts
import app.mono.launcher.data.tick
import app.mono.launcher.ui.entryLine
import app.mono.launcher.ui.journalHint
import app.mono.launcher.ui.macroLine
import app.mono.launcher.ui.windowLine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class CheckInTest {
    private val thu = LocalDate.of(2026, 1, 1)   // ein Donnerstag

    @Test fun window_thursdayToSaturday() {
        for (d in 0L..2L) assertEquals(thu.plusDays(2), checkInWindow(thu.plusDays(d)).also { assertTrue(it.open) }.to)
        val sun = checkInWindow(thu.plusDays(3))
        assertFalse(sun.open); assertEquals(thu.plusDays(7), sun.from); assertEquals(thu.plusDays(9), sun.to)
        assertFalse(checkInWindow(thu.minusDays(1)).open)
        assertEquals("Offen bis Samstag, 3.1., 23:59 Uhr", windowLine(checkInWindow(thu)))
        assertEquals("Nächster Check-in: Donnerstag, 8.1., bis Samstag, 10.1.", windowLine(sun))
    }

    @Test fun open_ticksAndJournal() {
        assertEquals(Entry.entries.toList(), openEntries(thu, emptySet(), null))
        val journal = parseJournal("""{"days":[{"d":"2026-01-01","filled":["essen","gewicht"]}]}""")
        assertEquals(listOf(Entry.TRAINING, Entry.NOTES), openEntries(thu, emptySet(), journal))
        assertEquals(listOf(Entry.NOTES), openEntries(thu, setOf(tick(thu, Entry.TRAINING)), journal))
        // Tag fehlt im Journal: alles offen, nichts als erledigt geraten.
        assertEquals(4, openEntries(thu.plusDays(1), emptySet(), journal).size)
        assertEquals("Journal ✓", journalHint(0)); assertEquals("Journal: 2 offen", journalHint(2))
    }

    @Test fun ticks_journalDecidesOnlyForItsDays() {
        val other = tick(thu.plusDays(1), Entry.FOOD); val weekly = tick(checkInWindow(thu), WeekTask.PHOTOS)
        assertEquals(setOf(other, weekly), dropTicks(setOf(tick(thu, Entry.FOOD), other, weekly), setOf(thu)))
    }

    @Test fun journal_errorIsNotAnEmptyJournal() {
        assertThrows(IllegalStateException::class.java) { parseJournal("""{"error":"Kein Zugriff"}""") }
    }

    @Test fun week_missingStaysUnknown() {
        val json = """{"week":[{"d":"2026-01-01","logged":true,"kcal":2000,"protein":100,"carbs":null,"fat":50},{"d":"2026-01-02","logged":false}],
            "days":[{"d":"2026-01-01","workouts":[{"name":"Laufen","min":45}]}]}"""
        val w = parseWeek(json)
        assertEquals("2.000 kcal · 100 P · – K · 50 F", macroLine(w[thu]!!.eaten))
        assertEquals("Essen ins Journal: 2.000 kcal", entryLine(Entry.FOOD, false, w[thu], emptyList()))
        assertEquals("Noch kein Essen getrackt", entryLine(Entry.FOOD, false, w[thu.plusDays(1)], emptyList()))
        assertEquals("Essen noch nicht eingetragen", entryLine(Entry.FOOD, false, w[thu.plusDays(2)], emptyList()))
        assertEquals("Training eintragen: Laufen, 45 min", entryLine(Entry.TRAINING, false, null, parseWorkouts(json)[thu]!!))
        assertTrue(parseWeek("{}").isEmpty())    // alte Brücke
        val kept = mergeToday(json, """{"days":[],"error":null,"week":null,"weekError":"weg"}""")
        assertEquals(2, parseWeek(kept).size)
    }

    @Test fun meals_namesAmountsAndUnknowns() {
        val m = parseMeals("""{"d":"2026-01-01","meals":[{"meal":"snack","entries":[{"name":null,"amount":null,"unit":null,"kcal":null}]},
            {"meal":"lunch","entries":[]},{"meal":"breakfast","entries":[{"name":"Hafer","amount":80,"unit":"g","kcal":296,"protein":10,"carbs":47,"fat":5.6},
            {"name":"Suppe","amount":1.5,"unit":"portion","kcal":300}]}]}""")
        assertEquals(listOf("Frühstück", "Snacks"), m.map { it.name })
        assertEquals(listOf("80 g", "1,5 Portion"), m[0].items.map { it.amount })
        assertEquals("Ohne Namen", m[1].items[0].name); assertEquals(null, m[1].items[0].eaten.kcal)
        assertThrows(IllegalStateException::class.java) { parseMeals("""{"error":"weg"}""") }
    }

    @Test fun journalLink_onlyGoogleScriptWithKey() {
        val ok = "https://script.google.com/macros/s/${"Ab-_1".repeat(8)}/exec?k=${"0a".repeat(32)}"
        assertEquals(ok, journalUrl(" $ok\n"))
        for (bad in listOf(null, "", ok.replace("https", "http"), ok.substringBefore("?"), ok.replace("script.google.com", "script.google.com.evil.example"), "$ok&x=1"))
            assertEquals(null, journalUrl(bad))
    }

    @Test fun text_listsGapsWithoutValues() {
        val t = checkInText(thu, lastWeek(thu).associateWith { if (it == thu) listOf(Entry.FOOD, Entry.TRAINING) else emptyList() }, listOf(WeekTask.PHOTOS))
        assertTrue(t.contains("- Do. 1.1.: Essen, Training") || t.contains("- Do 1.1.: Essen, Training"))
        assertTrue(t.contains("- Formbilder")); assertFalse(t.contains("kcal"))
        assertEquals(7, lastWeek(thu).size); assertEquals(thu, lastWeek(thu).last())
    }

    @Test fun audioNames() {
        assertEquals(thu.atTime(21, 5, 9), audioTime("2026-01-01_21-05-09.m4a"))
        assertEquals(null, audioTime("aufnahme.tmp"))
    }
}
