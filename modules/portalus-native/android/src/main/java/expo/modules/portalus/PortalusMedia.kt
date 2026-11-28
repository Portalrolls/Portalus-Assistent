package expo.modules.portalus

import android.content.ComponentName
import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState

internal object PortalusMedia {
  private fun controller(context: Context): MediaController? {
    if (!PortalusRuntime.hasNotificationAccess(context)) return null
    return runCatching {
      val manager = context.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
      val sessions = manager.getActiveSessions(ComponentName(context, PortalusNotificationListener::class.java))
      sessions.firstOrNull { it.playbackState?.state == PlaybackState.STATE_PLAYING }
        ?: sessions.firstOrNull()
    }.getOrNull()
  }

  fun snapshot(context: Context): Map<String, Any> {
    val controller = controller(context)
    return runCatching {
      val metadata = controller?.metadata
      mapOf(
        "title" to (metadata?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
          ?: metadata?.getString(MediaMetadata.METADATA_KEY_TITLE) ?: "").take(200),
        "artist" to (metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST)
          ?: metadata?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: "").take(200),
        "playing" to (controller?.playbackState?.state == PlaybackState.STATE_PLAYING),
        "available" to (controller != null)
      )
    }.getOrElse { mapOf("title" to "", "artist" to "", "playing" to false, "available" to false) }
  }

  fun action(context: Context, action: String): Boolean {
    if (action !in setOf("playPause", "next", "previous")) return false
    return runCatching {
      val controller = controller(context) ?: return false
      val state = controller.playbackState ?: return false
      val controls = controller.transportControls
      when (action) {
        "next" -> {
          if (state.actions and PlaybackState.ACTION_SKIP_TO_NEXT == 0L) return false
          controls.skipToNext()
        }
        "previous" -> {
          if (state.actions and PlaybackState.ACTION_SKIP_TO_PREVIOUS == 0L) return false
          controls.skipToPrevious()
        }
        "playPause" -> {
          val playing = state.state == PlaybackState.STATE_PLAYING
          val required = if (playing) PlaybackState.ACTION_PAUSE else PlaybackState.ACTION_PLAY
          if (state.actions and (required or PlaybackState.ACTION_PLAY_PAUSE) == 0L) return false
          if (playing) controls.pause() else controls.play()
        }
      }
      true // Accepted by transport controls; playback confirmation is available in getMedia().
    }.getOrDefault(false)
  }

  fun audioDevices(context: Context): List<Map<String, String>> = runCatching {
    val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).map { device ->
      mapOf("name" to device.productName.toString().take(120), "type" to typeName(device.type))
    }
  }.getOrDefault(emptyList())

  private fun typeName(type: Int): String = when (type) {
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "speaker"
    AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "earpiece"
    AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wiredHeadset"
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "headphones"
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
    AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLE_SPEAKER,
    AudioDeviceInfo.TYPE_BLE_BROADCAST -> "bluetooth"
    AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_ACCESSORY,
    AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
    AudioDeviceInfo.TYPE_HDMI, AudioDeviceInfo.TYPE_HDMI_ARC,
    AudioDeviceInfo.TYPE_HDMI_EARC -> "hdmi"
    AudioDeviceInfo.TYPE_LINE_ANALOG, AudioDeviceInfo.TYPE_LINE_DIGITAL -> "line"
    AudioDeviceInfo.TYPE_HEARING_AID -> "hearingAid"
    else -> "other"
  }
}
