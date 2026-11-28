package expo.modules.portalus

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class PortalusBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    // Preferences contain only user-selected startup/overlay/appearance options, never content.
    runCatching { PortalusOverlayService.startFromBoot(context.applicationContext) }
  }
}
