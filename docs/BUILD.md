# Сборка

Нужны Node 22, pnpm 9, Rust stable.

## Windows

```
pnpm install
pnpm tauri build
```

Установщик: `src-tauri/target/release/bundle/nsis/`.

## Android

Нужны JDK 17, Android SDK 35 и NDK 27. Переменная `NDK_HOME` должна указывать на NDK.

```
pnpm tauri android init
pnpm tauri android build --apk
```

Нативная часть (оверлей, громкость, уведомления, медиа, звонки) лежит в `plugins/tauri-plugin-portalus/android`.

В CI APK подписывается ключом из секретов `ANDROID_KEYSTORE_B64` и `ANDROID_KEYSTORE_PASSWORD`. Если секретов нет, используется одноразовый ключ: такую сборку нельзя поставить поверх предыдущей.

## iOS

Нужен macOS с Xcode и xcodegen.

```
pnpm tauri ios init
pnpm tauri ios build
```

CI собирает неподписанный IPA (`CODE_SIGNING_ALLOWED=NO`).
