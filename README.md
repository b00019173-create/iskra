# Искра

Программа для анимации, монтажа и спецэффектов в духе After Effects. Один веб-код (`www/`) собирается в приложение для Windows (Electron) и для Android (WebView). Работает без интернета и ничего никуда не отправляет.

![Скачивания](https://img.shields.io/github/downloads/b00019173-create/iskra/total?label=%D0%A1%D0%BA%D0%B0%D1%87%D0%B8%D0%B2%D0%B0%D0%BD%D0%B8%D1%8F)

Понравилась программа? Поставьте звезду ⭐ вверху страницы.

## Скачать

Готовые программы для Windows и Android лежат в разделе [Releases](../../releases/latest).

- Windows: скачайте `Iskra-Windows.zip`, распакуйте и запустите `Искра.exe`.
- Android: скачайте `Iskra.apk` и разрешите установку из этого источника.

## Ключ входа

При первом запуске вставьте этот ключ (он нужен только один раз):

```text
4Z67C-WTG9T-3Z8C3-3J2KK-R7EYH
```

## Возможности

- композиции, слои, ключевые кадры, маски, выражения;
- эффекты, переходы, киношные шаблоны и стили;
- отслеживание лица, рук и тела, вырезание фона (MediaPipe);
- 3D (three.js), экспорт в MP4, GIF, а на компьютере и в MOV.

## Структура

| Папка | Что внутри |
|---|---|
| `www/` | вся программа: интерфейс, движок, шрифты, модели |
| `desktop/` | оболочка для Windows (Electron) |
| `android/` | проект Android |
| `tools/` | сборка и запуск |

## Сборка для Windows

Нужны Node.js и FFmpeg (должен быть в `PATH`).

```powershell
npm install electron
```

```powershell
powershell -ExecutionPolicy Bypass -File tools\build_windows.ps1
```

Готовая программа появится в папке `Искра для Windows`.

## Сборка для Android

Нужны JDK 17 (`JAVA_HOME`) и Android SDK (`ANDROID_HOME`).

```powershell
powershell -ExecutionPolicy Bypass -File tools\build_android.ps1
```

APK появится в папке `APK`. Он подписан отладочным ключом. На телефонах версия проверялась мало.

## Сторонние компоненты

three.js, MediaPipe (вместе с моделями), mp4-muxer, gifenc, opentype.js: лицензии лежат в `www/lib/licenses/`. Шрифты из Google Fonts распространяются по SIL Open Font License. Сборка для Windows дополнительно использует Electron и FFmpeg (GPL), в репозиторий они не входят.

## Лицензия

Код Искры распространяется по лицензии [MIT](LICENSE): его можно копировать, менять и распространять, указывая автора. У сторонних компонентов свои лицензии (см. выше).
