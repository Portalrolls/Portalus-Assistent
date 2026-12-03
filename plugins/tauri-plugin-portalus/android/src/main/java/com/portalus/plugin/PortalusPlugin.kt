package com.portalus.plugin

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.ActivityCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject

@InvokeArg class FlagArgs { var enabled: Boolean = false }
@InvokeArg class KindArgs { var kind: String = "" }
@InvokeArg class TextArgs { var text: String = "" }
@InvokeArg class ReplyArgs { var id: String = ""; var text: String = "" }
@InvokeArg class FileArgs { var name: String = "file"; var base64: String = "" }
@InvokeArg class AppearanceArgs { var theme: String = "dark"; var color: String = "#ffffff"; var style: String = "matte" }

@TauriPlugin
class PortalusPlugin(private val activity: Activity) : Plugin(activity) {
  private val main = Handler(Looper.getMainLooper())
  private var speech: PortalusSpeechController? = null
  private var pendingListen: Invoke? = null

  private val bridge: (String, Map<String, Any?>) -> Unit = { name, body ->
    main.post {
      when (name) {
        "onSpeech" -> if (body["isFinal"] == true) settleListen(body["text"] as? String ?: "", null)
        else trigger("speech", JSObject().apply { put("text", body["text"] as? String ?: "") })
        "onSpeechError" -> settleListen(null, body["message"] as? String ?: "Speech error")
        else -> trigger(name, JSObject(JSONObject(body).toString()))
      }
    }
  }

  init { PortalusRuntime.addListener(bridge) }

  override fun onDestroy() {
    PortalusRuntime.removeListener(bridge)
    speech?.destroy()
    speech = null
    super.onDestroy()
  }

  private fun controller(): PortalusSpeechController =
    speech ?: PortalusSpeechController(activity.applicationContext, bridge).also { speech = it }

  private fun settleListen(text: String?, error: String?) {
    val invoke = pendingListen ?: return
    pendingListen = null
    if (text != null) invoke.resolve(JSObject().apply { put("text", text) }) else invoke.reject(error ?: "Speech error")
  }

  @Command
  fun status(invoke: Invoke) {
    val ctx = activity.applicationContext
    val ret = JSObject()
    PortalusRuntime.permissions(ctx).forEach { (k, v) -> ret.put(k, v) }
    ret.put("overlayEnabled", PortalusRuntime.overlayOptedIn(ctx))
    ret.put("startup", PortalusRuntime.startupEnabled(ctx))
    ret.put("sdk", Build.VERSION.SDK_INT)
    invoke.resolve(ret)
  }

  @Command
  fun requestPermissions(invoke: Invoke) {
    val wanted = mutableListOf(Manifest.permission.RECORD_AUDIO)
    if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS)
    val missing = wanted.filter { ActivityCompat.checkSelfPermission(activity, it) != PackageManager.PERMISSION_GRANTED }
    if (missing.isNotEmpty()) ActivityCompat.requestPermissions(activity, missing.toTypedArray(), 4821)
    invoke.resolve(JSObject().apply { put("requested", missing.size) })
  }

  @Command
  fun openSettings(invoke: Invoke) {
    val args = invoke.parseArgs(KindArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusRuntime.openSettings(activity, args.kind)) })
  }

  @Command
  fun setOverlay(invoke: Invoke) {
    val args = invoke.parseArgs(FlagArgs::class.java)
    val ctx = activity.applicationContext
    if (!args.enabled) {
      invoke.resolve(JSObject().apply { put("ok", PortalusOverlayService.disable(ctx)) })
      return
    }
    if (!PortalusRuntime.hasOverlay(ctx)) {
      PortalusRuntime.openSettings(activity, "overlay")
      invoke.resolve(JSObject().apply { put("ok", false); put("needsPermission", true) })
      return
    }
    PortalusOverlayService.requestEnable(ctx) { ok ->
      main.post { invoke.resolve(JSObject().apply { put("ok", ok) }) }
    }
  }

  @Command
  fun setStartup(invoke: Invoke) {
    val args = invoke.parseArgs(FlagArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusRuntime.setStartupEnabled(activity, args.enabled)) })
  }

  @Command
  fun setAppearance(invoke: Invoke) {
    val args = invoke.parseArgs(AppearanceArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusRuntime.setAppearance(activity, args.theme, args.color, args.style)) })
  }

  @Command
  fun media(invoke: Invoke) {
    val ret = JSObject()
    PortalusMedia.snapshot(activity.applicationContext).forEach { (k, v) -> ret.put(k, v) }
    invoke.resolve(ret)
  }

  @Command
  fun mediaAction(invoke: Invoke) {
    val args = invoke.parseArgs(KindArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusMedia.action(activity.applicationContext, args.kind)) })
  }

  @Command
  fun notifications(invoke: Invoke) {
    val items = JSArray()
    PortalusNotificationListener.snapshot(activity.applicationContext).forEach { items.put(JSONObject(it)) }
    invoke.resolve(JSObject().apply { put("items", items) })
  }

  @Command
  fun audioDevices(invoke: Invoke) {
    val items = JSArray()
    PortalusMedia.audioDevices(activity.applicationContext).forEach { items.put(JSONObject(it)) }
    invoke.resolve(JSObject().apply { put("items", items) })
  }

  /** Opens a launcher app whose label best matches the query. Only launcher activities are reachable. */
  @Command
  fun openApp(invoke: Invoke) {
    val query = invoke.parseArgs(TextArgs::class.java).text.trim().lowercase()
    if (query.isEmpty()) { invoke.resolve(JSObject().apply { put("ok", false) }); return }
    if (PortalusRuntime.launchApp(activity, query)) { invoke.resolve(JSObject().apply { put("ok", true); put("name", query) }); return }
    val pm = activity.packageManager
    val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    @Suppress("DEPRECATION")
    val apps = pm.queryIntentActivities(launcher, 0).map { it to it.loadLabel(pm).toString() }
    val best = apps.minByOrNull { (_, label) ->
      val l = label.lowercase()
      when { l == query -> 0; l.startsWith(query) -> 1; l.contains(query) -> 2; query.contains(l) -> 3; else -> 99 }
    }
    val score = best?.second?.lowercase()?.let { l -> l == query || l.contains(query) || query.contains(l) } ?: false
    if (best == null || !score) { invoke.resolve(JSObject().apply { put("ok", false) }); return }
    val info = best.first.activityInfo
    val ok = runCatching {
      activity.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        .setClassName(info.packageName, info.name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.isSuccess
    invoke.resolve(JSObject().apply { put("ok", ok); put("name", best.second) })
  }

  @Command
  fun apps(invoke: Invoke) {
    val pm = activity.packageManager
    @Suppress("DEPRECATION")
    val list = pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
      .map { it.loadLabel(pm).toString() }.distinct().sorted()
    val items = JSArray()
    list.forEach { items.put(it) }
    invoke.resolve(JSObject().apply { put("items", items) })
  }

  @Command
  fun speak(invoke: Invoke) {
    val text = invoke.parseArgs(TextArgs::class.java).text.take(3900)
    controller().speak(text) { ok -> main.post { invoke.resolve(JSObject().apply { put("ok", ok) }) } }
  }

  @Command
  fun listen(invoke: Invoke) {
    if (!PortalusRuntime.hasMicrophone(activity)) {
      ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.RECORD_AUDIO), 4822)
      invoke.reject("microphone")
      return
    }
    settleListen(null, "replaced")
    pendingListen = invoke
    if (!controller().startListening()) settleListen(null, "Speech recognition is unavailable")
  }

  @Command
  fun stopListening(invoke: Invoke) {
    speech?.stopListening()
    settleListen("", null)
    invoke.resolve(JSObject().apply { put("ok", true) })
  }

  @Command
  fun reply(invoke: Invoke) {
    val args = invoke.parseArgs(ReplyArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusNotificationListener.reply(activity.applicationContext, args.id, args.text)) })
  }

  @Command
  fun dismiss(invoke: Invoke) {
    val args = invoke.parseArgs(ReplyArgs::class.java)
    invoke.resolve(JSObject().apply { put("ok", PortalusNotificationListener.dismiss(args.id)) })
  }

  /** Answers or ends the ringing call. Needs ANSWER_PHONE_CALLS, requested on first use. */
  @Command
  fun call(invoke: Invoke) {
    val action = invoke.parseArgs(KindArgs::class.java).kind
    if (ActivityCompat.checkSelfPermission(activity, Manifest.permission.ANSWER_PHONE_CALLS) != PackageManager.PERMISSION_GRANTED) {
      ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.ANSWER_PHONE_CALLS), 4823)
      invoke.resolve(JSObject().apply { put("ok", false); put("needsPermission", true) })
      return
    }
    val telecom = activity.getSystemService(android.content.Context.TELECOM_SERVICE) as android.telecom.TelecomManager
    val ok = runCatching {
      when (action) {
        "answer" -> { @Suppress("DEPRECATION") telecom.acceptRingingCall(); true }
        "end" -> if (Build.VERSION.SDK_INT >= 28) { @Suppress("DEPRECATION") telecom.endCall() } else false
        else -> false
      }
    }.getOrDefault(false)
    invoke.resolve(JSObject().apply { put("ok", ok) })
  }

  /** Saves a file received from the PC into the public Downloads/Portalus folder. */
  @Command
  fun saveFile(invoke: Invoke) {
    val args = invoke.parseArgs(FileArgs::class.java)
    val name = args.name.replace(Regex("[\\\\/:*?\"<>|]"), "_").take(120).ifBlank { "file" }
    val bytes = runCatching { android.util.Base64.decode(args.base64, android.util.Base64.DEFAULT) }.getOrNull()
    if (bytes == null) { invoke.reject("decode"); return }
    val result = runCatching {
      if (Build.VERSION.SDK_INT >= 29) {
        val values = android.content.ContentValues().apply {
          put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name)
          put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Portalus")
        }
        val resolver = activity.contentResolver
        val uri = resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("insert")
        resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("open")
        "Download/Portalus/$name"
      } else {
        val dir = java.io.File(activity.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS), "Portalus").apply { mkdirs() }
        val file = java.io.File(dir, name)
        file.writeBytes(bytes)
        file.absolutePath
      }
    }
    result.onSuccess { path -> invoke.resolve(JSObject().apply { put("path", path) }) }
      .onFailure { invoke.reject(it.message ?: "save failed") }
  }
}
