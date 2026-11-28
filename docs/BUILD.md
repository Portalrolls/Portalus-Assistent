# Сборка Portalus Island

## Android APK

Нужен Node 22, pnpm 9, Android SDK и Java на машине сборки. Выполните `pnpm install`, затем `npx expo prebuild --platform android` и соберите development/release APK через EAS или Android Gradle на устройстве сборки. Expo Go не включает собственный overlay, AccessibilityService, foreground service или volume chord. Перед публикацией проверьте Android 26, 31, 34 и актуальную версию на реальном телефоне. В Google Play обязательны disclosure, согласие и декларация использования AccessibilityService; нельзя маркировать Portalus как accessibility tool, если это не его основная цель.

В текущей Linux ARM-песочнице нет Android SDK, Gradle, adb и физического устройства, поэтому APK здесь не создан и runtime-проверка не заявляется.

## Windows EXE

Нужен Windows x64 и Node 22. Выполните `cd apps/windows`, `pnpm install`, `pnpm test`, `pnpm check`, затем `pnpm build:win`. Получится NSIS-инсталлятор в `apps/windows/dist/`. F8+G реализован отдельным Windows low-level chord bridge; в Linux он не тестируется. Electron-клиент не исполняет текст модели как shell-команды, а завершение процессов требует точного подтверждения.

В текущей Linux ARM-песочнице нет Wine/NSIS Windows toolchain, поэтому EXE здесь не создан и Windows runtime-проверка не заявляется.

## ИИ и приватность

Бесплатный режим подключается к Ollama пользователя. Адрес HTTP разрешён только для loopback/частной сети, внешние адреса требуют HTTPS. Пароли и API keys в исходники не добавляются. Поиск открывается в браузере и не выдаётся за автоматически прочитанные результаты. Локальный генератор изображений подключается отдельно.
