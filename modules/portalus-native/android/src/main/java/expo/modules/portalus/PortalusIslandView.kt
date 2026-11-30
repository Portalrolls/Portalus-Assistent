package expo.modules.portalus

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.LinearGradient
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Shader
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.Drawable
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
import android.widget.FrameLayout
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
  private val signal = WaveStrip()
  private val chevron = Glyph("down")
  private val scroll = ScrollView(context)
  private var ink = Color.WHITE
  private var muted = Color.LTGRAY
  private var accent = Color.WHITE
  private var raised = Color.rgb(26, 26, 31)
  private var glass = true
  private var darkGlass = true
  private var colorGlass = false
  private var stroke = Color.rgb(48, 48, 54)
  private val mutedTexts = mutableSetOf<TextView>()
  private var lastNotifications: List<Map<String, String>>? = null
  private val prevButton = iconAction("previous", "Предыдущий трек") {
    if (!PortalusMedia.action(context, "previous")) setText(mediaLabel, "Плеер не поддерживает это действие.") else refresh()
  }
  private val playGlyph = Glyph("play")
  private val playButton = iconAction("play", "Играть") {
    if (!PortalusMedia.action(context, "playPause")) setText(mediaLabel, "Плеер не поддерживает это действие.") else refresh()
  }
  private val nextButton = iconAction("next", "Следующий трек") {
    if (!PortalusMedia.action(context, "next")) setText(mediaLabel, "Плеер не поддерживает это действие.") else refresh()
  }
  private val accessButton = button("Разрешить доступ") { PortalusRuntime.openSettings(context, "notifications") }

  init {
    orientation = VERTICAL
    setPadding(dp(10), 0, dp(10), dp(10))
    elevation = dp(3).toFloat()
    header.gravity = Gravity.CENTER_VERTICAL
    header.setPadding(dp(12), 0, dp(12), 0)
    header.isFocusable = true
    header.setOnClickListener { setExpanded(!expanded) }
    addView(header, LayoutParams(LayoutParams.MATCH_PARENT, dp(52)))
    header.addView(Glyph("portal"), LayoutParams(dp(22), dp(22)))
    header.addView(TextClock(context).apply {
      format12Hour = "h:mm"
      format24Hour = "HH:mm"
      textSize = 17f
      typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
      fontFeatureSettings = "tnum"
      gravity = Gravity.CENTER
    }, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
    header.addView(signal, LayoutParams(dp(18), dp(16)))
    header.addView(chevron, LayoutParams(dp(20), dp(20)))
    enableDrag()

    body.orientation = VERTICAL
    body.setPadding(dp(8), dp(6), dp(8), 0)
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
      actions.addView(tile, controlParams(62))
    }
    body.addView(actions)
    body.addView(sectionLabel("Музыка"))
    mediaLabel.apply { textSize = 14f; maxLines = 2; ellipsize = TextUtils.TruncateAt.END }
    body.addView(mediaLabel)
    body.addView(LinearLayout(context).apply {
      for (control in listOf(prevButton, playButton, nextButton)) addView(control, controlParams(48))
    })
    body.addView(sectionLabel("Уведомления"))
    rows.orientation = VERTICAL
    body.addView(rows)
    accessLabel.textSize = 13f
    body.addView(accessLabel)
    body.addView(accessButton, LayoutParams(LayoutParams.MATCH_PARENT, dp(48)))
    body.addView(LinearLayout(context).apply {
      addView(button("Скрыть", onHide), controlParams(48))
      addView(button("Выключить", onStop), controlParams(48))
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
      scroll.translationY = -dp(6).toFloat()
      scroll.animate().alpha(1f).translationY(0f).setDuration(220).start()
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
    playGlyph.setVariant(if (playing) "pause" else "play")
    playButton.contentDescription = if (playing) "Пауза" else "Играть"
    if (!expanded) return
    val access = PortalusRuntime.hasNotificationAccess(context)
    val available = media["available"] == true
    val detail = listOf(title, media["artist"] as? String).filterNot { it.isNullOrBlank() }.joinToString(" · ")
    setText(mediaLabel, when {
      !access -> "Для управления музыкой нужен доступ к уведомлениям."
      !available -> "Ничего не играет"
      else -> detail.ifBlank { "Медиаплеер" }
    })
    listOf(prevButton, playButton, nextButton).forEach {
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
        rows.addView(notificationRow(listOf(item["app"], item["title"], item["text"])
          .filterNot { it.isNullOrBlank() }.joinToString("\n")))
      }
    }
  }

  private fun updateHeader(playing: Boolean) {
    signal.visibility = if (playing && !expanded) VISIBLE else GONE
    if (playing && !expanded) signal.start() else signal.stop()
    val rotation = if (expanded) 180f else 0f
    if (chevron.rotation != rotation) {
      chevron.animate().cancel()
      if (Build.VERSION.SDK_INT >= 26 && ValueAnimator.areAnimatorsEnabled()) chevron.animate().rotation(rotation).setDuration(200).start()
      else chevron.rotation = rotation
    }
    val state = if (expanded) "Свернуть остров" else if (playing) "Раскрыть остров · играет музыка" else "Раскрыть остров"
    if (header.contentDescription != state) header.contentDescription = state
  }

  fun applyAppearance() {
    val appearance = PortalusRuntime.appearance(context)
    val systemDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val dark = appearance.theme == "dark" || appearance.theme == "color" || (appearance.theme == "system" && systemDark)
    glass = appearance.style == "glass"
    darkGlass = dark
    colorGlass = appearance.theme == "color"
    ink = if (dark) Color.rgb(244, 244, 246) else Color.rgb(34, 34, 43)
    muted = if (dark) Color.rgb(157, 157, 168) else Color.rgb(103, 102, 117)
    raised = if (dark) Color.rgb(26, 26, 31) else Color.WHITE
    stroke = if (dark) Color.rgb(46, 47, 53) else Color.rgb(222, 221, 226)
    val color = appearance.color or (0xFF shl 24)
    accent = if (dark && Color.luminance(color) >= 0.2f || !dark && Color.luminance(color) <= 0.16f) color else ink
    fun recolor(view: View) {
      if (view is TextView) view.setTextColor(if (view in mutedTexts) muted else ink)
      if (view is Button || view.isClickable && (view is LinearLayout && view !== header || view is FrameLayout)) styleAction(view)
      if (view is Glyph) view.invalidate()
      if (view is android.view.ViewGroup) for (i in 0 until view.childCount) recolor(view.getChildAt(i))
    }
    recolor(this)
    updateBackground()
  }

  private fun updateBackground() {
    val radius = dp(if (expanded) 30 else 32).toFloat()
    val fill = if (darkGlass) Color.rgb(19, 20, 26) else Color.rgb(248, 249, 252)
    background = if (glass) GlassBevel(radius, fill, darkGlass, expanded, colorGlass) else GradientDrawable().apply {
      setColor(fill)
      setStroke(dp(1), stroke)
      cornerRadius = radius
    }
    setPadding(dp(10), 0, dp(10), if (expanded) dp(10) else 0)
  }

  private fun styleAction(view: View) {
    val radius = dp(100).toFloat()
    val mask = GradientDrawable().apply { cornerRadius = radius; setColor(Color.WHITE) }
    val content = GradientDrawable().apply { cornerRadius = radius; setColor(raised) }
    view.background = RippleDrawable(ColorStateList.valueOf((ink and 0xFFFFFF) or 0x22000000), content, mask)
  }

  private fun controlParams(height: Int) = LayoutParams(0, dp(height), 1f).apply {
    setMargins(dp(3), dp(3), dp(3), dp(3))
  }

  // A system overlay cannot sample pixels from other apps. Draw the bevel over its
  // own light field when expanded; the idle pill stays neutral.
  private inner class GlassBevel(
    private val radius: Float, private val base: Int, private val dark: Boolean,
    private val lit: Boolean, private val tinted: Boolean,
  ) : Drawable() {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val body = RectF()
    private val edge = RectF()
    private var fill: Shader? = null
    private var rim: Shader? = null
    private var prism: Shader? = null
    private val strokeWidth = resources.displayMetrics.density

    override fun onBoundsChange(bounds: android.graphics.Rect) {
      body.set(bounds)
      edge.set(body)
      edge.inset(strokeWidth / 2f, strokeWidth / 2f)
      if (bounds.isEmpty) return
      val highlight = if (!dark) 0xFFF4F7FF.toInt() else if (tinted) 0xFF332B48.toInt() else 0xFF2A334A.toInt()
      fill = LinearGradient(body.left, body.top, body.right, body.bottom,
        if (lit) highlight else if (dark) 0xFF23252E.toInt() else Color.WHITE, base, Shader.TileMode.CLAMP)
      rim = LinearGradient(body.left, body.top, body.left + body.width() * .34f, body.bottom,
        intArrayOf(0xCFFFFFFF.toInt(), 0x42FFFFFF, if (dark) 0x552A3C60 else 0x44222B46),
        floatArrayOf(0f, .27f, 1f), Shader.TileMode.CLAMP)
      prism = if (lit) LinearGradient(body.left, body.top, body.left + body.width() * .51f, body.top + body.height() * .24f,
        intArrayOf(0x00FF9EAB, 0x66FF9EAB, 0x4CC5F7E2, 0x5C98B8FF, 0x0098B8FF),
        floatArrayOf(0f, .19f, .34f, .49f, .71f), Shader.TileMode.CLAMP) else null
    }

    override fun draw(canvas: Canvas) {
      paint.style = Paint.Style.FILL
      paint.shader = fill
      canvas.drawRoundRect(body, radius, radius, paint)
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = strokeWidth
      paint.shader = rim
      canvas.drawRoundRect(edge, radius, radius, paint)
      prism?.let {
        // Clip the color separation to the upper, light-facing segment.
        val save = canvas.save()
        canvas.clipRect(body.left, body.top, body.right, body.top + radius * .85f)
        paint.shader = it
        canvas.drawRoundRect(edge, radius, radius, paint)
        canvas.restoreToCount(save)
      }
    }

    override fun getOutline(outline: Outline) { outline.setRoundRect(bounds, radius) }
    override fun setAlpha(alpha: Int) { paint.alpha = alpha; invalidateSelf() }
    override fun setColorFilter(colorFilter: ColorFilter?) { paint.colorFilter = colorFilter; invalidateSelf() }
    @Deprecated("Deprecated in Android") override fun getOpacity() = PixelFormat.TRANSLUCENT
  }

  private fun label(value: String, size: Float, bold: Boolean = false) = TextView(context).apply {
    text = value; textSize = size; setTextColor(ink)
    if (bold) typeface = Typeface.DEFAULT_BOLD
    setPadding(0, dp(4), 0, dp(4))
  }

  private fun sectionLabel(value: String) = TextView(context).apply {
    text = value; textSize = 13f; setTextColor(muted)
    letterSpacing = 0.01f
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    setPadding(0, dp(12), 0, dp(6))
    mutedTexts.add(this)
  }

  private fun notificationRow(value: String) = TextView(context).apply {
    text = value; textSize = 13f; setTextColor(ink); maxLines = 4
    setPadding(dp(12), dp(10), dp(12), dp(10))
    background = GradientDrawable().apply { cornerRadius = dp(22).toFloat(); setColor(raised) }
  }

  private fun button(value: String, action: () -> Unit) = Button(context).apply {
    text = value; textSize = 13f; isAllCaps = false; minimumWidth = 0; minWidth = 0
    setPadding(dp(2), 0, dp(2), 0)
    setOnClickListener { action() }
  }

  private fun iconAction(kind: String, description: String, action: () -> Unit): View {
    val frame = FrameLayout(context)
    val glyph = if (kind == "play") playGlyph else Glyph(kind)
    frame.addView(glyph, FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER))
    frame.isClickable = true
    frame.isFocusable = true
    frame.contentDescription = description
    frame.setOnClickListener { action() }
    return frame
  }

  private fun setText(view: TextView, value: String) { if (view.text != value) view.text = value }
  private fun dp(value: Int) = (value * resources.displayMetrics.density + 0.5f).toInt()

  private inner class Glyph(private val kind: String) : View(context) {
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE; strokeWidth = 1.7f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()
    private var variant: String = kind
    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    fun setVariant(value: String) { if (variant != value) { variant = value; invalidate() } }
    override fun onDraw(canvas: Canvas) {
      canvas.save()
      canvas.scale(width / 24f, height / 24f)
      pen.color = when (kind) { "portal" -> accent; "down" -> muted; else -> ink }
      fun line(vararg points: Float) {
        path.reset(); path.moveTo(points[0], points[1]); var i = 2
        while (i < points.size) { path.lineTo(points[i], points[i + 1]); i += 2 }
        canvas.drawPath(path, pen)
      }
      val shape = if (kind == "play") variant else kind
      when (shape) {
        "portal" -> { canvas.drawOval(7f, 3f, 17f, 21f, pen); canvas.drawOval(3f, 8f, 21f, 16f, pen) }
        "down" -> line(7f, 10f, 12f, 15f, 17f, 10f)
        "mic" -> { canvas.drawRoundRect(9f, 2f, 15f, 14f, 3f, 3f, pen); canvas.drawArc(5f, 4f, 19f, 18f, 0f, 180f, false, pen); line(12f, 18f, 12f, 22f); line(9f, 22f, 15f, 22f) }
        "clock" -> { canvas.drawCircle(12f, 12f, 8f, pen); line(12f, 7f, 12f, 12f, 15f, 14f) }
        "bell" -> { canvas.drawArc(7f, 4f, 17f, 14f, 180f, 180f, false, pen); line(7f, 9f, 7f, 14f, 5f, 17f, 19f, 17f, 17f, 14f, 17f, 9f); line(10f, 20f, 14f, 20f) }
        "play" -> line(9f, 5f, 17f, 12f, 9f, 19f)
        "pause" -> { line(9f, 6f, 9f, 18f); line(15f, 6f, 15f, 18f) }
        "previous" -> { line(7f, 5f, 7f, 19f); line(17f, 5f, 9f, 12f, 17f, 19f) }
        "next" -> { line(17f, 5f, 17f, 19f); line(7f, 5f, 15f, 12f, 7f, 19f) }
      }
      canvas.restore()
    }
  }

  private inner class WaveStrip : View(context) {
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val heights = FloatArray(4)
    private val offsets = floatArrayOf(0f, 1.7f, 3.1f, 4.6f)
    private var animator: ValueAnimator? = null
    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    fun start() {
      if (animator != null) return
      animator = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 1100
        repeatCount = ValueAnimator.INFINITE
        addUpdateListener { animation ->
          val t = animation.animatedValue as Float
          for (i in 0 until 4) heights[i] = 0.3f + 0.7f * (0.5f + 0.5f * Math.sin(t * 2 * Math.PI + offsets[i] * 1.4).toFloat())
          invalidate()
        }
        start()
      }
    }
    fun stop() {
      animator?.cancel(); animator = null
      for (i in 0 until 4) heights[i] = 0.4f
      invalidate()
    }
    override fun onDraw(canvas: Canvas) {
      val barWidth = 3f
      val gap = 3f
      val maxHeight = height.toFloat()
      var x = (width - (4 * barWidth + 3 * gap)) / 2f
      pen.color = accent
      for (i in 0 until 4) {
        val h = maxHeight * heights[i]
        canvas.drawRoundRect(RectF(x, (maxHeight - h) / 2f, x + barWidth, (maxHeight + h) / 2f), barWidth / 2f, barWidth / 2f, pen)
        x += barWidth + gap
      }
    }
  }
}
