# Portalus Island: ограничения платформ и архитектурный guide

## 1. Короткий вывод

Portalus Island следует проектировать как **нативно-ориентированный companion/overlay**, а не как единый кроссплатформенный always-on агент. Реалистичный общий контракт: компактное состояние, расширенная панель по действию пользователя, медиа/уведомления/таймеры/календарь только при наличии соответствующего системного источника, локальный AI с внешним allowlist-исполнителем и явные разрешения.

Платформенная стратегия различается:

- **Windows** — полноценный desktop overlay через Electron `BrowserWindow` плюс небольшой native bridge для HWND-стилей, сложных горячих клавиш и системных API.
- **Android** — `TYPE_APPLICATION_OVERLAY`, foreground service и, при необходимости, AccessibilityService/NotificationListenerService. Это требует специальных пользовательских доступов и несёт существенные ограничения Android 14/15 и Google Play.
- **iOS** — не постоянный overlay, а foreground-приложение, Live Activity/Dynamic Island, App Intents/Shortcuts и ограниченные фоновые задачи. Перехват глобальных клавиш и скрытое постоянное прослушивание не являются допустимой моделью.

Нельзя обещать единую функцию «остров всегда поверх всего, глобально слушает клавиши/микрофон и управляет любым приложением» на всех ОС.

## 2. Общий state contract и capability model

Рекомендуемый контракт состояний: `idle`, `compact`, `expanded`, `stacked`, `finished`. `compact` показывает один главный факт; `expanded` — детали и максимум 2–3 действия; `stacked` используется для нескольких карточек; `finished` закрывает задачу или переводит её в историю.

Должна существовать отдельная capability matrix, например:

| Возможность | Требование к источнику | Правило UI |
|---|---|---|
| Media | системная media-session интеграция | Показывать play/pause/next только если действие поддерживается источником |
| Notifications | системный notification access/listener | Не обещать чтение всех уведомлений без пользовательского доступа |
| Timers | локальный планировщик/системный scheduler | Учитывать ограничения фонового запуска и exact alarms |
| Calendar | явный calendar provider/API | Не считать наличие приложения календаря доказательством доступа к данным |
| Microphone/voice | permission и аудио API | Всегда отображать состояние разрешения и активный индикатор |
| App actions | allowlisted native operation | Требовать точное подтверждение рискованной операции вне модели |

Цвет не должен быть единственным каналом состояния. Для текста ориентир WCAG 2.2 AA: контраст минимум 4.5:1 для обычного текста и 3:1 для крупного; минимальный target size — 24×24 CSS px. Для iOS controls следует обеспечить доступную область около 44×44 pt (абсолютный минимум в рекомендациях — 28×28 pt), accessible labels, альтернативы жестам и reduced-motion режим.

Стиль может быть restrained glass/neumorphism, но translucency используется умеренно: плотные материалы предпочтительнее для читаемости, clear/translucent варианты нужно проверять на ярком фоне. Постоянный декоративный glow, repetitive zoom/depth/blur и агрессивный auto-dismiss не следует делать обязательными.

## 3. Windows: Electron + native bridge

### 3.1 Overlay и окно

Electron `BrowserWindow` предоставляет прозрачность, always-on-top, исключение из taskbar, click-through и доступ к native HWND. Для строго нефокусируемого overlay нужен нативный `WS_EX_NOACTIVATE`; `WS_EX_LAYERED` отвечает за layered/transparency-сценарии, а `WS_EX_TOPMOST` — за порядок поверх окон. Это разные роли, их нельзя заменять друг другом.

Рекомендуемое разделение:

1. Electron отвечает за UI, состояние, анимации и безопасный IPC.
2. Нативный Windows bridge отвечает только за HWND-стили, ограниченные горячие клавиши и read-only системные адаптеры.
3. Overlay имеет явное поведение фокуса: click-through в idle/compact, интерактивность только в expanded.

### 3.2 Tray и запуск

Electron Tray подходит для управления приложением из области уведомлений. `app.setLoginItemSettings` поддерживает startup-approved login item, но запуск при входе может быть отключён пользователем или политикой Windows. Поэтому startup — опциональная настройка, а не гарантия.

### 3.3 Горячие клавиши

`RegisterHotKey`/Electron global shortcut покрывают модификаторы ALT/CTRL/SHIFT/WIN и одну virtual-key. Последовательность или chord вроде `F8+G` нельзя надёжно выразить обычным accelerator. Для него нужен `WH_KEYBOARD_LL`, Raw Input, другой native bridge либо polling `GetAsyncKeyState`.

`WH_KEYBOARD_LL` глобален в пределах desktop, требует message loop, быстрого callback, `CallNextHookEx` и обязательного снятия hook. Превышение timeout может привести к молчаливому удалению hook. `GetAsyncKeyState` надёжен для текущего down-state через старший бит; младший «pressed since last call» бит нельзя использовать как единственный детектор.

Горячие клавиши должны иметь fallback, видимый способ отключения и не должны маскироваться под обещание полного контроля клавиатуры.

### 3.4 Media, процессы и аудио

`GSMTC GlobalSystemMediaTransportControlsSessionManager` доступен начиная с Windows 10 1809, требует capability `globalMediaControl` и работает только с проигрывателями, интегрированными с SystemMediaTransportControls. Это не универсальное управление любым аудиоплеером.

Read-only список процессов можно получать через `CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)` и `Process32First/Process32Next`, но защищённые/специальные процессы могут вернуть `access denied` или неполные данные. Нельзя превращать этот адаптер в механизм завершения процессов.

Core Audio (`IMMDeviceEnumerator`, `IMMDevice::GetState`) даёт enumeration endpoints, default endpoint и состояния `ACTIVE`, `DISABLED`, `NOTPRESENT`, `UNPLUGGED`. Состояние endpoint не доказывает фактическое использование микрофона и не является безусловной классификацией «наушники». Windows 11 24H2+ granular privacy policies для desktop microphone apps определяют consent/Force Allow/Force Deny, но это политика доступа, а не универсальный API текущей записи.

### 3.5 Безопасность Electron и AI

Обязательные меры: `contextIsolation`, sandbox, проверка IPC sender и запрет `shell.openExternal` с непроверенными данными. AI не должен получать `child_process`, PowerShell, `taskkill` или произвольные shell-команды. Допустим только внешний детерминированный исполнитель с allowlist read-only операций, валидацией параметров и отдельным подтверждением точной операции пользователем.

## 4. Android: native build, overlay и policy boundaries

### 4.1 Expo и native-код

Expo Go не поддерживает собственные native libraries. Kotlin-модуль, AccessibilityService, BroadcastReceiver, foreground service и overlay требуют development/release build с native configuration через Expo Modules/config plugin. Для проверки таких функций нужен development build/EAS или локальная Android-сборка.

### 4.2 Overlay и фон

`TYPE_APPLICATION_OVERLAY` требует `SYSTEM_ALERT_WINDOW` и проверки `Settings.canDrawOverlays()`. На Android 15 для background FGS-start по SAW также нужна уже видимая overlay window.

AccessibilityService объявляется через `BIND_ACCESSIBILITY_SERVICE` и соответствующий `android.accessibilityservice.AccessibilityService`; включается пользователем в Settings, а не обычным `startService()`. Для фильтрации клавиш нужны `canRequestFilterKeyEvents`/`CAPABILITY_CAN_REQUEST_FILTER_KEY_EVENTS` и `FLAG_REQUEST_FILTER_KEY_EVENTS`; обработчик — `onKeyEvent(KeyEvent)`, где можно проверять `KEYCODE_VOLUME_UP/DOWN`. `FLAG_ENABLE_ACCESSIBILITY_VOLUME` относится к `STREAM_ACCESSIBILITY` и не заменяет key filtering.

Это не разрешение на произвольную автоматизацию. Google Play не считает general assistant, automation tool, monitoring app или launcher accessibility tool автоматически допустимым accessibility use case. Для не-tool приложений нужны prominent disclosure, affirmative consent и Play Accessibility declaration; policy-совместимость необходимо проверять отдельно до публикации.

### 4.3 FGS, boot и данные приложений

Android 14/15 ограничивают запуск foreground service из background и из `BOOT_COMPLETED`; target Android 15 запрещает из boot receiver ряд типов, включая `dataSync`, `camera`, `mediaPlayback`, `phoneCall`, `mediaProjection` и `microphone`. Постоянный агент после перезагрузки нельзя обещать без проверки конкретного типа сервиса и версии ОС.

`NotificationListenerService` требует `BIND_NOTIFICATION_LISTENER_SERVICE` и user-granted notification access. `MediaSessionManager.getActiveSessions`/`getMediaKeyEventSession` допускают enabled notification listener как альтернативу `MEDIA_CONTENT_CONTROL`. Exact alarms требуют `SCHEDULE_EXACT_ALARM` или `USE_EXACT_ALARM` в зависимости от версии, target и use case; следует проверять `canScheduleExactAlarms()`.

Android 11+ фильтрует package visibility. Используйте минимальные `<queries>`; `QUERY_ALL_PACKAGES` в Google Play требует approval. Нельзя обещать полный список установленных приложений как обычную функцию.

## 5. iOS: Dynamic Island как Live Activity, не overlay

ActivityKit (iOS 16.1+) управляет Live Activities на Lock Screen и в Dynamic Island. UI реализуется в Widget Extension через WidgetKit/SwiftUI; обновления идут через ActivityKit или ActivityKit push notifications. Одна активность должна иметь `compact`, `minimal`, `expanded` и Lock Screen представления. В compact следует показывать один главный факт, учитывать узкую ширину и использовать tap для перехода к detail; touch-and-hold раскрывает expanded.

Live Activities предназначены для конечных задач с важной glanceable-информацией и обычно живут до восьми часов. Это не произвольный always-on overlay. Активность должна завершаться после окончания задачи, не использоваться для рекламы и осторожно показывать чувствительные данные. Static/dynamic payload ограничен совокупно 4 KB, а активная Live Activity сама по себе не получает сеть или location updates напрямую.

`BGAppRefreshTask`/`BGProcessingTask` запускаются по решению системы; для app refresh Apple указывает ориентир до 30 секунд. Background push не гарантирует немедленный запуск и rate-limited при частоте свыше трёх в час. `BGContinuedProcessingTask` продолжает начатую пользователем foreground-задачу, но не превращает приложение в постоянного агента.

Публичного API для глобального перехвата Volume Up/Down нет; App Store Review Guideline 2.5.9 запрещает менять или отключать эти клавиши и Ring/Silent. `canOpenURL` проверяет только конкретные URL schemes, требует `LSApplicationQueriesSchemes` и не является API перечисления установленных приложений; для приложений, собранных с iOS 27 SDK, Apple указывает максимум 25 entries.

Микрофон требует `NSMicrophoneUsageDescription` и явного permission через `AVAudioApplication`/`AVAudioSession`; без purpose string приложение завершается. Apple требует explicit consent и ясный визуальный/звуковой индикатор при записи или логировании пользовательского ввода. Скрытое непрерывное прослушивание не является допустимой моделью.

Практический маршрут Expo: `expo-widgets` config plugin для widgets/Live Activities, App Group, push notifications, frequent updates и push-token events; при необходимости собственный Swift ActivityKit/Widget Extension связывается с React Native через Expo Modules API. Config plugin меняет native targets/entitlements во время `expo prebuild`; native modules/extensions требуют development build/EAS или локальную iOS сборку, не Expo Go.

## 6. AI, voice и генеративные операции

Ollama local API по умолчанию работает на `http://localhost:11434` без authentication. Cloud/direct `ollama.com` API требует `Authorization: Bearer API key`; ключи нельзя встраивать в public repo. OpenAI-compatible routes включают `/v1/chat/completions`, `/v1/responses`, `/v1/models`, `/v1/audio/transcriptions` и `/v1/audio/speech`, но возможности зависят от модели; stateful `previous_response_id`/conversation в Responses API не поддерживаются.

Transcription принимает WAV до 512 MB и 2 часов. Speech synthesis по умолчанию выдаёт 16-bit mono 24 kHz WAV; неподдерживаемые значения возвращают HTTP 400. Для production нужен fallback: Windows `SpeechSynthesizer` с установленными Microsoft-signed voices, Android `SpeechRecognizer` с `RECORD_AUDIO` и обязательным `destroy()`, iOS Speech framework и `AVSpeechSynthesizer`. Android-распознавание может отправлять аудио на remote servers; on-device availability проверяется отдельно. Windows on-device Speech Recognition API экспериментален, требует Windows 11 24H2+ и может скачать модель on demand.

ComfyUI интегрируется как отдельный сервис: `POST /prompt` ставит валидированный workflow в очередь, `GET /history/{prompt_id}` получает результат, `GET /view` выдаёт изображение, `/ws` передаёт progress/execution events. Workflow должен быть allowlisted и валидироваться вне LLM.

Prompt injection бывает прямой и косвенной. Prompt labels и deny-lists не являются security boundary. Tool permissions, parameter validation, least privilege и exact human approval должны исполняться вне модели. Если нет поискового API, UI должен честно открыть браузер или сообщить об отсутствии поиска; не следует симулировать результаты. Официальный Google Custom Search JSON API требует Programmable Search Engine и API key и закрыт для новых клиентов.

## 7. Что требует проверки на реальных устройствах

### Windows device matrix

Нужно проверить на Windows 10 и Windows 11, включая Windows 11 24H2:

- фактическое поведение `WS_EX_NOACTIVATE`, layered/topmost/click-through при смене фокуса, fullscreen и нескольких мониторах;
- DPI/scaling, разные частоты обновления, сон/пробуждение, UAC/защищённые окна и запуск packaged/unpackaged Electron;
- регистрацию и снятие `WH_KEYBOARD_LL`, timeout/нагрузку callback, F8+G, раскладки клавиатуры и конфликт горячих клавиш;
- Tray, startup policy, notification behavior и доступность Windows SMTC у конкретных проигрывателей;
- Toolhelp access denied на защищённых процессах и реальное состояние Core Audio endpoints;
- microphone privacy policies, consent/Force Allow/Force Deny и отсутствие ложного вывода «микрофон используется».

### Android device matrix

Нужно проверить минимум Android 14 и Android 15 на реальных устройствах разных производителей:

- выдачу/revocation `SYSTEM_ALERT_WINDOW`, видимость overlay и поведение при блокировке/разблокировке;
- AccessibilityService включение пользователем, volume key filtering, конфликт с системной навигацией и battery/background restrictions;
- foreground service notification, ограничения запуска из background и поведение после `BOOT_COMPLETED`;
- NotificationListenerService, active media sessions и корректность `canScheduleExactAlarms()`;
- package visibility с минимальным `<queries>` и Play Console policy/declaration;
- размеры, вырезы, жесты, rotation, accessibility services, talkback и reduced-motion.

### Apple device matrix

Нужно проверить физические iPhone с Dynamic Island и без неё, минимум на актуальных поддерживаемых версиях iOS:

- все Live Activity представления: compact, minimal, expanded, Lock Screen; узкую ширину и несколько активностей;
- lifecycle start/update/end, APNs push, rate limiting, payload 4 KB и завершение после окончания задачи;
- поведение после force-quit, перезагрузки, Low Power Mode, Focus, плохой сети и ограничений background tasks;
- App Group, Widget Extension, entitlements и сборку через development build/EAS;
- microphone permission, индикаторы записи, Speech/AVAudio fallback и отказ в доступе;
- VoiceOver, Dynamic Type, contrast, touch targets, reduced motion и чувствительные данные.

Эти тесты нельзя заменить браузером или Expo Go: ключевые свойства зависят от native window manager, OS policy, permission state, OEM-прошивки и App Store/Play policy.

## 8. Источники

### Windows

- [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)
- [Windows extended window styles](https://learn.microsoft.com/en-us/windows/win32/winmsg/extended-window-styles)
- [Electron Tray](https://www.electronjs.org/docs/latest/api/tray)
- [Electron app](https://www.electronjs.org/docs/latest/api/app)
- [RegisterHotKey](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey)
- [Electron globalShortcut](https://www.electronjs.org/docs/latest/api/global-shortcut)
- [SetWindowsHookEx](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowshookexa)
- [LowLevelKeyboardProc](https://learn.microsoft.com/en-us/windows/win32/winmsg/lowlevelkeyboardproc)
- [GetAsyncKeyState](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getasynckeystate)
- [GSMTC session manager](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager?view=winrt-28000)
- [CreateToolhelp32Snapshot](https://learn.microsoft.com/en-us/windows/win32/api/tlhelp32/nf-tlhelp32-createtoolhelp32snapshot)
- [Electron security](https://www.electronjs.org/docs/latest/tutorial/security)
- [IMMDeviceEnumerator](https://learn.microsoft.com/en-us/windows/win32/api/mmdeviceapi/nn-mmdeviceapi-immdeviceenumerator)
- [Core Audio device states](https://learn.microsoft.com/en-us/windows/win32/coreaudio/device-state-xxx-constants)
- [Desktop app privacy access](https://learn.microsoft.com/en-us/windows/client-management/manage-desktop-app-privacy-access)

### Android

- [AccessibilityService](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService)
- [AccessibilityServiceInfo](https://developer.android.com/reference/android/accessibilityservice/AccessibilityServiceInfo)
- [Accessibility service guide](https://developer.android.com/guide/topics/ui/accessibility/service)
- [TYPE_APPLICATION_OVERLAY](https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_APPLICATION_OVERLAY)
- [Android Manifest permissions](https://developer.android.com/reference/android/Manifest.permission)
- [Foreground services](https://developer.android.com/develop/background-work/services/fgs)
- [Foreground-service background-start restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
- [Android 15 behavior changes](https://developer.android.com/about/versions/15/behavior-changes-15)
- [NotificationListenerService](https://developer.android.com/reference/android/service/notification/NotificationListenerService)
- [MediaSessionManager](https://developer.android.com/reference/android/media/session/MediaSessionManager)
- [Alarms](https://developer.android.com/develop/background-work/services/alarms)
- [Package visibility](https://developer.android.com/training/package-visibility)
- [Expo customizing](https://docs.expo.dev/workflow/customizing/)
- [Google Play Accessibility policy](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)

### iOS

- [ActivityKit](https://developer.apple.com/documentation/activitykit)
- [Displaying Live Activities](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities)
- [App Intents](https://developer.apple.com/documentation/appintents)
- [Live Activities HIG](https://developer.apple.com/design/human-interface-guidelines/live-activities)
- [WidgetKit](https://developer.apple.com/documentation/widgetkit)
- [Background strategy](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app)
- [Long-running background tasks](https://developer.apple.com/documentation/backgroundtasks/performing-long-running-tasks-on-ios-and-ipados)
- [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [canOpenURL](https://developer.apple.com/documentation/uikit/uiapplication/canopenurl(_:))
- [Custom URL schemes](https://developer.apple.com/documentation/xcode/defining-a-custom-url-scheme-for-your-app)
- [Microphone permission](https://developer.apple.com/documentation/avfaudio/avaudioapplication/requestrecordpermission(completionhandler:))
- [Speech](https://developer.apple.com/documentation/speech)
- [Expo widgets](https://docs.expo.dev/versions/latest/sdk/widgets/)
- [Expo Modules](https://docs.expo.dev/modules/overview/)
- [Expo config plugins](https://docs.expo.dev/config-plugins/introduction/)
- [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)

### AI, accessibility и references

- [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility)
- [Ollama authentication](https://docs.ollama.com/api/authentication)
- [ComfyUI server routes](https://docs.comfy.org/development/comfyui-server/comms_routes)
- [ComfyUI API examples](https://docs.comfy.org/development/comfyui-server/api-examples)
- [OWASP LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
- [Windows speech recognition](https://learn.microsoft.com/en-us/windows/ai/apis/speech-recognition)
- [Windows SpeechSynthesizer](https://learn.microsoft.com/en-us/uwp/api/windows.media.speechsynthesis.speechsynthesizer?view=winrt-28000)
- [Android SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer)
- [AVSpeechSynthesizer](https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer)
- [Google Custom Search JSON API](https://developers.google.com/custom-search/v1/overview)
- [dynamic-island-android reference](https://github.com/ajitpal/dynamic-island-android)
- [PILLAR Windows reference](https://github.com/warpirate/pillar-dynamic-island-for-windows)
- [Islet reference](https://github.com/goprocker/Islet)
- [Windows Notification Listener](https://learn.microsoft.com/en-us/windows/uwp/whats-new/windows-10-build-14393)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [Apple Accessibility HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- [Apple Materials HIG](https://developer.apple.com/design/human-interface-guidelines/materials)
