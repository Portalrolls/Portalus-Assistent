package com.portalus.plugin

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.SystemClock
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.sin

/**
 * Native island drawn over other apps. A flat pill: eyes mascot on the left, clock or track in the
 * middle, a small equalizer on the right while music plays. Tap expands media controls and
 * notifications; long press hides. No gradients, no glow.
 */
internal class PortalusIslandView(
  context: Context,
  private val onExpand: (Boolean) -> Unit,
  private val onHide: () -> Unit,
  private val onStop: () -> Unit,
  private val onMove: (Float, Float) -> Unit
) : LinearLayout(context) {
  var expanded = false
    private set

  private val ease = PathInterpolator(0.32f, 0.72f, 0f, 1f)
  private val header = LinearLayout(context)
  private val eyes = Eyes()
  private val title = TextView(context)
  private val equalizer = Equalizer()
  private val close = CloseButton()
  private val scroll = ScrollView(context)
  private val body = LinearLayout(context)
  private val mediaTile = LinearLayout(context)
  private val trackTitle = TextView(context)
  private val trackArtist = TextView(context)
  private val controls = LinearLayout(context)
  private val prev = IconButton("prev", "Предыдущий") { PortalusMedia.action(context, "previous"); refresh() }
  private val play = IconButton("play", "Играть") { PortalusMedia.action(context, "playPause"); postDelayed({ refresh() }, 250) }
  private val next = IconButton("next", "Следующий") { PortalusMedia.action(context, "next"); refresh() }
  private val rows = LinearLayout(context)
  private val hint = TextView(context)
  private val actions = LinearLayout(context)
  private var lastNotifications: List<Map<String, String>> = emptyList()
  private val clock = SimpleDateFormat("HH:mm", Locale.getDefault())

  private var ink = Color.WHITE
  private var muted = Color.rgb(150, 150, 156)
  private var surface = Color.BLACK
  private var raised = Color.rgb(28, 28, 30)
  private var accent = Color.WHITE

  init {
    orientation = VERTICAL
    clipToPadding = false
    header.orientation = HORIZONTAL
    header.gravity = Gravity.CENTER_VERTICAL
    header.setPadding(dp(12), 0, dp(14), 0)
    header.addView(eyes, LayoutParams(dp(30), dp(18)))
    title.textSize = 13f
    title.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    title.isSingleLine = true
    title.ellipsize = TextUtils.TruncateAt.END
    title.gravity = Gravity.CENTER
    header.addView(title, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(8); marginEnd = dp(8) })
    header.addView(equalizer, LayoutParams(dp(18), dp(14)))
    close.visibility = GONE
    close.contentDescription = "Свернуть"
    close.setOnClickListener { setExpanded(false) }
    header.addView(close, LayoutParams(dp(24), dp(24)).apply { marginStart = dp(8) })
    addView(header, LayoutParams(LayoutParams.MATCH_PARENT, dp(40)))
    header.setOnTouchListener(DragTouch())
    header.setOnClickListener { setExpanded(!expanded) }
    header.setOnLongClickListener { onHide(); true }

    body.orientation = VERTICAL
    body.setPadding(dp(10), dp(4), dp(10), dp(12))
    // Media lives in a rounded tile, like the cards inside the app panel.
    mediaTile.orientation = VERTICAL
    mediaTile.setPadding(dp(12), dp(10), dp(12), dp(12))
    trackTitle.textSize = 14f
    trackTitle.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    trackTitle.isSingleLine = true
    trackTitle.ellipsize = TextUtils.TruncateAt.END
    trackArtist.textSize = 12f
    trackArtist.isSingleLine = true
    trackArtist.ellipsize = TextUtils.TruncateAt.END
    mediaTile.addView(trackTitle)
    mediaTile.addView(trackArtist)
    controls.orientation = HORIZONTAL
    controls.gravity = Gravity.CENTER
    listOf(prev, play, next).forEach { controls.addView(it, LayoutParams(dp(44), dp(40)).apply { marginStart = dp(6); marginEnd = dp(6) }) }
    mediaTile.addView(controls, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(4) })
    body.addView(mediaTile, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    rows.orientation = VERTICAL
    body.addView(rows, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) })
    hint.textSize = 12f
    body.addView(hint, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) })
    actions.orientation = HORIZONTAL
    actions.addView(textButton("Открыть") { openPortalus() }, LayoutParams(0, dp(36), 1f).apply { marginEnd = dp(6) })
    actions.addView(textButton("Доступ") { PortalusRuntime.openSettings(context, "notifications") }, LayoutParams(0, dp(36), 1f).apply { marginEnd = dp(6) })
    actions.addView(textButton("Выключить") { onStop() }, LayoutParams(0, dp(36), 1f))
    body.addView(actions, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = dp(10) })
    scroll.addView(body)
    scroll.isVerticalScrollBarEnabled = false
    scroll.visibility = GONE
    addView(scroll, LayoutParams(LayoutParams.MATCH_PARENT, 0))
    applyAppearance()
    refresh()
  }

  fun setExpanded(value: Boolean) {
    if (expanded == value) return
    expanded = value
    scroll.visibility = if (value) VISIBLE else GONE
    close.visibility = if (value) VISIBLE else GONE
    if (value && animationsOn()) {
      scroll.alpha = 0f
      scroll.translationY = -dp(6).toFloat()
      scroll.animate().alpha(1f).translationY(0f).setDuration(260).setInterpolator(ease).start()
    }
    eyes.mood = if (value) HAPPY else IDLE
    applyBackground()
    refresh()
    onExpand(value)
  }

  fun constrainBody(height: Int) {
    if (scroll.layoutParams.height != height) scroll.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, height)
  }

  fun refresh() {
    val media = PortalusMedia.snapshot(context)
    val playing = media["playing"] == true
    val available = media["available"] == true
    val track = media["title"] as? String ?: ""
    val artist = media["artist"] as? String ?: ""
    title.text = if (playing && track.isNotBlank() && !expanded) track else clock.format(Date())
    equalizer.playing = playing
    equalizer.visibility = if (playing) VISIBLE else INVISIBLE
    if (eyes.mood != HAPPY) eyes.mood = if (playing) MUSIC else IDLE
    play.kind = if (playing) "pause" else "play"
    play.contentDescription = if (playing) "Пауза" else "Играть"
    header.contentDescription = if (expanded) "Свернуть остров" else "Раскрыть остров"
    if (!expanded) return
    val access = PortalusRuntime.hasNotificationAccess(context)
    trackTitle.text = when {
      !access -> "Нужен доступ к уведомлениям"
      !available -> "Ничего не играет"
      else -> track.ifBlank { "Медиаплеер" }
    }
    trackArtist.text = if (available) artist else ""
    trackArtist.visibility = if (trackArtist.text.isNullOrEmpty()) GONE else VISIBLE
    listOf(prev, play, next).forEach { it.isEnabled = available; it.alpha = if (available) 1f else 0.35f }
    actions.getChildAt(1).visibility = if (access) GONE else VISIBLE
    val notifications = if (access) PortalusNotificationListener.snapshot(context).take(4) else emptyList()
    hint.text = if (access && notifications.isEmpty()) "Нет новых уведомлений" else ""
    hint.visibility = if (hint.text.isEmpty()) GONE else VISIBLE
    if (notifications != lastNotifications) {
      lastNotifications = notifications
      rows.removeAllViews()
      notifications.forEach { rows.addView(notificationRow(it)) }
    }
  }

  fun applyAppearance() {
    val appearance = PortalusRuntime.appearance(context)
    val systemDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val light = appearance.theme == "light" || (appearance.theme == "system" && !systemDark)
    val color = appearance.color or (0xFF shl 24)
    surface = when {
      appearance.theme == "color" -> color
      light -> Color.rgb(246, 246, 247)
      else -> Color.BLACK
    }
    val darkText = Color.luminance(surface) > 0.45f
    ink = if (darkText) Color.rgb(20, 20, 22) else Color.rgb(245, 245, 247)
    muted = if (darkText) Color.rgb(96, 96, 102) else Color.rgb(150, 150, 156)
    raised = if (darkText) Color.argb(18, 0, 0, 0) else Color.argb(28, 255, 255, 255)
    accent = if (appearance.theme == "color") ink else color
    title.setTextColor(ink)
    trackTitle.setTextColor(ink)
    trackArtist.setTextColor(muted)
    hint.setTextColor(muted)
    eyes.color = ink
    equalizer.color = if (appearance.theme == "color") ink else accent
    close.color = ink
    close.background = rounded(raised, dp(12))
    mediaTile.background = rounded(raised, dp(14))
    listOf(prev, play, next).forEach { it.color = ink; it.background = rounded(raised, dp(12)) }
    for (i in 0 until actions.childCount) (actions.getChildAt(i) as TextView).apply { setTextColor(ink); background = rounded(raised, dp(10)) }
    lastNotifications = emptyList()
    applyBackground()
    refresh()
  }

  private fun applyBackground() {
    val glass = PortalusRuntime.appearance(context).style == "glass"
    val fill = if (glass) Color.argb(232, Color.red(surface), Color.green(surface), Color.blue(surface)) else surface
    background = rounded(fill, dp(if (expanded) 24 else 20)).apply {
      if (glass) setStroke(1, if (Color.luminance(surface) > 0.45f) Color.argb(26, 0, 0, 0) else Color.argb(30, 255, 255, 255))
    }
  }

  private fun notificationRow(item: Map<String, String>): View {
    val row = LinearLayout(context)
    row.orientation = VERTICAL
    row.setPadding(dp(10), dp(8), dp(10), dp(8))
    row.background = rounded(raised, dp(12))
    val head = TextView(context).apply {
      text = listOf(item["app"], item["title"]).filterNot { it.isNullOrBlank() }.joinToString(" · ")
      textSize = 12f; setTextColor(muted); isSingleLine = true; ellipsize = TextUtils.TruncateAt.END
    }
    val text = TextView(context).apply {
      this.text = item["text"] ?: ""
      textSize = 13f; setTextColor(ink); maxLines = 2; ellipsize = TextUtils.TruncateAt.END
    }
    row.addView(head)
    if (!item["text"].isNullOrBlank()) row.addView(text)
    row.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) }
    return row
  }

  private fun textButton(label: String, action: () -> Unit) = TextView(context).apply {
    text = label
    textSize = 12f
    gravity = Gravity.CENTER
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    isClickable = true
    contentDescription = label
    setOnClickListener { action() }
  }

  private fun openPortalus() {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val opened = launch != null && runCatching {
      context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }.isSuccess
    if (opened) setExpanded(false)
  }

  private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
    shape = GradientDrawable.RECTANGLE
    cornerRadius = radius.toFloat()
    setColor(color)
  }

  private fun animationsOn() = ValueAnimator.areAnimatorsEnabled()
  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  private inner class DragTouch : OnTouchListener {
    private var downX = 0f
    private var downY = 0f
    private var x = 0f
    private var y = 0f
    private var dragging = false
    private var downAt = 0L
    override fun onTouch(view: View, event: MotionEvent): Boolean = when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.rawX; downY = event.rawY; x = downX; y = downY; dragging = false
        downAt = SystemClock.uptimeMillis(); view.isPressed = true; true
      }
      MotionEvent.ACTION_MOVE -> {
        if (!dragging && (abs(event.rawX - downX) > dp(8) || abs(event.rawY - downY) > dp(8))) dragging = true
        if (dragging) {
          val dx = (event.rawX - x).toInt(); val dy = (event.rawY - y).toInt()
          if (dx != 0 || dy != 0) { onMove(dx.toFloat(), dy.toFloat()); x += dx; y += dy }
        }
        true
      }
      MotionEvent.ACTION_UP -> {
        view.isPressed = false
        if (!dragging) {
          if (SystemClock.uptimeMillis() - downAt > 550) view.performLongClick() else view.performClick()
        }
        true
      }
      MotionEvent.ACTION_CANCEL -> { view.isPressed = false; true }
      else -> true
    }
  }

  /** Two rounded eyes. Blinks at random, glances around, squints when happy, bounces to music. */
  private inner class Eyes : View(context) {
    var color = Color.WHITE
      set(value) { field = value; paint.color = value; invalidate() }
    var mood = IDLE
      set(value) { if (field != value) { field = value; invalidate() } }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val rect = RectF()
    private var nextBlink = SystemClock.uptimeMillis() + 2400
    private var blinkStart = 0L
    private var lookX = 0f
    private var lookTarget = 0f
    private var nextLook = SystemClock.uptimeMillis() + 3200

    override fun onDraw(canvas: Canvas) {
      val now = SystemClock.uptimeMillis()
      if (now >= nextBlink) { blinkStart = now; nextBlink = now + 2600 + (Math.random() * 3200).toLong() }
      if (now >= nextLook) { lookTarget = listOf(-1f, 0f, 0f, 1f).random(); nextLook = now + 1800 + (Math.random() * 2600).toLong() }
      lookX += (lookTarget - lookX) * 0.12f
      val blinkT = (now - blinkStart) / 160f
      val open = if (blinkT in 0f..1f) abs(1f - blinkT * 2f).coerceAtLeast(0.12f) else 1f
      val w = width.toFloat(); val h = height.toFloat()
      val eyeW = w * 0.3f
      val gap = w * 0.14f
      val bounce = if (mood == MUSIC) sin(now / 140.0).toFloat() * h * 0.08f else 0f
      val cx = w / 2f + lookX * w * 0.06f
      val eyeH = when (mood) { HAPPY -> h * 0.36f; else -> h * 0.82f } * open
      val top = (h - eyeH) / 2f + bounce + if (mood == HAPPY) -h * 0.08f else 0f
      for (side in listOf(-1, 1)) {
        val left = if (side < 0) cx - gap / 2f - eyeW else cx + gap / 2f
        rect.set(left, top, left + eyeW, top + eyeH)
        canvas.drawRoundRect(rect, eyeW / 2f, eyeW / 2f, paint)
      }
      if (isShown && animationsOn()) postInvalidateDelayed(if (mood == MUSIC || blinkT in 0f..1f || abs(lookTarget - lookX) > 0.01f) 33 else 250)
    }
  }

  /** Small round close button, the twin of the X in the app panel head. */
  private inner class CloseButton : View(context) {
    var color = Color.WHITE
      set(value) { field = value; paint.color = value; invalidate() }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    init { setWillNotDraw(false) }
    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      paint.strokeWidth = 1.8f * resources.displayMetrics.density
      paint.strokeCap = Paint.Cap.ROUND
      val m = width * 0.32f
      canvas.drawLine(m, m, width - m, height - m, paint)
      canvas.drawLine(width - m, m, m, height - m, paint)
    }
  }

  private inner class Equalizer : View(context) {
    var color = Color.WHITE
      set(value) { field = value; paint.color = value; invalidate() }
    var playing = false
      set(value) { field = value; invalidate() }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val rect = RectF()
    override fun onDraw(canvas: Canvas) {
      val now = SystemClock.uptimeMillis()
      val bars = 4
      val bw = width / (bars * 2f - 1f)
      for (i in 0 until bars) {
        val phase = if (playing && animationsOn()) (sin(now / (110.0 + i * 37) + i * 1.7) + 1) / 2 else 0.3
        val bh = height * (0.25f + 0.75f * phase.toFloat())
        val left = i * bw * 2f
        rect.set(left, (height - bh) / 2f, left + bw, (height + bh) / 2f)
        canvas.drawRoundRect(rect, bw / 2f, bw / 2f, paint)
      }
      if (playing && isShown && animationsOn()) postInvalidateDelayed(40)
    }
  }

  private inner class IconButton(initial: String, label: String, private val action: () -> Unit) : FrameLayout(context) {
    var kind = initial
      set(value) { if (field != value) { field = value; invalidate() } }
    var color = Color.WHITE
      set(value) { field = value; paint.color = value; invalidate() }
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()
    init {
      setWillNotDraw(false)
      isClickable = true
      contentDescription = label
      setOnClickListener { action() }
    }
    override fun onDraw(canvas: Canvas) {
      super.onDraw(canvas)
      val s = dp(14).toFloat(); val cx = width / 2f; val cy = height / 2f
      path.reset()
      when (kind) {
        "play" -> { path.moveTo(cx - s * 0.35f, cy - s / 2f); path.lineTo(cx + s * 0.5f, cy); path.lineTo(cx - s * 0.35f, cy + s / 2f); path.close() }
        "pause" -> {
          canvas.drawRoundRect(RectF(cx - s * 0.4f, cy - s / 2f, cx - s * 0.1f, cy + s / 2f), 2f, 2f, paint)
          canvas.drawRoundRect(RectF(cx + s * 0.1f, cy - s / 2f, cx + s * 0.4f, cy + s / 2f), 2f, 2f, paint)
          return
        }
        "next", "prev" -> {
          val d = if (kind == "next") 1f else -1f
          path.moveTo(cx - d * s * 0.45f, cy - s * 0.4f); path.lineTo(cx + d * s * 0.2f, cy); path.lineTo(cx - d * s * 0.45f, cy + s * 0.4f); path.close()
          canvas.drawRect(RectF(minOf(cx + d * s * 0.25f, cx + d * s * 0.42f), cy - s * 0.4f, maxOf(cx + d * s * 0.25f, cx + d * s * 0.42f), cy + s * 0.4f), paint)
        }
      }
      canvas.drawPath(path, paint)
    }
  }

  companion object {
    const val IDLE = 0
    const val HAPPY = 1
    const val MUSIC = 2
  }
}
