package expo.modules.portalus

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.net.Uri
import android.os.Build
import android.text.TextUtils
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextClock
import android.widget.TextView

internal class PortalusIslandView(
  context: Context,
  private val onExpand: (Boolean) -> Unit,
  private val onHide: () -> Unit,
  private val onStop: () -> Unit,
  private val onMove: (Float, Float) -> Unit
) : LinearLayout(context) {
  var expanded = false
    private set
  private val header = LinearLayout(context)
  private val body = LinearLayout(context)
  private val mediaLabel = TextView(context)
  private val accessLabel = TextView(context)
  private val rows = LinearLayout(context)
  private val signal = Glyph("music")
  private val chevron = Glyph("down")
  private val scroll = ScrollView(context)
  private var ink = Color.WHITE
  private var muted = Color.LTGRAY
  private var accent = Color.WHITE
  private var lastNotifications: List<Map<String, String>>? = null
  private val previous = mediaButton("Предыдущий", "previous")
  private val play = mediaButton("Играть", "playPause")
  private val next = mediaButton("Следующий", "next")
  private val accessButton = button("Разрешить доступ") { PortalusRuntime.openSettings(context, "notifications") }
  private var musicAnimator: ValueAnimator? = null

  init {
    orientation = VERTICAL
    setPadding(dp(8), 0, dp(8), dp(8))
    elevation = dp(3).toFloat()
    header.gravity = Gravity.CENTER_VERTICAL
    header.setPadding(dp(6), 0, dp(6), 0)
    header.isFocusable = true
    header.setOnClickListener { setExpanded(!expanded) }
    addView(header, LayoutParams(LayoutParams.MATCH_PARENT, dp(48)))
    header.addView(Glyph("portal"), LayoutParams(dp(24), dp(24)))
    header.addView(TextClock(context).apply {
      format12Hour = "h:mm"
      format24Hour = "HH:mm"
      textSize = 16f
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      fontFeatureSettings = "tnum"
      gravity = Gravity.CENTER
    }, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
    header.addView(signal, LayoutParams(dp(22), dp(22)))
    header.addView(chevron, LayoutParams(dp(20), dp(20)))
    enableDrag()

    body.orientation = VERTICAL
    body.setPadding(dp(6), dp(4), dp(6), 0)
    val actions = LinearLayout(context)
    listOf(Triple("Голос", "mic", "assistant"), Triple("Таймер", "clock", ""), Triple("Будильник", "bell", "tools")).forEach { (title, glyph, route) ->
      val tile = LinearLayout(context).apply {
        orientation = VERTICAL
        gravity = Gravity.CENTER
        isFocusable = true
        contentDescription = title
        addView(Glyph(glyph), LayoutParams(dp(23), dp(23)))
        addView(label(title, 12f).apply { gravity = Gravity.CENTER; importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO })
        setOnClickListener { openPortalus(route) }
      }
      actions.addView(tile, LayoutParams(0, dp(58), 1f))
    }
    body.addView(actions)
    body.addView(label("Музыка", 14f, true))
    mediaLabel.apply { textSize = 14f; maxLines = 2; ellipsize = TextUtils.TruncateAt.END }
    body.addView(mediaLabel)
    body.addView(LinearLayout(context).apply {
      for (control in listOf(previous, play, next)) addView(control, LayoutParams(0, dp(48), 1f))
    })
    body.addView(label("Уведомления", 14f, true))
    rows.orientation = VERTICAL
    body.addView(rows)
    accessLabel.textSize = 13f
    body.addView(accessLabel)
    body.addView(accessButton, LayoutParams(LayoutParams.MATCH_PARENT, dp(48)))
    body.addView(LinearLayout(context).apply {
      addView(button("Скрыть", onHide), LayoutParams(0, dp(48), 1f))
      addView(button("Выключить", onStop), LayoutParams(0, dp(48), 1f))
    })
    scroll.addView(body)
    scroll.visibility = GONE
    addView(scroll, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    updateHeader(false)
    applyAppearance()
  }

  private fun enableDrag() {
    val slop = ViewConfiguration.get(context).scaledTouchSlop
    var x = 0f
    var y = 0f
    var dragging = false
    header.setOnTouchListener { view, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> { x = event.rawX; y = event.rawY; dragging = false; view.isPressed = true; true }
        MotionEvent.ACTION_MOVE -> {
          val dx = event.rawX - x
          val dy = event.rawY - y
          if (!dragging && dx * dx + dy * dy >= slop * slop) { dragging = true; view.isPressed = false }
          if (dragging) {
            val moveX = dx.toInt()
            val moveY = dy.toInt()
            if (moveX != 0 || moveY != 0) { onMove(moveX.toFloat(), moveY.toFloat()); x += moveX; y += moveY }
          }
          true
        }
        MotionEvent.ACTION_UP -> { view.isPressed = false; if (!dragging) view.performClick(); true }
        MotionEvent.ACTION_CANCEL -> { view.isPressed = false; true }
        else -> true
      }
    }
  }

  private fun openPortalus(route: String) {
    // Same scheme derivation as app.config.ts; restrict the intent to Portalus itself.
    val timestamp = context.packageName.substringAfterLast('.').removePrefix("t")
    val uri = Uri.parse("manus$timestamp:///$route")
    val opened = runCatching {
      context.startActivity(Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
    }.isSuccess
    if (opened) setExpanded(false)
    else accessLabel.text = "Не удалось открыть Portalus."
  }

  fun setExpanded(value: Boolean) {
    if (expanded == value) return
    expanded = value
    scroll.animate().cancel()
    scroll.alpha = 1f
    scroll.translationY = 0f
    scroll.visibility = if (value) VISIBLE else GONE
    updateBackground()
    refresh()
    onExpand(value)
    if (value && Build.VERSION.SDK_INT >= 26 && ValueAnimator.areAnimatorsEnabled()) {
      scroll.alpha = 0f
      scroll.translationY = -dp(5).toFloat()
      scroll.animate().alpha(1f).translationY(0f).setDuration(170).start()
    }
  }

  fun constrainBody(height: Int) {
    if (scroll.layoutParams.height != height) scroll.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, height)
  }

  fun refresh() {
    val media = PortalusMedia.snapshot(context)
    val playing = media["playing"] == true
    val title = media["title"] as? String ?: ""
    updateHeader(playing)
    if (!expanded) return
    val access = PortalusRuntime.hasNotificationAccess(context)
    val available = media["available"] == true
    val detail = listOf(title, media["artist"] as? String).filterNot { it.isNullOrBlank() }.joinToString(" · ")
    setText(mediaLabel, when {
      !access -> "Для управления музыкой нужен доступ к уведомлениям."
      !available -> "Ничего не играет"
      else -> detail.ifBlank { "Медиаплеер" }
    })
    setText(play, if (playing) "Пауза" else "Играть")
    listOf(previous, play, next).forEach {
      it.isEnabled = available
      it.alpha = if (available) 1f else 0.42f
    }
    accessButton.visibility = if (access) GONE else VISIBLE
    val notifications = if (access) PortalusNotificationListener.snapshot(context).take(5) else emptyList()
    setText(accessLabel, when {
      !access -> "Доступ к уведомлениям выключен."
      notifications.isEmpty() -> "Нет новых уведомлений"
      else -> ""
    })
    accessLabel.visibility = if (accessLabel.text.isEmpty()) GONE else VISIBLE
    if (notifications != lastNotifications) {
      lastNotifications = notifications
      rows.removeAllViews()
      for (item in notifications) {
        rows.addView(label(listOf(item["app"], item["title"], item["text"])
          .filterNot { it.isNullOrBlank() }.joinToString("\n"), 13f).apply { maxLines = 4 })
      }
    }
  }

  private fun updateHeader(playing: Boolean) {
    signal.visibility = if (playing && !expanded) VISIBLE else GONE
    chevron.rotation = if (expanded) 180f else 0f
    if (playing && !expanded && musicAnimator == null) {
      musicAnimator = ValueAnimator.ofFloat(0.82f, 1.12f).apply {
        duration = 720
        repeatMode = ValueAnimator.REVERSE
        repeatCount = ValueAnimator.INFINITE
        addUpdateListener { animator ->
          val scale = animator.animatedValue as Float
          signal.scaleX = scale
          signal.scaleY = 0.82f + (scale - 0.82f) * 0.72f
        }
        start()
      }
    } else if ((!playing || expanded) && musicAnimator != null) {
      musicAnimator?.cancel()
      musicAnimator = null
      signal.scaleX = 1f
      signal.scaleY = 1f
    }
    val state = if (expanded) "Свернуть остров" else if (playing) "Раскрыть остров · играет музыка" else "Раскрыть остров"
    if (header.contentDescription != state) header.contentDescription = state
  }

  fun applyAppearance() {
    val appearance = PortalusRuntime.appearance(context)
    val systemDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val dark = appearance.theme == "dark" || appearance.theme == "color" || (appearance.theme == "system" && systemDark)
    ink = if (dark) Color.rgb(244, 244, 246) else Color.rgb(21, 22, 24)
    muted = if (dark) Color.rgb(176, 178, 184) else Color.rgb(85, 87, 94)
    val color = appearance.color or (0xFF shl 24)
    accent = if (dark && Color.luminance(color) >= 0.2f || !dark && Color.luminance(color) <= 0.16f) color else ink
    fun recolor(view: View) {
      if (view is TextView) view.setTextColor(ink)
      if (view is Button || view.isClickable && view is LinearLayout) styleAction(view)
      if (view is Glyph) view.invalidate()
      if (view is android.view.ViewGroup) for (i in 0 until view.childCount) recolor(view.getChildAt(i))
    }
    recolor(this)
    updateBackground()
  }

  private fun updateBackground() {
    val dark = ink != Color.rgb(21, 22, 24)
    background = GradientDrawable().apply {
      setColor(if (dark) Color.rgb(19, 20, 22) else Color.rgb(250, 250, 250))
      setStroke(dp(1), if (dark) Color.rgb(50, 52, 56) else Color.rgb(220, 221, 225))
      cornerRadius = dp(if (expanded) 24 else 28).toFloat()
    }
    setPadding(dp(8), 0, dp(8), if (expanded) dp(8) else 0)
  }

  private fun styleAction(view: View) {
    val mask = GradientDrawable().apply { cornerRadius = dp(12).toFloat(); setColor(Color.WHITE) }
    view.background = RippleDrawable(ColorStateList.valueOf((ink and 0xFFFFFF) or 0x20000000), null, mask)
  }

  private fun label(value: String, size: Float, bold: Boolean = false) = TextView(context).apply {
    text = value; textSize = size; setTextColor(ink)
    if (bold) typeface = Typeface.DEFAULT_BOLD
    setPadding(0, dp(4), 0, dp(4))
  }

  private fun button(value: String, action: () -> Unit) = Button(context).apply {
    text = value; textSize = 13f; isAllCaps = false; minimumWidth = 0; minWidth = 0
    setPadding(dp(2), 0, dp(2), 0)
    setOnClickListener { action() }
  }

  private fun mediaButton(label: String, action: String) = button(label) {
    if (!PortalusMedia.action(context, action)) setText(mediaLabel, "Плеер не поддерживает это действие.")
    else refresh()
  }

  private fun setText(view: TextView, value: String) { if (view.text != value) view.text = value }
  private fun dp(value: Int) = (value * resources.displayMetrics.density + 0.5f).toInt()

  private inner class Glyph(private val kind: String) : View(context) {
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE; strokeWidth = 1.7f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()
    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    override fun onDraw(canvas: Canvas) {
      canvas.save()
      canvas.scale(width / 24f, height / 24f)
      pen.color = when (kind) { "portal", "music" -> accent; "down" -> muted; else -> ink }
      fun line(vararg points: Float) {
        path.reset(); path.moveTo(points[0], points[1]); var i = 2
        while (i < points.size) { path.lineTo(points[i], points[i + 1]); i += 2 }
        canvas.drawPath(path, pen)
      }
      when (kind) {
        "portal" -> { canvas.drawOval(7f, 3f, 17f, 21f, pen); canvas.drawOval(3f, 8f, 21f, 16f, pen) }
        "music" -> line(4f, 11f, 4f, 14f, 8f, 14f, 8f, 8f, 12f, 8f, 12f, 17f, 16f, 17f, 16f, 10f, 20f, 10f, 20f, 13f)
        "down" -> line(7f, 10f, 12f, 15f, 17f, 10f)
        "mic" -> { canvas.drawRoundRect(9f, 2f, 15f, 14f, 3f, 3f, pen); canvas.drawArc(5f, 4f, 19f, 18f, 0f, 180f, false, pen); line(12f, 18f, 12f, 22f); line(9f, 22f, 15f, 22f) }
        "clock" -> { canvas.drawCircle(12f, 12f, 8f, pen); line(12f, 7f, 12f, 12f, 15f, 14f) }
        "bell" -> { canvas.drawArc(7f, 4f, 17f, 14f, 180f, 180f, false, pen); line(7f, 9f, 7f, 14f, 5f, 17f, 19f, 17f, 17f, 14f, 17f, 9f); line(10f, 20f, 14f, 20f) }
      }
      canvas.restore()
    }
  }
}
