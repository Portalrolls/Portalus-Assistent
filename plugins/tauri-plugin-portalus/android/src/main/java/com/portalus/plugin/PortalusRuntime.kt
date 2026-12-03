package com.portalus.plugin

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import java.util.concurrent.CopyOnWriteArraySet

/** No notification, media, microphone, or speech data is persisted here. */
internal object PortalusRuntime {
  private const val PREFS = "portalus_native_preferences"
  private val listeners = CopyOnWriteArraySet<(String, Map<String, Any?>) -> Unit>()

  fun addListener(listener: (String, Map<String, Any?>) -> Unit) { listeners.add(listener) }
  fun removeListener(listener: (String, Map<String, Any?>) -> Unit) { listeners.remove(listener) }
  fun emit(name: String, body: Map<String, Any?>) {
    listeners.forEach { listener -> runCatching { listener(name, body) } }
  }

  fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
  fun startupEnabled(context: Context) = prefs(context).getBoolean("startup_enabled", false)
  fun setStartupEnabled(context: Context, enabled: Boolean): Boolean =
    runCatching { prefs(context).edit().putBoolean("startup_enabled", enabled).commit() }.getOrDefault(false)
  fun overlayOptedIn(context: Context) = prefs(context).getBoolean("overlay_enabled", false)
  fun setOverlayOptedIn(context: Context, enabled: Boolean): Boolean =
    runCatching { prefs(context).edit().putBoolean("overlay_enabled", enabled).commit() }.getOrDefault(false)

  fun overlayPosition(context: Context): Pair<Int?, Int?> =
    prefs(context).let { preferences ->
      val x = if (preferences.contains("overlay_x")) preferences.getInt("overlay_x", 0) else null
      val y = if (preferences.contains("overlay_y")) preferences.getInt("overlay_y", 0) else null
      x to y
    }

  fun setOverlayPosition(context: Context, x: Int, y: Int): Boolean =
    runCatching { prefs(context).edit().putInt("overlay_x", x).putInt("overlay_y", y).apply(); true }
      .getOrDefault(false)

  fun hasOverlay(context: Context): Boolean = Build.VERSION.SDK_INT >= 26 &&
    runCatching { Settings.canDrawOverlays(context) }.getOrDefault(false)

  fun hasMicrophone(context: Context): Boolean =
    context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

  fun hasNotificationAccess(context: Context): Boolean = runCatching {
    val component = ComponentName(context, PortalusNotificationListener::class.java)
    if (Build.VERSION.SDK_INT >= 27) {
      context.getSystemService(NotificationManager::class.java).isNotificationListenerAccessGranted(component)
    } else {
      Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
        .orEmpty().split(':').any { ComponentName.unflattenFromString(it) == component }
    }
  }.getOrDefault(false)

  fun hasAccessibility(context: Context): Boolean = runCatching {
    val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
    manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).any {
      val info = it.resolveInfo.serviceInfo
      info.packageName == context.packageName &&
        info.name == PortalusAccessibilityService::class.java.name
    }
  }.getOrDefault(false)

  fun permissions(context: Context): Map<String, Boolean> = mapOf(
    "overlay" to hasOverlay(context),
    "accessibility" to hasAccessibility(context),
    "notifications" to hasNotificationAccess(context),
    "microphone" to hasMicrophone(context)
  )

  fun openSettings(context: Context, kind: String): Boolean {
    val intent = when (kind) {
      "overlay" -> if (Build.VERSION.SDK_INT >= 26) {
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
      } else return false
      "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
      "notifications" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      "app" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      else -> return false
    }
    return runCatching {
      if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }.getOrElse {
      if (kind == "app") false else openSettings(context, "app")
    }
  }

  /** A semantic allowlist, resolved once then dispatched as an explicit component. No package input. */
  fun launchApp(context: Context, name: String): Boolean {
    val intent = when (name) {
      "settings" -> Intent(Settings.ACTION_SETTINGS)
      "browser" -> Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com"))
      "calendar" -> Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALENDAR)
      "calculator" -> Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALCULATOR)
      "maps" -> Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0"))
      else -> return false
    }
    return runCatching {
      val pm = context.packageManager
      @Suppress("DEPRECATION")
      val candidates = pm.queryIntentActivities(intent, 0)
        .filter { it.activityInfo.exported && it.activityInfo.enabled }
      @Suppress("DEPRECATION")
      val preferred = pm.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo
      val chosen = candidates.firstOrNull {
        it.activityInfo.packageName == preferred?.packageName && it.activityInfo.name == preferred?.name
      } ?: candidates.firstOrNull() ?: return false
      intent.component = ComponentName(chosen.activityInfo.packageName, chosen.activityInfo.name)
      if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    }.getOrDefault(false)
  }

  data class Appearance(val theme: String, val color: Int, val style: String)

  fun appearance(context: Context): Appearance {
    val preferences = prefs(context)
    return Appearance(
      preferences.getString("theme", "dark") ?: "dark",
      preferences.getInt("color", Color.rgb(137, 112, 255)),
      preferences.getString("style", "glass") ?: "glass"
    )
  }

  fun setAppearance(context: Context, theme: String, color: String, style: String): Boolean {
    // Accept semantic styles used by the UI, never arbitrary Android resource names.
    if (theme !in setOf("light", "dark", "color", "system") ||
      style !in setOf("matte", "glass", "soft", "solid", "minimal", "pill", "compact", "classic", "neon")) return false
    if (!Regex("^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$").matches(color)) return false
    val parsed = runCatching { Color.parseColor(color) }.getOrNull() ?: return false
    val stored = runCatching {
      prefs(context).edit().putString("theme", theme).putInt("color", parsed)
        .putString("style", style).commit()
    }.getOrDefault(false)
    if (stored) PortalusOverlayService.refreshAppearance()
    return stored
  }
}
