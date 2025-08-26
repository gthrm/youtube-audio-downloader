# YouTube Music Downloader

🎵 Мощный инструмент для скачивания музыки с YouTube с автоматическим определением и применением метаданных (исполнитель, альбом, жанр и обложка).

## ✨ Особенности

- 📥 **Скачивание высококачественного аудио** с YouTube
- 🏷️ **Автоматическое определение метаданных** через Spotify API и Last.fm
- 🎨 **Установка ID3 тегов** включая обложки альбомов
- 🚀 **CLI интерфейс** с интерактивным режимом
- 📊 **Пакетное скачивание** нескольких треков
- 🔍 **Поиск метаданных** без скачивания
- 📈 **Статистика скачиваний**
- 🛠️ **Гибкая настройка** API ключей и параметров

## 🛠️ Требования

- **Node.js** 16.0.0 или выше
- **FFmpeg** (для конвертации аудио)

### Установка FFmpeg

**Windows:**
```bash
# Через chocolatey
choco install ffmpeg

# Или скачайте с https://ffmpeg.org/download.html
```

**macOS:**
```bash
# Через Homebrew
brew install ffmpeg
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt update
sudo apt install ffmpeg
```

## 📦 Установка

1. **Клонируйте репозиторий:**
```bash
git clone <repository-url>
cd youtube-audio-downloader
```

2. **Установите зависимости:**
```bash
npm install
```

3. **Сделайте CLI исполняемым (опционально):**
```bash
npm link
# Теперь можно использовать команду youtube-music-dl глобально
```

## 🔑 Настройка API

Для автоматического определения метаданных нужны API ключи:

### Spotify API (рекомендуется)

1. Перейдите на [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Создайте новое приложение
3. Получите `Client ID` и `Client Secret`

### Last.fm API (дополнительно)

1. Зарегистрируйтесь на [Last.fm API](https://www.last.fm/api/account/create)
2. Получите API ключ

### Настройка через CLI

```bash
# Интерактивная настройка
node src/cli.js config

# Или добавьте ключи вручную в config/config.json
```

## 🚀 Использование

### CLI Команды

#### Скачивание одного трека
```bash
# Базовое использование
node src/cli.js download "https://www.youtube.com/watch?v=VIDEO_ID"

# С настройками
node src/cli.js download "URL" --output ./music --filename "Песня" --quality highestaudio

# Без автоматических тегов
node src/cli.js download "URL" --no-tags
```

#### Пакетное скачивание
```bash
# Создайте файл urls.txt со списком YouTube URL (один на строку)
node src/cli.js batch urls.txt

# С параллельным скачиванием (3 одновременно)
node src/cli.js batch urls.txt --concurrent 3 --skip-errors
```

#### Поиск и скачивание по списку треков
```bash
# Создайте файл со списком треков (см. tracks.example.txt)
echo "Imagine Dragons - Believer" > my_tracks.txt
echo "The Weeknd - Blinding Lights" >> my_tracks.txt

# Или используйте JSON формат (см. test_tracks.json)
# [
#     "Azymuth - Dona Olimpia",
#     "Marcos Valle - Sei La",
#     "Marc Jordan - Red Desert"
# ]

# Поиск YouTube видео и скачивание с подтверждением
node src/cli.js search-and-download my_tracks.txt
node src/cli.js search-and-download my_tracks.json

# С настройками
node src/cli.js search-and-download my_tracks.json --output ./music --quality highestaudio
```

#### Поиск метаданных
```bash
node src/cli.js search "Imagine Dragons Believer"
```

#### Интерактивный режим
```bash
node src/cli.js interactive
```

#### Исправление тегов существующих файлов
```bash
# Автоматический поиск и применение тегов
node src/cli.js fix-tags "./downloads/song.mp3"

# С подсказками
node src/cli.js fix-tags "./downloads/song.mp3" --artist "Исполнитель" --track "Название"
```

#### Статистика
```bash
node src/cli.js stats
```

### Программное использование

```javascript
const { MusicDownloader } = require('./src');

async function main() {
    // Создание загрузчика
    const downloader = new MusicDownloader({
        outputDir: './downloads',
        quality: 'highestaudio',
        autoTag: true,
        createBackup: true
    });

    // Настройка API
    await downloader.setupSpotify('CLIENT_ID', 'CLIENT_SECRET');
    downloader.setupLastFm('LASTFM_API_KEY');

    // Обработка событий
    downloader.on('start', (data) => {
        console.log('Начинаем скачивание:', data.url);
    });

    downloader.on('video-info', (info) => {
        console.log(`Видео: ${info.title} от ${info.author}`);
    });

    downloader.on('metadata-found', (result) => {
        if (result.bestMatch) {
            console.log(`Найдено: ${result.bestMatch.artist} - ${result.bestMatch.name}`);
        }
    });

    downloader.on('complete', (result) => {
        console.log('Готово!', result.filePath);
    });

    downloader.on('error', (error) => {
        console.error('Ошибка:', error.message);
    });

    // Скачивание
    try {
        const result = await downloader.downloadMusic('https://www.youtube.com/watch?v=VIDEO_ID');
        console.log('Результат:', result);
    } catch (error) {
        console.error('Ошибка:', error.message);
    }
}

main();
```

### Примеры использования модулей

#### YouTube Downloader
```javascript
const { YouTubeDownloader } = require('./src');

const ytDownloader = new YouTubeDownloader({
    outputDir: './downloads',
    quality: 'highestaudio'
});

// Получение информации о видео
const info = await ytDownloader.getVideoInfo('YOUTUBE_URL');
console.log(info);

// Скачивание аудио
const result = await ytDownloader.downloadAudio('YOUTUBE_URL', 'filename');
```

#### Metadata Service
```javascript
const { MetadataService } = require('./src');

const metadataService = new MetadataService();
metadataService.setupSpotify('CLIENT_ID', 'CLIENT_SECRET');
await metadataService.authenticateSpotify();

// Поиск метаданных
const result = await metadataService.findMetadata('Название видео YouTube');
console.log(result.bestMatch);
```

#### Tag Service
```javascript
const { TagService } = require('./src');

const tagService = new TagService();

// Применение тегов
await tagService.applyTags('./music/song.mp3', {
    name: 'Название песни',
    artist: 'Исполнитель',
    album: 'Альбом',
    albumArt: 'https://example.com/cover.jpg'
});

// Чтение существующих тегов
const tags = tagService.readTags('./music/song.mp3');
console.log(tags);
```

## 📁 Структура проекта

```
youtube-audio-downloader/
├── src/
│   ├── YouTubeDownloader.js   # Основной класс для скачивания с YouTube
│   ├── MetadataService.js     # Сервис для работы с метаданными
│   ├── TagService.js          # Сервис для работы с ID3 тегами
│   ├── MusicDownloader.js     # Главный класс, объединяющий всю функциональность
│   ├── cli.js                 # CLI интерфейс
│   └── index.js               # Точка входа
├── config/
│   └── config.json            # Файл конфигурации (создается автоматически)
├── downloads/                 # Папка для скачанных файлов (создается автоматически)
├── package.json
└── README.md
```

## ⚙️ Конфигурация

Файл `config/config.json` создается автоматически и содержит:

```json
{
  "spotify": {
    "clientId": "YOUR_SPOTIFY_CLIENT_ID",
    "clientSecret": "YOUR_SPOTIFY_CLIENT_SECRET"
  },
  "lastfm": {
    "apiKey": "YOUR_LASTFM_API_KEY"
  },
  "outputDir": "./downloads",
  "quality": "highestaudio"
}
```

## 🎛️ Параметры

### YouTubeDownloader
- `outputDir`: Папка для сохранения файлов (по умолчанию: `./downloads`)
- `quality`: Качество аудио (`highestaudio`, `lowestaudio`)

### MusicDownloader
- `autoTag`: Автоматическое применение тегов (по умолчанию: `true`)
- `createBackup`: Создание резервных копий (по умолчанию: `false`)
- `skipExisting`: Пропуск существующих файлов (по умолчанию: `false`)

## 📝 События

MusicDownloader генерирует следующие события:

- `start`: Начало скачивания
- `video-info`: Информация о видео получена
- `metadata-found`: Метаданные найдены
- `download-start`: Начало загрузки файла
- `download-progress`: Прогресс загрузки
- `download-complete`: Загрузка завершена
- `tags-applied`: Теги применены
- `complete`: Весь процесс завершен
- `error`: Ошибка
- `warning`: Предупреждение

## 🔧 Устранение неполадок

### Метаданные не найдены в Spotify/Last.fm

Если инструмент не может найти трек в музыкальных базах данных:

#### 🔄 **Автоматические стратегии поиска:**
1. **Spotify** → **Last.fm** → **Альтернативный поиск** → **Базовые теги из YouTube**
2. **Поиск по ключевым словам** из названия видео
3. **Использование названия YouTube канала** как исполнителя
4. **Создание базовых тегов** из данных YouTube

#### 🛠️ **Ручные решения:**
```bash
# 1. Скачивание без автотегов
node src/cli.js download "URL" --no-tags

# 2. Исправление тегов после скачивания
node src/cli.js fix-tags "./downloads/song.mp3"

# 3. Поиск метаданных отдельно
node src/cli.js search "исполнитель название песни"

# 4. Настройка API для лучших результатов
node src/cli.js config
```

#### 📋 **Источники метаданных (по приоритету):**
- 🟢 **Spotify** - лучшее качество, официальные обложки
- 🔴 **Last.fm** - широкая база, включая редкие треки
- 🟡 **Альтернативный поиск** - поиск по части названия
- 📺 **YouTube fallback** - базовые теги из названия видео

### FFmpeg не найден
```bash
# Убедитесь что FFmpeg установлен и доступен в PATH
ffmpeg -version
```

### Ошибки API
- Проверьте правильность API ключей
- Убедитесь что не превышены лимиты запросов
- Для Spotify проверьте что приложение не в режиме разработки

### Проблемы с YouTube
- Некоторые видео могут быть недоступны из-за ограничений
- Попробуйте другое качество аудио
- Проверьте что URL корректный

### Ошибки тегов
- Убедитесь что файл не используется другими программами
- Проверьте права доступа к файлу
- Используйте опцию `--backup` для создания резервных копий

## 📄 Лицензия

MIT License

## 🤝 Вклад в развитие

1. Форкните репозиторий
2. Создайте ветку для новой функциональности
3. Внесите изменения
4. Создайте Pull Request

## ⚠️ Правовая информация

Этот инструмент предназначен только для личного использования. Убедитесь, что у вас есть права на скачивание контента. Соблюдайте авторские права и условия использования YouTube.

## 📞 Поддержка

Если у вас возникли проблемы или вопросы, создайте issue в репозитории GitHub.

---

*Создано с ❤️ для любителей музыки*
