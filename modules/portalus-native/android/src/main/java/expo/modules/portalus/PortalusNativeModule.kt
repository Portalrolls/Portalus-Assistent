package expo.modules.portalus

import android.Manifest
import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PortalusNativeModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var destroyed = false
  private var speech: PortalusSpeechController? = null
  private data class StartRequest(val promise: Promise, val timeout: Runnable)
  private var pendingStart: StartRequest? = null
  private val eventBridge: (String, Map<String, Any?>) -> Unit = { name, body ->
    main.post { if (!destroyed) runCatching { sendEvent(name, body) } }
  }

  override fun definition() = ModuleDefinition {
    Name("PortalusNative")
    Events("onSpeech", "onSpeechError", "onIslandToggle")

    OnCreate {
      destroyed = false
      PortalusRuntime.addListener(eventBridge)
    }

    AsyncFunction("getCapabilities") {
      val context = nativeContext()
      val overlay = context != null && Build.VERSION.SDK_INT >= 26
      val recognition = context != null && runCatching {
        SpeechRecognizer.isRecognitionAvailable(context) ||
          (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context))
      }.getOrDefault(false)
      mapOf("overlay" to overlay, "volumeShortcut" to overlay, "startup" to overlay,
        "media" to (context != null), "tasks" to (context != null), "speech" to recognition)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getPermissions") {
      nativeContext()?.let { PortalusRuntime.permissions(it) }
        ?: mapOf("overlay" to false, "accessibility" to false, "notifications" to false, "microphone" to false)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("openPermissionSettings") { kind: String ->
      val context = visibleActivity() ?: nativeContext()
      context != null && PortalusRuntime.openSettings(context, kind)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setOverlayEnabled") { enabled: Boolean, promise: Promise ->
      val context = nativeContext()
      if (context == null || destroyed) promise.resolve(false)
      else if (!enabled) promise.resolve(PortalusOverlayService.disable(context))
      else if (visibleActivity() == null) promise.resolve(false)
      else PortalusOverlayService.requestEnable(context) { shown -> promise.resolve(shown) }
      // Overlay permission is a separate Settings grant. No implicit permission screen on enable.
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setStartupEnabled") { enabled: Boolean ->
      val context = nativeContext()
      context != null && Build.VERSION.SDK_INT >= 26 && runCatching {
        PortalusRuntime.prefs(context).edit().putBoolean("startup_enabled", enabled).commit()
      }.getOrDefault(false)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setOverlayAppearance") { theme: String, color: String, style: String ->
      nativeContext()?.let { PortalusRuntime.setAppearance(it, theme, color, style) } ?: false
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getMedia") {
      nativeContext()?.let { PortalusMedia.snapshot(it) }
        ?: mapOf("title" to "", "artist" to "", "playing" to false, "available" to false)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("mediaAction") { action: String ->
      nativeContext()?.let { PortalusMedia.action(it, action) } ?: false
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getNotifications") {
      nativeContext()?.let { PortalusNotificationListener.snapshot(it) } ?: emptyList<Map<String, String>>()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getAudioDevices") {
      nativeContext()?.let { PortalusMedia.audioDevices(it) } ?: emptyList<Map<String, String>>()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("launchApp") { name: String ->
      val context = visibleActivity() ?: return@AsyncFunction false
      PortalusRuntime.launchApp(context, name)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startListening") { promise: Promise -> requestListening(promise) }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopListening") {
      if (pendingStart != null) { settleStart(false); true }
      else speech?.stopListening() ?: false
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("speak") { text: String, promise: Promise ->
      if (destroyed || visibleActivity() == null) promise.resolve(false)
      else {
        val controller = speechController()
        if (controller == null) promise.resolve(false)
        else controller.speak(text) { accepted -> promise.resolve(accepted) }
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityEntersBackground { main.post { speech?.onBackground() } }
    OnActivityDestroys {
      main.post {
        settleStart(false)
        speech?.destroy()
        speech = null
      }
    }
    OnDestroy {
      destroyed = true
      PortalusRuntime.removeListener(eventBridge)
      main.post {
        settleStart(false)
        speech?.destroy()
        speech = null
      }
      // The explicitly user-started overlay is independent of the React/Expo module lifetime.
    }
  }

  private fun nativeContext(): Context? = runCatching { appContext.reactContext?.applicationContext }.getOrNull()

  private fun visibleActivity(): Activity? = runCatching {
    appContext.currentActivity?.takeIf { !it.isFinishing && !it.isDestroyed && it.hasWindowFocus() }
  }.getOrNull()

  private fun speechController(): PortalusSpeechController? {
    if (destroyed) return null
    speech?.let { return it }
    val context = nativeContext() ?: return null
    return PortalusSpeechController(context, eventBridge).also { speech = it }
  }

  private fun requestListening(promise: Promise) {
    val context = nativeContext()
    if (destroyed || context == null || visibleActivity() == null || pendingStart != null) {
      promise.resolve(false)
      return
    }
    if (PortalusRuntime.hasMicrophone(context)) {
      promise.resolve(speechController()?.startListening() ?: false)
      return
    }
    val permissions = appContext.permissions
    if (permissions == null) {
      eventBridge("onSpeechError", mapOf("message" to "The native permission manager is unavailable. Use an Android development build."))
      promise.resolve(false)
      return
    }
    val timeout = Runnable {
      if (pendingStart?.promise === promise) {
        settleStart(false)
        eventBridge("onSpeechError", mapOf("message" to "The microphone permission request timed out."))
      }
    }
    val request = StartRequest(promise, timeout)
    pendingStart = request
    main.postDelayed(timeout, 60000)
    runCatching {
      permissions.askForPermissions({ _ ->
        main.post {
          if (pendingStart !== request || destroyed) return@post
          if (!PortalusRuntime.hasMicrophone(context)) {
            settleStart(false)
            eventBridge("onSpeechError", mapOf("message" to "Microphone access was denied. You can change it in app settings."))
          } else startAfterPermission(request, 20)
        }
      }, Manifest.permission.RECORD_AUDIO)
    }.onFailure {
      settleStart(false)
      eventBridge("onSpeechError", mapOf("message" to "Microphone permission could not be requested from this activity."))
    }
  }

  private fun startAfterPermission(request: StartRequest, retries: Int) {
    if (pendingStart !== request || destroyed) return
    if (visibleActivity() != null) {
      settleStart(speechController()?.startListening() ?: false)
    } else if (retries > 0) {
      main.postDelayed({ startAfterPermission(request, retries - 1) }, 100)
    } else {
      settleStart(false)
      eventBridge("onSpeechError", mapOf("message" to "Return to Portalus and tap listening again. Audio is never started in the background."))
    }
  }

  private fun settleStart(success: Boolean) {
    val request = pendingStart ?: return
    pendingStart = null
    main.removeCallbacks(request.timeout)
    request.promise.resolve(success)
  }
}
