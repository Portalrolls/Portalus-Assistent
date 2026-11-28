# Android native dynamic island overlay для Portalus-Assistent

## Вывод

Для Portalus-Assistent это не «Expo Go-фича», а нативная Android-архитектура: собственный Kotlin-модуль/сервис, manifest-компоненты, пользовательски выданные специальные доступы и development/release build. Самый рискованный элемент — использование `AccessibilityService` как глобального перехватчика громкости: API это технически предусматривает, но Android и Google Play разрешают Accessibility API только для узко обоснованной помощи пользователям с инвалидностью либо для узкой детерминированной автоматизации с обязательным disclosure/consent и декларацией Play. Обычный ассистент/лаунчер/монитор не считается accessibility tool. [1] [2]

## 1. Expo, Kotlin и Expo Go

- Expo Modules API позволяет писать Kotlin-модули и native views. Для одного приложения рекомендован local Expo module; изменения `AndroidManifest.xml` и другой native-конфигурации следует вносить через config plugin, особенно при Continuous Native Generation. [8]
- Expo Go может использовать только native libraries, уже включённые в Expo SDK, либо библиотеки без собственного native code. AccessibilityService, BroadcastReceiver, foreground service и собственный overlay-модуль в Expo Go не появятся. Нужен development build (или production/release build) с native project/config plugin; тестирование — на собранном APK/AAB, не в Expo Go. [8]
- Следовательно, JS/React Native должен быть UI/bridge-слоем, а Android lifecycle и долговечные сервисы должны жить в Kotlin. Не следует рассчитывать, что JS runtime будет постоянно активен после выгрузки приложения.

## 2. AccessibilityService и Volume Up/Down

- Сервис объявляется как Android service с action `android.accessibilityservice.AccessibilityService` и permission `android.permission.BIND_ACCESSIBILITY_SERVICE`; system bind происходит только после явного включения пользователем в Settings. Жизненным циклом управляет система. [1] [2]
- Для key filtering в `AccessibilityServiceInfo` существуют точные элементы `android:canRequestFilterKeyEvents`, capability `CAPABILITY_CAN_REQUEST_FILTER_KEY_EVENTS` и flag `FLAG_REQUEST_FILTER_KEY_EVENTS`. Реализация переопределяет protected `AccessibilityService.onKeyEvent(KeyEvent)`. [3] [4]
- В обработчике можно проверять `KeyEvent.KEYCODE_VOLUME_UP` и `KeyEvent.KEYCODE_VOLUME_DOWN`; возврат `true` означает, что событие обработано сервисом, а `false` — что сервис его не обработал. Но это не обещает одинакового поведения на каждом OEM/версии Android: системные аппаратные клавиши и policy устройства остаются системными событиями, поэтому требуется проверка на целевых устройствах.
- Не следует путать `FLAG_REQUEST_FILTER_KEY_EVENTS` с `FLAG_ENABLE_ACCESSIBILITY_VOLUME`: последний относится к `STREAM_ACCESSIBILITY` и управлению громкостью accessibility-аудио, а не к перехвату аппаратных Volume Up/Down. [2] [3]
- Фильтрация клавиш означает доступ к глобальному input stream и поэтому усиливает privacy/policy-риск. Не запрашивайте `canRetrieveWindowContent`, package-wide события или другие возможности без необходимости.
- AccessibilityService сам может рисовать accessibility overlays, включая display/window overlays через `attachAccessibilityOverlayToDisplay()` и `attachAccessibilityOverlayToWindow()`. Это отдельный механизм от обычного `TYPE_APPLICATION_OVERLAY`; его назначение в Android docs — визуальная помощь/интерактивные элементы accessibility service. [1]

## 3. `TYPE_APPLICATION_OVERLAY` и foreground service

- Для обычного окна поверх других приложений используется `WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY` (API 26+), а для его создания требуется специальный доступ `Manifest.permission.SYSTEM_ALERT_WINDOW`; проверка выполняется через `Settings.canDrawOverlays(context)`. [5] [6]
- `TYPE_APPLICATION_OVERLAY` заменяет старые системные alert window types для обычных приложений. Это не системное окно: Android может изменять его важность/видимость, а некоторые системные экраны и OEM policy могут скрывать или ограничивать overlay. [5]
- Foreground service — отдельный компонент. Он обязан показывать заметное пользователю foreground notification и должен использоваться только для видимой пользователю длительной работы. Для Android 14+ у каждого FGS должен быть заявлен подходящий foreground-service type и соответствующая permission; тип нельзя выбирать фиктивно. [7]
- На Android 12+ запуск FGS из background обычно запрещён и может дать `ForegroundServiceStartNotAllowedException`; есть исключения, включая `BOOT_COMPLETED`, но с новыми ограничениями. [10]
- На Android 15 для background-запуска по исключению `SYSTEM_ALERT_WINDOW` недостаточно одной permission: должна быть и реально видимая `TYPE_APPLICATION_OVERLAY`-window до запуска FGS. [11] Это важно для порядка инициализации: overlay visibility нельзя считать автоматически гарантированной.
- Если сервис предназначен только для короткого показа volume UI, постоянный FGS не следует считать автоматически оправданным: нужна заметная ongoing notification и корректное объяснение пользователю. AccessibilityService, управляемый системой после user enable, и FGS — разные механизмы; один не отменяет требования другого.

## 4. Boot receiver и перезапуск

- Для `ACTION_BOOT_COMPLETED` нужен `RECEIVE_BOOT_COMPLETED`; Android docs также подчёркивают, что этот broadcast работает только после того, как пользователь хотя бы один раз запустил приложение. Alarm/receiver не «восстанавливаются магически» до первого запуска. [9]
- Все alarms отменяются при выключении/перезагрузке, поэтому receiver должен пересоздать только нужные расписания. Практично включать boot receiver программно только когда пользователь активировал соответствующую функцию, чтобы не запускать его без необходимости. [9]
- Android 12+ допускает FGS-start из `BOOT_COMPLETED` как исключение общего background-start запрета, но Android 14/15 запрещают из `BOOT_COMPLETED` запуск ряда FGS types. Для target Android 15 список включает `dataSync`, `camera`, `mediaPlayback`, `phoneCall`, `mediaProjection`, `microphone`; попытка вызывает `ForegroundServiceStartNotAllowedException`. [10] [11]
- В report не следует утверждать, что любой overlay FGS можно безопасно запустить на boot: разрешённость зависит от declared FGS type, targetSdk, версии Android и наличия видимого overlay для Android 15. Сам `AccessibilityService` не должен запускаться BroadcastReceiver-ом: его включение делает пользователь в Settings.

## 5. NotificationListenerService и media session

- Notification listener объявляется с permission `android.permission.BIND_NOTIFICATION_LISTENER_SERVICE` и action `android.service.notification.NotificationListenerService`. Операции следует выполнять после `onListenerConnected()`; до него безопасно вызывать только `requestRebind()`. Доступ пользователь выдаёт отдельно в системных notification-access settings. [12]
- `MediaSessionManager.getActiveSessions(ComponentName notificationListener)` возвращает активные media controllers, если приложение имеет `MEDIA_CONTENT_CONTROL` либо является enabled notification listener и передаёт ComponentName своего listener. Аналогично `getMediaKeyEventSession()` требует эту permission или enabled listener; иначе возможен `SecurityException`. [13]
- Это не означает доступ к произвольному аудиопотоку или записи микрофона. Речь идёт о опубликованных media sessions/metadata/controllers. Для управления чужими сессиями нужно соблюдать их security/trust checks; не обещайте поддержку приложений, которые не публикуют корректную media session.
- `MediaSession2` token-listener APIs в текущем reference помечены deprecated начиная с API 37; для нового media-session функционала Android reference рекомендует AndroidX Media3 Session Library. [13]

## 6. Alarms и разрешения

- Для неточных расписаний используйте обычные `AlarmManager` API; exact alarms нужны лишь для user-facing функций, которым действительно нужна точность. `setExact()`, `setExactAndAllowWhileIdle()` и `setAlarmClock()` имеют разную стоимость/поведение. [9]
- Для target Android 12+ exact alarm требует special app access `SCHEDULE_EXACT_ALARM`; на target Android 13+ можно заявить `SCHEDULE_EXACT_ALARM` или `USE_EXACT_ALARM`, но они выдаются по-разному. `USE_EXACT_ALARM` автоматически выдаётся, не отзывается пользователем и ограничен допустимыми use cases/Play policy; `SCHEDULE_EXACT_ALARM` выдаётся пользователем и может быть отозван. [9]
- Перед exact alarm проверяйте `AlarmManager.canScheduleExactAlarms()`. Для запроса пользователю используется `ACTION_REQUEST_SCHEDULE_EXACT_ALARM`. При отзыве `SCHEDULE_EXACT_ALARM` Android останавливает приложение и отменяет будущие exact alarms; нужно обработать `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED` и пересоздать нужные alarms после повторной выдачи. [9]
- Для простого volume overlay exact alarm обычно не является оправданным разрешением. Не добавляйте его только ради автозапуска overlay; это повышает review/privacy burden.

## 7. Package visibility

- При target Android 11/API 30+ queries о других установленных приложениях по умолчанию фильтруются. Это влияет на `queryIntentActivities()`, `getPackageInfo()`, `getInstalledApplications()` и некоторые явные взаимодействия с чужими services. [14]
- Для конкретных intent/package use cases объявляйте минимальные `<queries>` в manifest. `QUERY_ALL_PACKAGES` — редкое исключение и при публикации в Google Play требует approval; список установленных приложений считается personal/sensitive user data. [14]
- NotificationListener/media-session access не является основанием автоматически запрашивать broad package visibility. Запрашивайте visibility только для реально нужных интеграций и документируйте use case.

## 8. Privacy и Google Play Accessibility policy

- Android API reference прямо говорит, что AccessibilityService должен использоваться для помощи пользователям с инвалидностью. Google Play считает accessibility tools только приложения с основной целью поддержки людей с инвалидностью; «general assistant», antivirus, automation tool, monitoring app и launcher не qualify как accessibility tool. [1] [15]
- Для automation допустима только узкая и понятная цель. Автономно инициировать, планировать и исполнять действия/решения запрещено; Google приводит исключение для детерминированной rule-based automation со статическим сценарием, заданным человеком. [15]
- Атрибут `isAccessibilityTool="true"` допустим только если сервис действительно является инструментом помощи людям с инвалидностью и это его основная цель. Факт, что сервис показывает dynamic island, volume UI или media controls, сам по себе такой целью не является. [15]


- Если приложение не является accessibility tool, Play требует отдельное in-app prominent disclosure и affirmative consent: disclosure должна быть показана в нормальном usage flow, описывать данные, доступные через AccessibilityService, и объяснять использование/передачу. Одна запись в privacy policy, store listing или `AccessibilityService_description` недостаточна. [15]
- Для target API 31+ с AccessibilityService требуется заполнить Accessibility declaration form в Play Console; при изменении способа использования API декларацию нужно обновить. Play может запросить видео с открытием приложения, disclosure, согласием, выдачей доступа и демонстрацией core feature. [15]
- Для Portalus-Assistent это release blocker: если основная цель — ассистент/dynamic island, а не доступность для людей с инвалидностью, нельзя безопасно маркировать сервис как `isAccessibilityTool`. Нужно заранее подготовить narrow-purpose rationale, disclosure/consent, Play declaration и проверить, что volume filtering не выходит за заявленную функцию. Это policy-вывод, а не гарантия одобрения.

## Практические границы для публичного репозитория

В документации проекта нужно явно разделить четыре независимых пользовательских доступа: AccessibilityService (включение в Settings), Draw over other apps (`SYSTEM_ALERT_WINDOW`), notification access (NotificationListenerService) и exact alarms, если они вообще нужны. Каждый доступ должен иметь отдельное объяснение, возможность отключения и поведение отказа без скрытого обхода.

Минимальный технический baseline: target/compile SDK следует проверять на актуальном Android SDK; в manifest — только необходимые service/receiver declarations, explicit `android:exported` для компонентов с intent-filter и минимальные `<queries>`. Для Android 15 отдельно тестируются boot-путь, видимость overlay до background FGS start, OEM restrictions, lock screen, Doze, reboot-before-first-launch, revocation всех специальных доступов и отсутствие enabled AccessibilityService.

Не следует обещать «перехват всех системных кнопок», автозапуск после любого reboot, media metadata от каждого проигрывателя или работу в Expo Go. Подтверждённая платформа даёт API-путь, но итог зависит от user grants, targetSdk, конкретной версии Android и OEM policy.

## References

[1]: https://developer.android.com/reference/android/accessibilityservice/AccessibilityService "AccessibilityService API reference"
[2]: https://developer.android.com/guide/topics/ui/accessibility/service "Create an accessibility service"
[3]: https://developer.android.com/reference/android/accessibilityservice/AccessibilityServiceInfo "AccessibilityServiceInfo API reference"
[4]: https://developer.android.com/reference/android/accessibilityservice/AccessibilityService#onKeyEvent(android.view.KeyEvent) "AccessibilityService onKeyEvent API reference"
[5]: https://developer.android.com/reference/android/view/WindowManager.LayoutParams#TYPE_APPLICATION_OVERLAY "WindowManager TYPE_APPLICATION_OVERLAY API reference"
[6]: https://developer.android.com/reference/android/Manifest.permission "Android Manifest permissions API reference"
[7]: https://developer.android.com/develop/background-work/services/fgs "Foreground services overview"
[8]: https://docs.expo.dev/workflow/customizing/ "Expo add custom native code"
[9]: https://developer.android.com/develop/background-work/services/alarms "Android alarms and exact alarm permissions"
[10]: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start "Restrictions on starting a foreground service from the background"
[11]: https://developer.android.com/about/versions/15/behavior-changes-15 "Behavior changes for apps targeting Android 15"
[12]: https://developer.android.com/reference/android/service/notification/NotificationListenerService "NotificationListenerService API reference"
[13]: https://developer.android.com/reference/android/media/session/MediaSessionManager "MediaSessionManager API reference"
[14]: https://developer.android.com/training/package-visibility "Package visibility filtering on Android"
[15]: https://support.google.com/googleplay/android-developer/answer/10964491?hl=en "Google Play use of the AccessibilityService API policy"
