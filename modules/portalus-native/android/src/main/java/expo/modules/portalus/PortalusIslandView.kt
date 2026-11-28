package expo.modules.portalus

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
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
  private val body = LinearLayout(context)
  private val mediaLabel = TextView(context)
  private val accessLabel = TextView(context)
  private val notificationRows = LinearLayout(context)
  private val playButton = Button(context)
  private val arrow = TextView(context)
  private val scroll = ScrollView(context)
  private var foregroundColor = Color.WHITE
  private var accentColor = Color.rgb(137, 112, 255)
  private var lastNotifications: List<Map<String, String>>? = null
  private var mediaButtons = mutableListOf<Button>()

  init {
    orientation = VERTICAL
    setPadding(dp(12), dp(6), dp(12), dp(8))
    elevation = dp(8).toFloat()
    val header = LinearLayout(context).apply {
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = dp(32)
      isClickable = true
      contentDescription = "Portalus Island. Tap to expand or collapse."
    }
    var downX = 0f; var downY = 0f; var moved = false
    header.setOnTouchListener { view, event ->
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> { downX = event.rawX; downY = event.rawY; moved = false; true }
        MotionEvent.ACTION_MOVE -> {
          val dx = event.rawX - downX; val dy = event.rawY - downY
          if (!moved && kotlin.math.abs(dx) + kotlin.math.abs(dy) > dp(6)) moved = true
          if (moved) { onMove(dx, dy); downX = event.rawX; downY = event.rawY }
          true
        }
        MotionEvent.ACTION_UP -> { if (!moved) { view.performClick(); setExpanded(!expanded) }; true }
        MotionEvent.ACTION_CANCEL -> { moved = true; true }
        else -> true
      }
    }
    val dot = TextView(context).apply { text = "●"; textSize = 13f }
    header.addView(dot, LayoutParams(dp(26), LayoutParams.WRAP_CONTENT))
    val clock = TextClock(context).apply {
      format12Hour = "h:mm"
      format24Hour = "HH:mm"
      textSize = 17f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    }
    header.addView(clock, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
    arrow.apply { text = "⌄"; textSize = 18f; gravity = Gravity.CENTER }
    header.addView(arrow, LayoutParams(dp(26), LayoutParams.WRAP_CONTENT))
    addView(header)

    body.orientation = VERTICAL
    body.setPadding(0, dp(8), 0, 0)
    body.addView(label("Quick open", 13f, bold = true))
    val shortcuts = listOf("settings" to "Settings", "browser" to "Browser", "calendar" to "Calendar",
      "calculator" to "Calculator", "maps" to "Maps")
    shortcuts.chunked(3).forEach { items ->
      val row = LinearLayout(context)
      items.forEach { (name, title) ->
        row.addView(button(title) {
          if (!PortalusRuntime.launchApp(context, name)) accessLabel.text = "$title is unavailable on this device."
        }, LayoutParams(0, dp(46), 1f))
      }
      body.addView(row)
    }
    body.addView(label("Media", 13f, bold = true))
    mediaLabel.apply { textSize = 14f; setPadding(0, dp(5), 0, dp(5)); maxLines = 3 }
    body.addView(mediaLabel)
    val controls = LinearLayout(context)
    val previous = button("Previous") { PortalusMedia.action(context, "previous"); refresh() }
    playButton.apply {
      text = "Play"
      textSize = 11f
      minimumWidth = 0
      setPadding(0, 0, 0, 0)
      setOnClickListener { PortalusMedia.action(context, "playPause"); refresh() }
    }
    val next = button("Next") { PortalusMedia.action(context, "next"); refresh() }
    mediaButtons.addAll(listOf(previous, playButton, next))
    mediaButtons.forEach { controls.addView(it, LayoutParams(0, dp(42), 1f)) }
    body.addView(controls)
    body.addView(label("Notifications", 13f, bold = true))
    notificationRows.orientation = VERTICAL
    body.addView(notificationRows)
    accessLabel.apply { textSize = 12f; setPadding(0, dp(8), 0, dp(8)) }
    body.addView(accessLabel)
    body.addView(button("Notification access settings") {
      PortalusRuntime.openSettings(context, "notifications")
    }, LayoutParams(LayoutParams.MATCH_PARENT, dp(44)))
    val bottom = LinearLayout(context)
    bottom.addView(button("Hide") { onHide() }, LayoutParams(0, dp(44), 1f))
    bottom.addView(button("Stop island") { onStop() }, LayoutParams(0, dp(44), 1f))
    body.addView(bottom)
    scroll.addView(body)
    scroll.isFillViewport = false
    scroll.visibility = GONE
    addView(scroll, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    applyAppearance()
  }

  fun setExpanded(value: Boolean) {
    expanded = value
    arrow.text = if (value) "⌃" else "⌄"
    scroll.visibility = if (value) VISIBLE else GONE
    if (value) refresh()
    onExpand(value)
  }

  fun constrainBody(maxHeight: Int) {
    scroll.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, maxHeight.coerceAtLeast(dp(72)))
  }

  fun refresh() {
    if (!expanded) return
    val access = PortalusRuntime.hasNotificationAccess(context)
    val media = PortalusMedia.snapshot(context)
    val available = media["available"] == true
    mediaLabel.text = when {
      !access -> "Grant notification access to read active media sessions."
      !available -> "No active media session."
      else -> listOf(media["title"] as? String, media["artist"] as? String)
        .filterNot { it.isNullOrBlank() }.joinToString(" · ").ifBlank { "Active media session" }
    }
    playButton.text = if (media["playing"] == true) "Pause" else "Play"
    mediaButtons.forEach { it.isEnabled = available }
    accessLabel.text = if (access) "Public notifications only. Private items and detected codes are omitted."
      else "Notification access is off. Nothing is read or stored."
    val notifications = PortalusNotificationListener.snapshot(context).take(5)
    if (notifications != lastNotifications) {
      lastNotifications = notifications
      notificationRows.removeAllViews()
      if (notifications.isEmpty()) {
        notificationRows.addView(label(if (access) "No shareable notifications." else "Access not granted.", 12f))
      } else notifications.forEach { item ->
        val summary = listOf(item["app"], item["title"], item["text"])
          .filterNot { it.isNullOrBlank() }.joinToString("\n")
        notificationRows.addView(label(summary, 12f).apply {
          maxLines = 5
          setPadding(0, dp(8), 0, dp(8))
        })
      }
    }
  }

  fun applyAppearance() {
    val appearance = PortalusRuntime.appearance(context)
    val systemDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val dark = appearance.theme in setOf("dark", "color") || (appearance.theme == "system" && systemDark)
    foregroundColor = if (dark) Color.WHITE else Color.rgb(25, 25, 32)
    // Keep the touch window opaque: no click-through tricks or unsafe obscuring transparency.
    accentColor = appearance.color or (0xFF shl 24)
    val base = if (dark) Color.rgb(20, 20, 29) else Color.rgb(247, 247, 252)
    val fill = if (appearance.theme == "color" || appearance.style == "soft") blend(base, accentColor, 0.16f) else base
    elevation = dp(if (appearance.style == "soft") 12 else 8).toFloat()
    background = GradientDrawable().apply {
      cornerRadius = dp(if (appearance.style == "compact") 18 else if (appearance.style == "soft") 30 else 26).toFloat()
      if (appearance.style == "glass") {
        orientation = GradientDrawable.Orientation.TL_BR
        colors = intArrayOf(blend(fill, accentColor, 0.2f), fill)
      } else setColor(fill)
      setStroke(dp(if (appearance.style == "neon") 2 else 1),
        if (appearance.style in setOf("minimal", "compact", "matte", "soft")) fill else accentColor)
    }
    fun recolor(view: View) {
      if (view is Button) view.setTextColor(accentColor)
      else if (view is TextView) view.setTextColor(foregroundColor)
      if (view is android.view.ViewGroup) for (index in 0 until view.childCount) recolor(view.getChildAt(index))
    }
    recolor(this)
  }

  private fun label(value: String, size: Float, bold: Boolean = false) = TextView(context).apply {
    text = value
    textSize = size
    setTextColor(foregroundColor)
    if (bold) typeface = Typeface.DEFAULT_BOLD
    setPadding(0, dp(4), 0, dp(4))
  }

  private fun button(value: String, action: () -> Unit) = Button(context).apply {
    text = value
    textSize = 11f
    minimumWidth = 0
    setPadding(dp(2), 0, dp(2), 0)
    setTextColor(accentColor)
    setOnClickListener { action() }
  }

  private fun blend(base: Int, tint: Int, amount: Float): Int = Color.rgb(
    (Color.red(base) * (1 - amount) + Color.red(tint) * amount).toInt(),
    (Color.green(base) * (1 - amount) + Color.green(tint) * amount).toInt(),
    (Color.blue(base) * (1 - amount) + Color.blue(tint) * amount).toInt()
  )

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
