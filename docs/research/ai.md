# Portalus-Assistent: локальный голосовой AI-ассистент

## Вывод для репозитория

Реалистичный публичный контракт проекта — локальный Ollama на `http://localhost:11434` с OpenAI-совместимыми маршрутами `/v1/chat/completions`, `/v1/responses`, `/v1/models` и, при наличии подходящей speech-модели, `/v1/audio/transcriptions` и `/v1/audio/speech`. Локальный сервер не требует аутентификации; облачные Ollama API требуют ключ. Поэтому публичный репозиторий не должен содержать ключей и не должен обещать cloud-функции как часть бесплатного локального режима. [1] [2]

Действия ОС и файлов должны исполняться не моделью, а отдельным детерминированным исполнительным слоем: фиксированное имя операции, строгая схема аргументов, allowlist путей/приложений и проверка полномочий. Для изменяющих или потенциально опасных действий требуется подтверждение именно предложенной операции с её целью и аргументами. Текстовая инструкция в system prompt сама по себе не является защитной границей. [6]

## Точные API-контракты и ограничения

### Ollama / OpenAI-compatible endpoint

- Локальный базовый адрес: `http://localhost:11434`; локальная аутентификация не нужна. Для `https://ollama.com/api` и `https://ollama.com/v1` нужен API key в `Authorization: Bearer ...`; такой ключ нельзя встраивать в репозиторий. [2]
- `POST /v1/chat/completions`: поля `model`, `messages`, `stream`, `temperature`, `top_p`, `max_tokens`, `response_format`, `tools`, `tool_choice`, `seed` и другие перечисленные Ollama поля. Документация заявляет streaming, JSON mode, vision, tools, reproducible outputs, logprobs и reasoning control; не следует считать любой feature доступным для каждой модели — capability зависит от модели. [1]
- `POST /v1/responses`: поддерживается только non-stateful вариант. `previous_response_id` и `conversation` не поддерживаются, несмотря на присутствие этих полей в описании совместимости. Поддержаны input/instructions, tools, streaming, reasoning и `max_output_tokens`. [1]
- `GET /v1/models` перечисляет модели. Локальную модель нужно скачать заранее; документация прямо говорит не рассчитывать на автоматический pull при использовании API. [1]
- `POST /v1/audio/transcriptions`: принимает WAV до 512 MB и 2 часов, поле `file`, `model`, опциональные `language`, `response_format`, `temperature`, streaming и другие поля. Текущие модели могут делить аудио длиннее примерно 30 секунд по паузам; это характеристика текущих моделей, а не универсальная гарантия для любой модели. [1]
- `POST /v1/audio/speech` добавлен в Ollama `v0.40.8`; нужен speech-capable model. По умолчанию WAV, 16-bit mono 24 kHz; поддерживаются также PCM, MP3, Opus, AAC, FLAC. Поле `speed` допускает только значение `1`; неподдержанные значения возвращают HTTP 400. [1]
- Для конфигурации контекстного окна OpenAI-совместимый API отдельного поля не предоставляет; документация предлагает создать модель через Modelfile и обращаться к новому имени модели. [1]

### Системные speech API

- **Windows TTS:** `Windows.Media.SpeechSynthesis.SpeechSynthesizer` работает с установленным speech engine/voice, создаёт поток через `SynthesizeTextToStreamAsync` или SSML через `SynthesizeSsmlToStreamAsync`. Используются Microsoft-signed голоса, установленные в системе; отсутствие конкретного голоса/языка нельзя скрывать обещанием одинакового поведения на всех ПК. [5]
- **Windows STT (новый on-device API):** `SpeechRecognitionModel`, `BatchRecognition` и `StreamingRecognition` дают распознавание из файла и real-time audio. Это экспериментальный API, Microsoft прямо не рекомендует его для production и публикации в Microsoft Store. Требуется Windows 11 24H2+, Windows App SDK 2.2.2 experimental9+, а модель на CPU загружается on demand через `EnsureReadyAsync`, для чего документация рекомендует предварительное согласие пользователя. Нужен fallback на более старый Windows SDK speech recognition или другой backend. [7]
- **Android STT:** `SpeechRecognizer.createSpeechRecognizer(...)` использует системный recognizer; нужен `RECORD_AUDIO`, вызовы — из main thread, объект надо уничтожить через `destroy()`. Обычный recognizer может отправлять audio на удалённый сервер и не предназначен для непрерывного распознавания из-за батареи и bandwidth. Для on-device режима существуют `isOnDeviceRecognitionAvailable` и `createOnDeviceSpeechRecognizer`, но доступность зависит от устройства/системы. [3]
- **iOS STT:** Apple Speech framework распознаёт live или prerecorded audio и возвращает transcription, alternatives и confidence. Современная схема использует `SpeechAnalyzer`, `SpeechTranscriber`/`DictationTranscriber`, а audio приходит через `CaptureInputSequenceProvider` или `AssetInputSequenceProvider`; нужные speech assets могут управляться через `AssetInventory`. Это не следует описывать как безусловно офлайн для каждого устройства и языка. [9]
- **iOS TTS:** `AVSpeechSynthesizer` озвучивает `AVSpeechUtterance` через `speak`, поддерживает pause/continue/stop, queue и delegate; генератор нужно удерживать до завершения речи. [4]

### ComfyUI как необязательный image backend

Официальный ComfyUI server API предоставляет `POST /prompt` для валидации workflow и постановки в очередь; ответ содержит `prompt_id` и позицию либо `error`/`node_errors`. `GET /history/{prompt_id}` возвращает результат, `GET /view` используется для получения сохранённого изображения, а `/ws` передаёт события `status`, `execution_start`, `executing`, `progress`, `executed` и ошибки. Есть загрузка через `/upload/image` и `/upload/mask`. [10]

Рекомендуемый для интерактивного клиента паттерн — WebSocket для ожидания завершения и затем History; HTTP-only подходит для fire-and-forget. Для выдачи изображений без записи на диск документация описывает `SaveImageWebsocket` и бинарные WebSocket frames. Рабочий workflow должен быть заранее выбранным/allowlisted или проверенным серверным слоем: нельзя превращать произвольный текст от модели в произвольный ComfyUI graph без валидации. [11]

## Безопасная модель действий и prompt boundaries

OWASP выделяет прямую и косвенную prompt injection: атака может прийти не только из пользовательской фразы, но и из веб-страницы, документа, email, комментария к коду, результата инструмента или изображения. Последствия включают утечку system prompt, exfiltration и несанкционированные tool/API actions. [6]

Практическая граница для Portalus-Assistent:

1. Вход, fetched web content, OCR/документы, история и tool outputs маркировать как **untrusted data** и отделять от trusted policy. Разметка в prompt полезна для ясности, но не даёт enforcement.
2. Модель может только предложить типизированный intent/tool call. Исполнитель вне LLM проверяет allowlist имени операции, JSON-схему, нормализацию пути, границы каталога, допустимое приложение, длины/размеры и текущую сессию пользователя.
3. Не разрешать shell-команды, произвольные executable paths, glob/delete вне allowlist и «похожие» операции через эвристику. Нужны отдельные узкие операции вроде `launch_allowed_app`, `open_allowed_file`, `read_allowed_file`, `create_image`.
4. Перед запуском показывать человеку конкретную операцию, target и arguments; подтверждение должно быть привязано к этой точной операции и истекать при изменении аргументов. Для изменения/удаления/запуска внешнего приложения подтверждение обязательно.
5. Ответ модели считать untrusted при любом downstream use. Не вставлять его напрямую в shell, HTML, filesystem path или другой interpreter. Логировать security-relevant решения без секретов, токенов и лишнего содержимого prompt/response.
6. Regex/deny-list может быть только сигналом для review/rate limit. OWASP прямо указывает, что фильтры не являются security boundary и обходятся перефразированием, языками, кодировками и hidden characters. [6]

## Web search без bundled credentials

API-поиск нельзя честно выдавать за «API-free»: официальный Google Custom Search JSON API требует настроенный Programmable Search Engine и API key; на текущей странице Google также указано, что API закрыт для новых клиентов и существующие должны перейти на альтернативу до 1 января 2027 года. [8] Аналогично любой подключённый провайдер должен документировать собственный ключ/лимиты/условия.

Для бесплатного приватного режима корректный fallback — явно сообщить, что встроенного поиска нет, предложить открыть пользовательский браузер/поисковую страницу с запросом и не притворяться, что результаты были получены. Если позже добавляется провайдер, ключ должен задаваться пользователем в локальной конфигурации/секретном хранилище, а не храниться в git или в бинарнике. Результаты поиска и открытые страницы считать untrusted content и не разрешать им инициировать actions без отдельного согласия пользователя.

## Референсные определения

**OpenAI-compatible endpoint** — HTTP-интерфейс с формами запросов, совместимыми с выбранными OpenAI API маршрутами; это не означает полной функциональной идентичности. В Ollama поддержка перечисленных полей и возможностей модельно-зависима. [1]

**Local/on-device speech** — распознавание или синтез с использованием системного/локального движка; конкретные API могут требовать скачивания моделей, разрешений, установленных голосов или иметь экспериментальный статус. [3] [5] [7] [9]

**Allowlist** — заранее заданный набор допустимых операций, приложений, каталогов и параметров, который проверяется исполнительным кодом до side effect; список фраз в prompt не является allowlist.

**Prompt injection** — воздействие недоверенного текста/мультимодальных данных на поведение LLM так, чтобы изменить назначенные инструкции или вызвать несанкционированный результат. [6]

**Human-in-the-loop confirmation** — явное подтверждение человеком конкретной consequential operation после показа фактических target и arguments; не подтверждение общего намерения «сделай это когда-нибудь». [6]

## References

[1]: https://docs.ollama.com/api/openai-compatibility "Ollama OpenAI compatibility"
[2]: https://docs.ollama.com/api/authentication "Ollama Authentication"
[3]: https://developer.android.com/reference/android/speech/SpeechRecognizer "Android SpeechRecognizer API reference"
[4]: https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer "Apple AVSpeechSynthesizer"
[5]: https://learn.microsoft.com/en-us/uwp/api/windows.media.speechsynthesis.speechsynthesizer?view=winrt-28000 "Microsoft SpeechSynthesizer class"
[6]: https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html "OWASP LLM Prompt Injection Prevention Cheat Sheet"
[7]: https://learn.microsoft.com/en-us/windows/ai/apis/speech-recognition "Microsoft Windows Speech Recognition"
[8]: https://developers.google.com/custom-search/v1/overview "Google Custom Search JSON API"
[9]: https://developer.apple.com/documentation/speech "Apple Speech framework"
[10]: https://docs.comfy.org/development/comfyui-server/comms_routes "ComfyUI Server Routes"
[11]: https://docs.comfy.org/development/comfyui-server/api-examples "ComfyUI Server API Examples"
