# Windows native floating dynamic island в Electron: факты и ограничения

Отчёт для Portalrolls / публичного репозитория `Portalus-Assistent`. Здесь только подтверждённые API и ограничения; application code не приводится.

## Окно «острова»

Electron даёт часть требуемой оболочки напрямую: `BrowserWindow` поддерживает прозрачность, `setAlwaysOnTop()` для режима поверх обычных окон, `setSkipTaskbar()` для исключения из панели задач, `setIgnoreMouseEvents()` для click-through и `getNativeWindowHandle()` для получения Windows `HWND`. Важно не смешивать свойства: `setAlwaysOnTop()` оставляет окно обычным, потенциально фокусируемым; для гарантированно нефокусируемого top-level окна нужен native Windows стиль `WS_EX_NOACTIVATE`. На уровне Win32 `WS_EX_TOPMOST` держит окно выше нетоповых окон, `WS_EX_LAYERED` предназначен для layered window, `WS_EX_NOACTIVATE` запрещает активацию кликом и клавиатурной навигацией, а `WS_EX_TOOLWINDOW` убирает окно из taskbar и Alt+Tab. `WS_EX_TRANSPARENT` означает порядок отрисовки среди sibling-окон, а не универсальную прозрачность рабочего стола; визуальную прозрачность следует получать через layered/compositor-механизм, не приписывая `WS_EX_TRANSPARENT` лишних свойств. [1] [2]

`setIgnoreMouseEvents(true)` передаёт мышиные события окну под островом, но если само окно уже имеет фокус, клавиатурные события оно продолжит получать. В Electron отдельно отмечено ограничение UIPI: forwarding может временно не работать, когда активное окно имеет более высокий integrity level, например Task Manager или установщик. Повышение привилегий не должно быть способом по умолчанию: это меняет модель безопасности и не требуется для обычного overlay. [1]

## Трей и запуск при входе

Системный трей реализуется Electron `Tray`: иконка, tooltip, контекстное меню и Windows balloon notifications — штатные функции. Для Windows рекомендуется ICO. При подписанном executable GUID трей-иконки устойчиво связывается с подписью; для неподписанного — с путём executable, поэтому смена пути ломает прежнюю привязку. [3]

Запуск при входе поддерживает `app.setLoginItemSettings({openAtLogin, path, args, enabled, name})`. На Windows Electron меняет startup-approved registry entry; `enabled` также отражается в Task Manager и Windows Settings. Для проверки есть `getLoginItemSettings()`, включая `executableWillLaunchAtLogin` и сведения о launch items. Следовательно, это настройка автозапуска, а не обход политики Windows; пользователь/администратор может её отключить. [4]

## Глобальный F8+G

`RegisterHotKey` — настоящий system-wide механизм, но его контракт — модификаторы `ALT`, `CTRL`, `SHIFT`, `WIN` плюс одна virtual-key. F8+G как последовательность или chord из двух обычных клавиш этим API напрямую не выражается; регистрации могут также конфликтовать с уже занятым shortcut. Electron `globalShortcut` — удобная оболочка OS-регистрации, возвращает `false` при занятом accelerator и не гарантирует регистрацию. Поэтому exact F8+G требует отдельного распознавания состояний клавиш, а не выдуманного accelerator-имени. [5] [6]

Подход с `WH_KEYBOARD_LL` через `SetWindowsHookEx(WH_KEYBOARD_LL, ...)` действительно наблюдает low-level keyboard events глобально в текущем desktop. Native callback работает в контексте потока, установившего hook; этому потоку нужен message loop. Нельзя блокировать callback: с Windows 10 версии 1709 максимальный `LowLevelHooksTimeout` — 1 секунда, а после timeout hook может быть молча удалён. Microsoft рекомендует быстро передавать работу worker-потоку и отдельно указывает Raw Input как обычно более эффективный вариант для асинхронного мониторинга. Hook нужно снимать через `UnhookWindowsHookEx`, а цепочку — продолжать через `CallNextHookEx`, если событие не поглощается. [7] [8]

Альтернатива polling — `GetAsyncKeyState(VK_F8)` и `GetAsyncKeyState('G')`: старший бит показывает, нажата ли клавиша в момент вызова. Младший «была нажата после предыдущего вызова» ненадёжен из-за конкуренции приложений и не должен быть основой детектора. Результат также может быть нулевым из-за неактивного desktop или UIPI. Polling поэтому требует своего интервала, debounce/edge detection и явного определения, что считать одновременным удержанием; это не готовая системная регистрация F8+G. [9]

## Media GSMTC

Официальный WinRT API `GlobalSystemMediaTransportControlsSessionManager` предоставляет доступ к playback sessions, интегрированным с SystemMediaTransportControls, включая текущую и все доступные сессии, а также события смены current session и списка sessions. Минимальная поддерживаемая платформа — Windows 10 version 1809 (build 17763); в документации указана capability `globalMediaControl`. Для Electron это означает native/WinRT bridge (например, отдельный native helper или Node native addon), а не гарантированно достаточный чистый Web API. Сессия доступна только если конкретный проигрыватель интегрировался с GSMTC; универсальный контроль любого процесса из этого не следует. [10]

## Безопасный список процессов и запрет произвольного shell

Для read-only списка процессов документированный Win32 путь — `CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)` и затем `Process32First`/`Process32Next`; snapshot доступен только для чтения. Для полного image path можно использовать `QueryFullProcessImageName`. Снимок может не открыть Idle/CSRSS из-за access denied, а операции с модулями имеют дополнительные bitness/ошибки `ERROR_PARTIAL_COPY` и `ERROR_BAD_LENGTH`; UI должен показывать частичный/недоступный результат, а не выдавать его за полный. [11]

AI-слой не должен выполнять произвольные shell-команды, `child_process` или принимать команды процесса из непроверенного renderer. Electron прямо рекомендует не использовать `shell.openExternal` с непроверенным содержимым, отключать Node integration для remote content, включать context isolation и sandbox, валидировать sender всех IPC-сообщений и ограничивать навигацию. Для этой функции разумен allowlist read-only native API: перечисление процессов, метаданные и явно подтверждённые пользователем действия; никаких `taskkill`, PowerShell или запуска произвольных путей из ответа модели. [12]

## Микрофон, наушники и статус устройств

Win32 Core Audio `IMMDeviceEnumerator` перечисляет audio endpoint devices через `EnumAudioEndpoints`, получает default endpoint через `GetDefaultAudioEndpoint`, может подписать `IMMNotificationClient` на изменения. `IMMDevice::GetState` и `DEVICE_STATE_*` различают `ACTIVE`, `DISABLED`, `NOTPRESENT`, `UNPLUGGED`. Это даёт честный статус наличия/подключения endpoint и изменения устройств. [13] [14]

Эти API сами по себе не доказывают, что микрофон сейчас используется приложением, и не классифицируют endpoint как «наушники» с абсолютной точностью. Можно показать выбранный capture/render endpoint и его state; надпись «mic in use» требует отдельного подтверждённого механизма захвата/приватности и должна иметь состояние `unknown`, если доказательства нет. Не следует приравнивать `DEVICE_STATE_ACTIVE` к «микрофон слушает» или наличие render endpoint к факту надетых наушников.

Доступ к микрофону — privacy-sensitive. Для Windows 11 24H2+ Microsoft документирует granular policies для unpackaged Win32 apps: пользовательские privacy settings и enterprise Force Allow/Force Deny; для неподписанного приложения отдельные app-specific namespace entries не применяются, а действуют unsigned-app policies/fallback. Это политика доступа, не API, которое безусловно сообщает «разрешено и используется». Если приложение реально открывает capture stream, оно должно корректно обрабатывать запрет/consent и не обещать статус при отсутствии разрешения. [15]

## Практический итог

Реалистичная граница MVP: Electron overlay + native HWND style adjustment для `NOACTIVATE`/layered поведения, Electron Tray, `setLoginItemSettings`, native keyboard bridge для exact F8+G (hook или polling с ограничениями), WinRT GSMTC bridge с capability, read-only Toolhelp process enumeration, Core Audio endpoint enumeration/state и явные `unknown` для неподтверждённого «mic in use». Нельзя обещать exact F8+G через обычный Electron accelerator, универсальный GSMTC для неинтегрированных плееров, полный список/доступ ко всем защищённым процессам или достоверное «микрофон используется» только по endpoint state. Произвольный shell от AI исключён архитектурно.

## References

[1]: https://www.electronjs.org/docs/latest/api/browser-window "Electron BrowserWindow API"
[2]: https://learn.microsoft.com/en-us/windows/win32/winmsg/extended-window-styles "Extended Window Styles"
[3]: https://www.electronjs.org/docs/latest/api/tray "Electron Tray API"
[4]: https://www.electronjs.org/docs/latest/api/app "Electron app API: setLoginItemSettings"
[5]: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey "RegisterHotKey function"
[6]: https://www.electronjs.org/docs/latest/api/global-shortcut "Electron globalShortcut API"
[7]: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowshookexa "SetWindowsHookExA function"
[8]: https://learn.microsoft.com/en-us/windows/win32/winmsg/lowlevelkeyboardproc "LowLevelKeyboardProc function"
[9]: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getasynckeystate "GetAsyncKeyState function"
[10]: https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager?view=winrt-28000 "Global System Media Transport Controls Session Manager Class"
[11]: https://learn.microsoft.com/en-us/windows/win32/api/tlhelp32/nf-tlhelp32-createtoolhelp32snapshot "CreateToolhelp32Snapshot function"
[12]: https://www.electronjs.org/docs/latest/tutorial/security "Electron Security Recommendations"
[13]: https://learn.microsoft.com/en-us/windows/win32/api/mmdeviceapi/nn-mmdeviceapi-immdeviceenumerator "IMMDeviceEnumerator interface"
[14]: https://learn.microsoft.com/en-us/windows/win32/coreaudio/device-state-xxx-constants "DEVICE_STATE_XXX Constants"
[15]: https://learn.microsoft.com/en-us/windows/client-management/manage-desktop-app-privacy-access "Manage camera, microphone, and location access for desktop apps"
