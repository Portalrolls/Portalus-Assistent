package com.portalus.plugin

import android.app.Notification
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Keeps the latest notifications in memory only. Nothing is written to disk. */
class PortalusNotificationListener : NotificationListenerService() {
  override fun onListenerConnected() {
    super.onListenerConnected()
    clear()
    live = this
    runCatching { activeNotifications?.forEach { cache(it) } }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn != null) runCatching { cache(sbn) }
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    if (sbn != null) synchronized(lock) { notifications.remove(sbn.key); replies.remove(sbn.key) }
  }

  override fun onListenerDisconnected() {
    clear()
    live = null
    super.onListenerDisconnected()
  }

  override fun onDestroy() {
    clear()
    live = null
    super.onDestroy()
  }

  private fun cache(sbn: StatusBarNotification) {
    val n = sbn.notification
    if (sbn.packageName == packageName || n.visibility == Notification.VISIBILITY_SECRET ||
      n.flags and Notification.FLAG_GROUP_SUMMARY != 0) {
      synchronized(lock) { notifications.remove(sbn.key); replies.remove(sbn.key) }
      return
    }
    val title = n.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    val text = (n.extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
      ?: n.extras?.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty()
    if (title.isBlank() && text.isBlank()) return
    val hidden = sensitive.containsMatchIn("$title $text")
    val appName = runCatching {
      @Suppress("DEPRECATION")
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
    }.getOrDefault(sbn.packageName)
    val reply = n.actions?.firstOrNull { action -> action.remoteInputs?.any { it.allowFreeFormInput } == true }
    val kind = when {
      n.category == Notification.CATEGORY_CALL -> "call"
      n.category == Notification.CATEGORY_MESSAGE || reply != null -> "message"
      else -> "info"
    }
    val item = mapOf(
      "id" to sbn.key,
      "title" to sanitize(title, 160),
      "text" to if (hidden) "[скрыто]" else sanitize(text, 500),
      "app" to sanitize(appName, 100),
      "kind" to kind,
      "canReply" to (if (reply != null) "1" else ""),
      "time" to sbn.postTime.toString()
    )
    synchronized(lock) {
      notifications.remove(sbn.key)
      notifications[sbn.key] = item
      if (reply != null) replies[sbn.key] = reply else replies.remove(sbn.key)
      while (notifications.size > 30) {
        val first = notifications.keys.first()
        notifications.remove(first); replies.remove(first)
      }
    }
    PortalusRuntime.emit("notification", item)
  }

  companion object {
    private val lock = Any()
    private var live: PortalusNotificationListener? = null
    private val notifications = LinkedHashMap<String, Map<String, String>>()
    private val replies = HashMap<String, Notification.Action>()
    private val sensitive = Regex(
      "otp|one[ -]?time|verif(?:ication|y)|pass(?:word|code)|security[ -]?code|auth(?:entication)?[ -]?code|验证码|驗證碼|пароль|код подтверждения",
      RegexOption.IGNORE_CASE
    )
    private fun sanitize(value: String, max: Int): String =
      value.replace(Regex("[\\p{Cc}\\p{Cf}]"), " ").take(max)

    internal fun clear() { synchronized(lock) { notifications.clear(); replies.clear() } }

    internal fun snapshot(context: Context): List<Map<String, String>> {
      if (!PortalusRuntime.hasNotificationAccess(context)) {
        clear()
        return emptyList()
      }
      return synchronized(lock) { notifications.values.toList().asReversed() }
    }

    /** Sends a reply through the notification's own inline-reply action, exactly like the shade does. */
    internal fun reply(context: Context, key: String, text: String): Boolean {
      val action = synchronized(lock) { replies[key] } ?: return false
      return runCatching {
        val inputs = action.remoteInputs ?: return false
        val intent = Intent()
        val results = Bundle()
        inputs.forEach { results.putCharSequence(it.resultKey, text) }
        RemoteInput.addResultsToIntent(inputs, intent, results)
        action.actionIntent.send(context, 0, intent)
        true
      }.getOrDefault(false)
    }

    internal fun dismiss(key: String): Boolean = runCatching { live?.cancelNotification(key); true }.getOrDefault(false)
  }
}
