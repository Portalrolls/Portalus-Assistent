package expo.modules.portalus

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class PortalusNotificationListener : NotificationListenerService() {
  override fun onListenerConnected() {
    super.onListenerConnected()
    clear()
    runCatching { activeNotifications?.forEach { cache(it) } }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn != null) runCatching { cache(sbn) }
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    if (sbn != null) synchronized(lock) { notifications.remove(sbn.key) }
  }

  override fun onListenerDisconnected() {
    clear()
    super.onListenerDisconnected()
  }

  override fun onDestroy() {
    clear()
    super.onDestroy()
  }

  private fun cache(sbn: StatusBarNotification) {
    val n = sbn.notification
    // Omit PRIVATE/SECRET notifications completely; never substitute private publicVersion text.
    if (sbn.packageName == packageName || n.visibility != Notification.VISIBILITY_PUBLIC ||
      n.flags and Notification.FLAG_GROUP_SUMMARY != 0) {
      synchronized(lock) { notifications.remove(sbn.key) }
      return
    }
    val title = n.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val text = (n.extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
      ?: n.extras?.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    if (sensitive.containsMatchIn("$title $text")) {
      synchronized(lock) { notifications.remove(sbn.key) }
      return
    }
    val appName = runCatching {
      @Suppress("DEPRECATION")
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
    }.getOrDefault(sbn.packageName)
    val item = mapOf(
      "id" to sbn.key,
      "title" to sanitize(title, 160),
      "text" to sanitize(text, 500),
      "app" to sanitize(appName, 100)
    )
    synchronized(lock) {
      notifications.remove(sbn.key)
      notifications[sbn.key] = item
      while (notifications.size > 30) notifications.remove(notifications.keys.first())
    }
  }

  companion object {
    private val lock = Any()
    private val notifications = LinkedHashMap<String, Map<String, String>>()
    private val sensitive = Regex(
      "otp|one[ -]?time|verif(?:ication|y)|pass(?:word|code)|security[ -]?code|auth(?:entication)?[ -]?code|验证码|驗證碼|пароль|код подтверждения",
      RegexOption.IGNORE_CASE
    )
    private val code = Regex("(?<![0-9])[0-9]{4,8}(?![0-9])")
    private fun sanitize(value: String, max: Int): String = code.replace(value, "[redacted]")
      .replace(Regex("[\\p{Cc}\\p{Cf}]"), " ").take(max)

    internal fun clear() { synchronized(lock) { notifications.clear() } }

    internal fun snapshot(context: Context): List<Map<String, String>> {
      if (!PortalusRuntime.hasNotificationAccess(context)) {
        clear()
        return emptyList()
      }
      return synchronized(lock) { notifications.values.toList().asReversed() }
    }
  }
}
