package expo.modules.portalus

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import java.util.Locale
import java.util.UUID

internal class PortalusSpeechController(
  private val context: Context,
  private val emit: (String, Map<String, Any?>) -> Unit
) {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var listening = false
  private var generation = 0
  private var destroyed = false
  private var recognitionTimeout: Runnable? = null
  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var ttsGeneration = 0
  private var pendingSpeech: Pair<String, (Boolean) -> Unit>? = null
  private var ttsTimeout: Runnable? = null

  fun startListening(): Boolean {
    if (destroyed || listening) return false
    if (!PortalusRuntime.hasMicrophone(context)) {
      error("Microphone permission is required. Start listening from the visible app to request it.")
      return false
    }
    val onDeviceAvailable = Build.VERSION.SDK_INT >= 31 &&
      runCatching { SpeechRecognizer.isOnDeviceRecognitionAvailable(context) }.getOrDefault(false)
    val engine = runCatching {
      if (onDeviceAvailable && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      else SpeechRecognizer.createSpeechRecognizer(context)
    }.getOrNull()
    if (engine == null) {
      error("No speech-recognition service could be initialized on this device.")
      return false
    }
    if (!onDeviceAvailable) {
      // EXTRA_PREFER_OFFLINE is advisory. This warning is emitted before starting any audio.
      error("On-device recognition is unavailable. The system speech recognizer may use a cloud service; offline preference is not a guarantee.")
    }
    generation += 1
    val session = generation
    recognizer = engine
    listening = true
    return runCatching {
      engine.setRecognitionListener(object : RecognitionListener {
        private fun active() = !destroyed && listening && generation == session
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() { if (active()) scheduleRecognitionTimeout(8000) }
        override fun onError(code: Int) {
          if (!active()) return
          cancelRecognition()
          error(errorMessage(code))
        }
        override fun onResults(results: Bundle?) {
          if (!active()) return
          val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            ?.firstOrNull()?.take(2000).orEmpty()
          cancelRecognition()
          if (text.isNotBlank()) emit("onSpeech", mapOf("text" to text, "isFinal" to true))
          else error("No speech was recognized.")
        }
        override fun onPartialResults(partialResults: Bundle?) {
          if (!active()) return
          val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            ?.firstOrNull()?.take(2000).orEmpty()
          if (text.isNotBlank()) emit("onSpeech", mapOf("text" to text, "isFinal" to false))
        }
        override fun onEvent(eventType: Int, params: Bundle?) {}
      })
      val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      }
      engine.startListening(intent)
      scheduleRecognitionTimeout(45000)
      true
    }.getOrElse {
      cancelRecognition()
      error("Speech recognition could not start. Check microphone access and the system recognition service.")
      false
    }
  }

  fun stopListening(): Boolean {
    val engine = recognizer ?: return false
    if (!listening) return false
    return runCatching {
      engine.stopListening()
      scheduleRecognitionTimeout(8000)
      true
    }.getOrElse { cancelRecognition(); error("Speech recognition could not finish."); false }
  }

  private fun scheduleRecognitionTimeout(delay: Long) {
    recognitionTimeout?.let { main.removeCallbacks(it) }
    val timeout = Runnable {
      if (listening) {
        cancelRecognition()
        error("Speech recognition timed out. Tap to try again.")
      }
    }
    recognitionTimeout = timeout
    main.postDelayed(timeout, delay)
  }

  private fun cancelRecognition() {
    generation += 1
    listening = false
    recognitionTimeout?.let { main.removeCallbacks(it) }
    recognitionTimeout = null
    val engine = recognizer
    recognizer = null
    runCatching { engine?.cancel() }
    runCatching { engine?.destroy() }
  }

  fun speak(text: String, callback: (Boolean) -> Unit) {
    if (destroyed || text.isBlank() || text.length > TextToSpeech.getMaxSpeechInputLength() || pendingSpeech != null) {
      callback(false)
      return
    }
    cancelRecognition()
    if (ttsReady) { callback(speakNow(text)); return }
    pendingSpeech = text to callback
    val timeout = Runnable {
      settleSpeech(false)
      closeTts()
      error("Text-to-speech initialization timed out.")
    }
    ttsTimeout = timeout
    main.postDelayed(timeout, 10000)
    if (tts != null) return
    ttsGeneration += 1
    val initialization = ttsGeneration
    runCatching {
      tts = TextToSpeech(context) { status ->
        main.post {
          if (initialization != ttsGeneration) return@post
          if (destroyed || pendingSpeech == null) { closeTts(); return@post }
          val language = if (status == TextToSpeech.SUCCESS) {
            runCatching { tts?.setLanguage(Locale.getDefault()) ?: TextToSpeech.LANG_NOT_SUPPORTED }
              .getOrDefault(TextToSpeech.LANG_NOT_SUPPORTED)
          } else TextToSpeech.LANG_NOT_SUPPORTED
          ttsReady = status == TextToSpeech.SUCCESS && language >= TextToSpeech.LANG_AVAILABLE
          val pending = pendingSpeech
          val accepted = ttsReady && pending != null && speakNow(pending.first)
          settleSpeech(accepted)
          if (!ttsReady) {
            closeTts()
            error("Text-to-speech or the device language is unavailable.")
          }
        }
      }
    }.onFailure {
      settleSpeech(false)
      closeTts()
      error("Text-to-speech could not be initialized.")
    }
  }

  private fun speakNow(text: String): Boolean = runCatching {
    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), UUID.randomUUID().toString()) == TextToSpeech.SUCCESS
  }.getOrDefault(false)

  private fun settleSpeech(success: Boolean) {
    ttsTimeout?.let { main.removeCallbacks(it) }
    ttsTimeout = null
    val pending = pendingSpeech
    pendingSpeech = null
    pending?.second?.let { callback -> runCatching { callback(success) } }
  }

  fun onBackground() {
    val wasListening = listening
    cancelRecognition()
    settleSpeech(false)
    runCatching { tts?.stop() }
    if (!ttsReady) closeTts()
    if (wasListening) error("Speech recognition was stopped when Portalus left the foreground.")
  }

  fun destroy() {
    destroyed = true
    cancelRecognition()
    settleSpeech(false)
    closeTts()
  }

  private fun closeTts() {
    ttsGeneration += 1
    val engine = tts
    tts = null
    ttsReady = false
    runCatching { engine?.stop() }
    runCatching { engine?.shutdown() }
  }

  private fun error(message: String) { if (!destroyed) emit("onSpeechError", mapOf("message" to message)) }

  private fun errorMessage(code: Int): String = when (code) {
    SpeechRecognizer.ERROR_AUDIO -> "The microphone is unavailable."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission was denied or revoked."
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "The speech service could not connect."
    SpeechRecognizer.ERROR_NO_MATCH -> "No speech was recognized."
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "The speech service is busy. Try again."
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech was detected."
    SpeechRecognizer.ERROR_SERVER, SpeechRecognizer.ERROR_CLIENT -> "The system speech service reported an error."
    else -> "Speech recognition is unavailable or failed on this device."
  }
}
