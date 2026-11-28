# Dynamic Island utility: дизайн и ограничения для Portalus-Assistent

## Что заимствовать из первоисточников

**Dynamic Island — не отдельный виджет, а несколько представлений одной живой активности.** В Apple Live Activities система сама выбирает представление для места и устройства: compact состоит из leading и trailing частей, minimal используется при конкуренции активностей, expanded появляется по touch-and-hold, а tap ведёт к связанным деталям приложения [1] [2]. Поэтому для Portalus-Assistent разумна одна модель активности с состояниями `idle → compact → expanded → finished`, а не набор независимых popup-окон.

Apple рекомендует показывать только важное «на один взгляд», использовать активности для задач с началом и концом и не держать их дольше необходимого. Live Activity рассчитана на короткие/средние процессы, обычно до восьми часов; ActivityKit затем автоматически завершает её [1] [2]. Для utility-проекта это прямо подходит к медиасессии, таймеру, фокус-сессии, входящему уведомлению и ближайшей задаче, но не к постоянной ленте рекламы или безграничному dashboard.

В compact-состоянии текст должен быть коротким и устойчивым к узкой ширине. Apple отдельно требует предусматривать вариант, помещающийся в круг 28 pt, и допускает скрытие trailing-части, если пара частей не складывается в единый смысл [1]. Практический контракт для Portalus: compact показывает один главный факт (например, оставшееся время, состояние play/pause или «следующая задача через 12 мин»), expanded добавляет вторичный текст и максимум 2–3 действия.

## Конкретные взаимодействия

- **Медиа:** compact — обложка/пиктограмма, название в сокращённом виде и прогресс; expanded — play/pause, previous/next и seek только если источник действительно поддерживает эти операции. Не обещать единый набор контролов для всех приложений.
- **Таймер/фокус:** compact — countdown и состояние running/paused; expanded — pause/resume, stop и переход к настройке. Таймер должен продолжать жить независимо от раскрытия панели.
- **Уведомление:** compact — app/source + короткий заголовок; expanded — полный доступный текст, dismiss/open и только действия, реально предоставленные источником. Чувствительный текст по умолчанию редактировать или скрывать на lock-screen-подобных поверхностях: Apple предупреждает, что prominent activity может быть видна окружающим [1].
- **Часы/календарь/задачи:** это лучше держать в idle-информационной капсуле или tools/agenda в expanded, а не постоянно вытеснять активные процессы. Для календаря compact — время до ближайшего события и краткое название; expanded — детали и «открыть», без выдуманного API присоединения к встрече.
- **Переходы:** tap по compact открывает связанный detail; long-press/hold раскрывает; явная кнопка Close/Shrink должна дублировать жест. Apple рекомендует альтернативы жестам и простые, знакомые действия [3]. На desktop дополнительно нужны hover/focus/keyboard equivalents.

## Что показывают Android и Windows реализации

Android open-source **dynamic-island-android** демонстрирует рабочую permission-модель для такого utility: Notification access для уведомлений и media sessions, Accessibility service для рисования поверх status bar/lock screen и определения активного приложения; проект явно говорит, что не читает содержимое экрана (`canRetrieveWindowContent=false`) [4]. Его feature-set полезен как reference, но не как гарантия системных возможностей: музыка, звонки, таймеры, быстрые ответы, несколько одновременных активностей и календарный модуль требуют соответствующих разрешений и/или интеграций. Для Portalus следует запрашивать каждое разрешение отдельно и объяснять его цель.

На Windows проект **PILLAR** использует borderless transparent always-on-top overlay; его README перечисляет Windows SMTC для media controls, focus timers, live toast notifications, локальные tasks/notes/agenda, keyboard navigation, screen-reader announcements и reduced-motion [5]. Это хороший минимальный набор utility-модулей, но заявленные функции проекта не являются Windows SDK-контрактом.

**Islet** показывает более агрессивную desktop-модель: hover-to-open, click-away-to-close, hotkeys, media через Windows media controls, timer/Pomodoro/stopwatch и ближайшее событие из private ICS URL [6]. Сам проект отмечает ограничение: для unpackaged app нет общего notification-listener API, поэтому он читает локальную notification database read-only и отдельно меняет/восстанавливает banner-настройки [6]. Microsoft документирует Notification Listener как API доступа к toast notifications, включая уведомления не своего приложения, но это требует платформенной модели и пользовательского доступа [7]. Следовательно, для Portalus-Assistent нужно явно выбрать packaged/UWP/WinRT или fallback с неполным покрытием; не закладывать универсальный listener в desktop web shell.

Android API-уровень также не следует подменять web-поведением: официальный `AccessibilityService` допускает accessibility overlays, прикреплённые к display или window, но retrieval window content — отдельная capability и чувствительная область [8]. Минимизировать permission scope и не запрашивать чтение содержимого окон, если для island оно не нужно.

## Visual direction: restrained glass/neumorphism без градиентов и emoji

Основа — сплошная почти чёрная/тёмная или светлая поверхность с одним тонким border, умеренным blur/translucency только если фон мешает читаемости, и мягкая тень/внутренняя подсветка для depth. Не использовать градиенты, декоративный glow, постоянную анимацию и emoji как семантические индикаторы. Цвет допускается как accent состояния, но состояние должно также иметь текст, форму или icon: WCAG запрещает использовать цвет как единственный способ передачи информации [9].

Apple HIG предупреждает, что прозрачность и material нужно применять экономно: более толстый/непрозрачный материал лучше сохраняет контраст, а clear/translucent требует проверки на ярком фоне и иногда затемняющего слоя [10]. Поэтому glass-эффект — только внешний слой компактной панели; важный текст и controls — на более плотной подложке. Neumorphism использовать лишь как слабую разницу света/тени на контроле, не снижая границы focus и contrast.

Геометрия: pill с одинаковыми concentric margins, короткая leading/trailing композиция и предсказуемое расширение. Expanded не должен «перестраивать» смысл compact; он лишь добавляет детали вокруг тех же anchor-элементов [1].

## Accessibility acceptance criteria

1. **Motion:** при Reduce Motion отключить morph/zoom/bounce и непрерывные decorative loops; оставить мгновенный переход или fade. Apple рекомендует сокращать repetitive animation, depth transitions и blur-in/out [3].
2. **Touch/click targets:** на web соблюдать WCAG 2.2 minimum 24×24 CSS px с достаточным spacing [9]; для мобильного UI ориентироваться на Apple minimum 28×28 pt и рекомендуемый control size 44×44 pt [3]. В icon-only controls обязательны accessible name/tooltip.
3. **Keyboard/screen reader:** compact должен получать focus; Enter/Space раскрывают или активируют primary action, Escape сворачивает/закрывает, стрелки не должны быть единственным способом управления. Для каждой иконки — доступное имя и значение состояния. PILLAR заявляет keyboard navigation и screen-reader announcements как практический ориентир [5].
4. **Contrast:** обычный текст минимум 4.5:1, крупный — 3:1 по WCAG AA [9]; Apple также требует проверять light/dark и Increase Contrast [3]. Не полагаться на blur для разделения текста и фона.
5. **Time and privacy:** не auto-dismiss важные уведомления без возможности открыть историю; Apple отмечает проблему time-boxed controls для пользователей assistive technology [3]. Скрывать чувствительные preview, давать per-source privacy toggle.
6. **Tooltip:** tooltip дополняет, но не заменяет label и не должен быть единственным способом понять icon. Появление — по hover/focus, с задержкой; на touch — через доступное label/help, не через hover.

## Рекомендуемый контракт состояний Portalus-Assistent

- `idle`: узкая спокойная pill; часы или одна выбранная passive-информация, без постоянного шума.
- `compact`: ровно одна приоритетная активность; источник + короткое значение + один state marker.
- `expanded`: детали активности, доступные actions, secondary agenda/tasks; ширина ограничена, текст переносится предсказуемо.
- `stacked`: если активностей несколько, показывать одну primary и счётчик/переключатель; не пытаться одновременно разместить все controls.
- `finished`: explicit success/error state с возможностью открыть history; затем возврат в idle.

Реализационно сначала зафиксировать capability matrix для целевой платформы: media source/API, notification source/API, timer persistence, calendar source и permission state. В дизайне показывать только действия, поддержанные capability конкретного источника. Apple ActivityKit названия (`ActivityAttributes`, `ActivityContentState`, `ActivityConfiguration`, `ActivityKit` start/update/end/push) являются iOS API, а не переносимым API Portalus; на Windows/Android нужны нативные адаптеры [2].

## References

[1]: https://developer.apple.com/design/human-interface-guidelines/live-activities "Apple Human Interface Guidelines: Live Activities"
[2]: https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities "Apple ActivityKit: Displaying live data with Live Activities"
[3]: https://developer.apple.com/design/human-interface-guidelines/accessibility "Apple Human Interface Guidelines: Accessibility"
[4]: https://github.com/ajitpal/dynamic-island-android "dynamic-island-android: open-source Android implementation"
[5]: https://github.com/warpirate/pillar-dynamic-island-for-windows "PILLAR: Dynamic Island for Windows"
[6]: https://github.com/goprocker/Islet "Islet: Dynamic-Island-style pill for Windows"
[7]: https://learn.microsoft.com/en-us/windows/uwp/whats-new/windows-10-build-14393 "Microsoft: What's new in Windows 10 build 14393"
[8]: https://developer.android.com/reference/android/accessibilityservice/AccessibilityService "Android AccessibilityService API reference"
[9]: https://www.w3.org/TR/WCAG22/ "Web Content Accessibility Guidelines (WCAG) 2.2"
[10]: https://developer.apple.com/design/human-interface-guidelines/materials "Apple Human Interface Guidelines: Materials"
