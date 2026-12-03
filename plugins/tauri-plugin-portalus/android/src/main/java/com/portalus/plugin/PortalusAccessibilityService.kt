package com.portalus.plugin

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.KeyEvent
import android.view.accessibility.AccessibilityEvent

class PortalusAccessibilityService : AccessibilityService() {
  private var volumeUpDown = false
  private var volumeDownDown = false
  private var upDownAt = 0L
  private var downDownAt = 0L
  private var chordLatched = false
  private val consumedKeys = mutableSetOf<Int>()

  override fun onServiceConnected() {
    super.onServiceConnected()
    reset()
    runCatching {
      serviceInfo = serviceInfo.apply {
        flags = flags or AccessibilityServiceInfo.FLAG_REQUEST_FILTER_KEY_EVENTS
      }
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    // Deliberately do not inspect events, windows, view hierarchies, or app content.
  }

  override fun onKeyEvent(event: KeyEvent): Boolean {
    val code = event.keyCode
    if (code != KeyEvent.KEYCODE_VOLUME_UP && code != KeyEvent.KEYCODE_VOLUME_DOWN) return false
    if (event.action == KeyEvent.ACTION_UP) {
      val consumed = consumedKeys.remove(code)
      if (code == KeyEvent.KEYCODE_VOLUME_UP) volumeUpDown = false else volumeDownDown = false
      chordLatched = false
      return consumed
    }
    if (event.action != KeyEvent.ACTION_DOWN) return consumedKeys.contains(code)
    if (event.repeatCount > 0) return consumedKeys.contains(code)

    val wasDown = if (code == KeyEvent.KEYCODE_VOLUME_UP) volumeUpDown else volumeDownDown
    if (wasDown) return consumedKeys.contains(code)
    if (code == KeyEvent.KEYCODE_VOLUME_UP) {
      volumeUpDown = true
      upDownAt = event.eventTime
    } else {
      volumeDownDown = true
      downDownAt = event.eventTime
    }
    if (volumeUpDown && volumeDownDown && !chordLatched) {
      chordLatched = true
      val nearby = kotlin.math.abs(upDownAt - downDownAt) <= 450L
      if (nearby && PortalusOverlayService.toggleFromAccessibility(applicationContext)) {
        // The first down was already passed through. Consume only this successful second down,
        // its repeats, and its release. Never consume a failed chord or a normal volume press.
        consumedKeys.add(code)
        return true
      }
    }
    return false
  }

  override fun onInterrupt() { reset() }
  override fun onUnbind(intent: android.content.Intent?): Boolean {
    reset()
    return super.onUnbind(intent)
  }
  override fun onDestroy() { reset(); super.onDestroy() }

  private fun reset() {
    volumeUpDown = false
    volumeDownDown = false
    upDownAt = 0L
    downDownAt = 0L
    chordLatched = false
    consumedKeys.clear()
  }
}
