package com.portalus.plugin

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowManager
import java.lang.ref.WeakReference
import java.util.UUID

class PortalusOverlayService : Service() {
  private lateinit var windows: WindowManager
  private var island: PortalusIslandView? = null
  private var parameters: WindowManager.LayoutParams? = null
  private var foregroundStarted = false
  private var receiverRegistered = false
  private var restoreAfterUnlock = false
  private var destroyed = false
  private var legacySafe = Rect()
  private var preferredX: Int? = null
  private var preferredY: Int? = null
  private val refreshTick = object : Runnable {
    override fun run() {
      if (destroyed) return
      if (!PortalusRuntime.hasOverlay(this@PortalusOverlayService)) {
        stopIsland()
        return
      }
      runCatching { island?.refresh() }
      main.postDelayed(this, 2000)
    }
  }
  private val screenReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      when (intent?.action) {
        Intent.ACTION_SCREEN_OFF -> {
          restoreAfterUnlock = island != null
          hideWindow()
        }
        Intent.ACTION_USER_PRESENT -> {
          if (restoreAfterUnlock && PortalusRuntime.overlayOptedIn(this@PortalusOverlayService)) showWindow()
          restoreAfterUnlock = false
        }
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    windows = getSystemService(Context.WINDOW_SERVICE) as WindowManager
    live = WeakReference(this)
    runCatching {
      val filter = IntentFilter().apply {
        addAction(Intent.ACTION_SCREEN_OFF)
        addAction(Intent.ACTION_USER_PRESENT)
      }
      if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
      else registerReceiver(screenReceiver, filter)
      receiverRegistered = true
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      PortalusRuntime.setOverlayOptedIn(this, false)
      stopIsland()
      return START_NOT_STICKY
    }
    val requestId = intent?.getStringExtra(EXTRA_REQUEST)
    val fromBoot = intent?.getBooleanExtra(EXTRA_BOOT, false) == true
    if (Build.VERSION.SDK_INT < 26 || (!fromBoot && (requestId == null || !pending.containsKey(requestId))) ||
      (fromBoot && (!PortalusRuntime.startupEnabled(this) || !PortalusRuntime.overlayOptedIn(this)))) {
      if (requestId != null) complete(requestId, false)
      stopIsland()
      return START_NOT_STICKY
    }
    val result = runCatching {
      if (!foregroundStarted) {
        val notification = notification()
        if (Build.VERSION.SDK_INT >= 34) {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else startForeground(NOTIFICATION_ID, notification)
        foregroundStarted = true
      }
      val shown = showWindow()
      if (shown && !fromBoot) PortalusRuntime.setOverlayOptedIn(this, true)
      shown
    }.getOrDefault(false)
    if (requestId != null) complete(requestId, result)
    if (result) {
      main.removeCallbacks(refreshTick)
      main.postDelayed(refreshTick, 2000)
    } else stopIsland()
    // No automatic resurrection after a user/OS kill; startup is a separate explicit preference.
    return START_NOT_STICKY
  }

  private fun notification(): Notification {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID,
        getString(R.string.portalus_service_channel), NotificationManager.IMPORTANCE_LOW).apply {
        description = "Visible while the user-enabled island overlay is running."
        setShowBadge(false)
        lockscreenVisibility = Notification.VISIBILITY_PRIVATE
      })
    }
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL_ID) else Notification.Builder(this)
    val stop = PendingIntent.getService(this, 1,
      Intent(this, PortalusOverlayService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    builder.setSmallIcon(R.drawable.portalus_notification_icon)
      .setContentTitle(getString(R.string.portalus_service_title))
      .setContentText(getString(R.string.portalus_service_text))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .addAction(Notification.Action.Builder(null, getString(R.string.portalus_service_stop), stop).build())
    packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
      builder.setContentIntent(PendingIntent.getActivity(this, 2, launch,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    return builder.build()
  }

  private fun unlocked(): Boolean =
    !(getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked

  private fun showWindow(): Boolean {
    if (destroyed || Build.VERSION.SDK_INT < 26 || !PortalusRuntime.hasOverlay(this) || !unlocked()) return false
    if (island != null) return true
    return runCatching {
      val view = PortalusIslandView(this,
        onExpand = { updateGeometry() },
        onHide = { restoreAfterUnlock = false; hideWindow() },
        onStop = { PortalusRuntime.setOverlayOptedIn(this, false); stopIsland() },
        onMove = { dx, dy -> moveWindow(dx, dy) })
      val params = WindowManager.LayoutParams(
        dp(176), dp(40),
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
          WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT
      ).apply {
        gravity = Gravity.TOP or Gravity.LEFT // Physical coordinates also work for RTL layouts.
        if (Build.VERSION.SDK_INT >= 30) setFitInsetsTypes(0) // We size and position inside safe insets below.
        if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        title = "Portalus Island"
      }
      island = view
      parameters = params
      val saved = PortalusRuntime.overlayPosition(this)
      preferredX = saved.first
      preferredY = saved.second
      computeGeometry(view, params)
      view.setOnApplyWindowInsetsListener { _, insets ->
        if (Build.VERSION.SDK_INT < 30) {
          @Suppress("DEPRECATION")
          val safe = Rect(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
            insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
          if (Build.VERSION.SDK_INT >= 28) insets.displayCutout?.let { cutout ->
            safe.set(maxOf(safe.left, cutout.safeInsetLeft), maxOf(safe.top, cutout.safeInsetTop),
              maxOf(safe.right, cutout.safeInsetRight), maxOf(safe.bottom, cutout.safeInsetBottom))
          }
          if (safe != legacySafe) {
            legacySafe = safe
            main.post { if (island === view) updateGeometry() }
          }
        }
        insets
      }
      windows.addView(view, params)
      PortalusRuntime.emit("onIslandToggle", mapOf("visible" to true))
      true
    }.getOrElse {
      island?.let { view -> runCatching { windows.removeViewImmediate(view) } }
      island = null
      parameters = null
      false
    }
  }

  private fun safeFrame(): Rect {
    if (Build.VERSION.SDK_INT >= 30) {
      val metrics = windows.currentWindowMetrics
      val insets = metrics.windowInsets.getInsetsIgnoringVisibility(
        WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      return Rect(insets.left, insets.top, metrics.bounds.width() - insets.right,
        metrics.bounds.height() - insets.bottom)
    }
    val size = android.graphics.Point()
    @Suppress("DEPRECATION")
    windows.defaultDisplay.getRealSize(size)
    val id = resources.getIdentifier("status_bar_height", "dimen", "android")
    val statusBar = if (id == 0) dp(24) else resources.getDimensionPixelSize(id)
    return Rect(legacySafe.left, maxOf(statusBar, legacySafe.top), size.x - legacySafe.right,
      size.y - maxOf(legacySafe.bottom, dp(24)))
  }

  private fun computeGeometry(view: PortalusIslandView, params: WindowManager.LayoutParams) {
    val frame = safeFrame()
    val margin = dp(8)
    val left = frame.left + margin
    val top = frame.top + margin
    val right = (frame.right - margin).coerceAtLeast(left + 1)
    val bottom = (frame.bottom - margin).coerceAtLeast(top + 1)
    val width = minOf(dp(if (view.expanded) 320 else 176), right - left)
    val chromeHeight = dp(40)
    val bodyHeight = if (view.expanded) minOf(dp(372), (bottom - top - chromeHeight).coerceAtLeast(0)) else 0
    val height = minOf(chromeHeight + bodyHeight, bottom - top)
    params.width = width
    params.height = height
    val center = preferredX ?: (left + right) / 2
    params.x = (center - width / 2).coerceIn(left, right - width)
    params.y = (preferredY ?: top).coerceIn(top, bottom - height)
    if (view.expanded) view.constrainBody(bodyHeight)
  }

  private fun moveWindow(dx: Float, dy: Float) {
    val view = island ?: return
    val params = parameters ?: return
    preferredX = params.x + params.width / 2 + dx.toInt()
    preferredY = params.y + dy.toInt()
    if (runCatching {
      computeGeometry(view, params)
      preferredX = params.x + params.width / 2
      preferredY = params.y
      PortalusRuntime.setOverlayPosition(this, preferredX!!, preferredY!!)
      windows.updateViewLayout(view, params)
    }.isFailure) stopIsland()
  }

  private fun updateGeometry() {
    val view = island ?: return
    val params = parameters ?: return
    if (runCatching { computeGeometry(view, params); windows.updateViewLayout(view, params) }.isFailure) stopIsland()
  }

  private fun hideWindow(): Boolean {
    val view = island ?: return false
    island = null
    parameters = null
    runCatching { windows.removeViewImmediate(view) }
    PortalusRuntime.emit("onIslandToggle", mapOf("visible" to false))
    return true
  }

  private fun toggle(): Boolean {
    if (destroyed || !foregroundStarted || !PortalusRuntime.hasOverlay(this) || !unlocked()) return false
    restoreAfterUnlock = false
    return if (island != null) hideWindow() else showWindow()
  }

  private fun stopIsland() {
    restoreAfterUnlock = false
    main.removeCallbacks(refreshTick)
    hideWindow()
    if (foregroundStarted) runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
    foregroundStarted = false
    stopSelf()
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    legacySafe = Rect()
    runCatching { island?.applyAppearance(); updateGeometry() }.onFailure { stopIsland() }
  }

  override fun onDestroy() {
    destroyed = true
    main.removeCallbacks(refreshTick)
    hideWindow()
    if (receiverRegistered) runCatching { unregisterReceiver(screenReceiver) }
    if (foregroundStarted) runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
    if (live.get() === this) live.clear()
    pending.keys.toList().forEach { complete(it, false) }
    super.onDestroy()
  }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  companion object {
    private const val CHANNEL_ID = "portalus_island_overlay"
    private const val NOTIFICATION_ID = 8142
    private const val ACTION_SHOW = "com.portalus.plugin.SHOW_ISLAND"
    private const val ACTION_STOP = "com.portalus.plugin.STOP_ISLAND"
    private const val EXTRA_REQUEST = "portalus_request_id"
    private const val EXTRA_BOOT = "portalus_from_boot"
    private val main = Handler(Looper.getMainLooper())
    private var live = WeakReference<PortalusOverlayService>(null)
    private data class Request(val callback: (Boolean) -> Unit, val timeout: Runnable)
    // Accessed on the main thread only. Requests are settled on success, error, destroy, or timeout.
    private val pending = mutableMapOf<String, Request>()

    internal fun requestEnable(context: Context, callback: (Boolean) -> Unit) {
      if (Build.VERSION.SDK_INT < 26 || !PortalusRuntime.hasOverlay(context)) { callback(false); return }
      live.get()?.takeIf { !it.destroyed && it.foregroundStarted }?.let { service ->
        val shown = service.showWindow()
        if (shown) PortalusRuntime.setOverlayOptedIn(context, true)
        callback(shown)
        return
      }
      val id = UUID.randomUUID().toString()
      val timeout = Runnable { complete(id, false) }
      pending[id] = Request(callback, timeout)
      main.postDelayed(timeout, 7000)
      val intent = Intent(context, PortalusOverlayService::class.java).setAction(ACTION_SHOW).putExtra(EXTRA_REQUEST, id)
      runCatching { context.startForegroundService(intent) }.onFailure { complete(id, false) }
    }

    internal fun disable(context: Context): Boolean = runCatching {
      PortalusRuntime.setOverlayOptedIn(context, false)
      pending.keys.toList().forEach { complete(it, false) }
      val service = live.get()
      if (service != null) service.stopIsland()
      else context.stopService(Intent(context, PortalusOverlayService::class.java))
      true
    }.getOrDefault(false)

    internal fun toggleFromAccessibility(context: Context): Boolean = runCatching {
      val service = live.get()
      if (service != null && !service.destroyed && service.foregroundStarted) service.toggle()
      else if (PortalusRuntime.hasOverlay(context)) { requestEnable(context) {}; true } else false
    }.getOrDefault(false)

    internal fun refreshAppearance() {
      main.post { runCatching { live.get()?.island?.applyAppearance() } }
    }

    internal fun startFromBoot(context: Context) {
      if (Build.VERSION.SDK_INT < 26 || !PortalusRuntime.startupEnabled(context) ||
        !PortalusRuntime.overlayOptedIn(context) || !PortalusRuntime.hasOverlay(context)) return
      // BOOT_COMPLETED is an exemption, not a guarantee. No activity or microphone starts at boot.
      runCatching {
        context.startForegroundService(Intent(context, PortalusOverlayService::class.java)
          .setAction(ACTION_SHOW).putExtra(EXTRA_BOOT, true))
      }
    }

    private fun complete(id: String, result: Boolean) {
      val request = pending.remove(id) ?: return
      main.removeCallbacks(request.timeout)
      runCatching { request.callback(result) }
    }
  }
}
