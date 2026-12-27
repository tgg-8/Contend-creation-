package app.mono.launcher.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.text.TextPaint
import android.text.TextUtils
import app.mono.launcher.data.FoodDay
import app.mono.launcher.data.Macros
import app.mono.launcher.data.Meal
import java.io.File
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun n(v: Double?) = v?.let { String.format(Locale.GERMAN, "%,.0f", it) } ?: "–"

/** „420 kcal · 30 P · 50 K · 9 F“. Unbekannte Werte erscheinen als Strich, nie als 0. */
fun macroLine(m: Macros) = "${n(m.kcal)} kcal · ${n(m.protein)} P · ${n(m.carbs)} K · ${n(m.fat)} F"

/** Malt das Essen eines Tages als Bild, damit man es dem Coach schicken kann. */
fun drawFoodImage(day: LocalDate, total: FoodDay?, meals: List<Meal>): Bitmap {
    val width = 1080
    val pad = 64f
    val row = 92
    val height = 330 + meals.sumOf { 110 + it.items.size * row } + 90
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val c = Canvas(bitmap).apply { drawColor(Color.BLACK) }
    fun paint(size: Float, alpha: Int = 255, bold: Boolean = false) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE; this.alpha = alpha; textSize = size
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }
    val title = paint(46f, bold = true)
    val head = paint(40f, bold = true)
    val body = paint(36f)
    val small = paint(30f, 170)
    fun left(text: String, y: Float, p: TextPaint, max: Float = width - 2 * pad) =
        c.drawText(TextUtils.ellipsize(text, p, max, TextUtils.TruncateAt.END).toString(), pad, y, p)
    fun right(text: String, y: Float, p: TextPaint) = c.drawText(text, width - pad - p.measureText(text), y, p)

    left("Essen am " + DateTimeFormatter.ofPattern("EEEE, d. MMMM yyyy", Locale.GERMAN).format(day), 120f, title)
    total?.takeIf { it.logged }?.let { left("Gesamt: " + macroLine(it.eaten), 195f, body) }
    left("P = Protein, K = Kohlenhydrate, F = Fett, in Gramm", 250f, small)
    var y = 330f
    meals.forEach { meal ->
        left(meal.name, y + 40f, head)
        y += 110f
        meal.items.forEach { item ->
            val kcal = n(item.eaten.kcal) + " kcal"
            left(item.name, y, body, width - 2 * pad - body.measureText(kcal) - 32f)
            right(kcal, y, body)
            left(item.amount, y + 38f, small, 300f)
            right("${n(item.eaten.protein)} P · ${n(item.eaten.carbs)} K · ${n(item.eaten.fat)} F", y + 38f, small)
            y += row
        }
    }
    left("Werte aus Yazio, Bild von Mono", height - 40f, small)
    return bitmap
}

/** Speichert die Bilder im Zwischenspeicher der App. Alte Bilder werden vorher gelöscht. */
fun saveFoodImages(context: Context, images: List<Pair<LocalDate, Bitmap>>): List<File> {
    val dir = File(context.cacheDir, "essen").apply { mkdirs() }
    dir.listFiles()?.forEach { it.delete() }
    return images.map { (day, image) ->
        File(dir, "Essen-$day.png").also { f -> f.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }; image.recycle() }
    }
}
