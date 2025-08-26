# 🚀 Быстрый старт

## 1. Установка зависимостей

```bash
npm install
```

## 2. Проверка установки FFmpeg

```bash
# macOS (если не установлен)
brew install ffmpeg

# Проверка
ffmpeg -version
```

## 3. Базовое использование

### Скачивание одного трека
```bash
# Простое скачивание
node src/cli.js download "https://www.youtube.com/watch?v=VIDEO_ID"

# С настройками
node src/cli.js download "URL" --output ./music --filename "Моя песня"
```

### Интерактивный режим (рекомендуется для начинающих)
```bash
node src/cli.js interactive
```

### Пакетное скачивание
```bash
# Создайте файл с URL (см. urls.example.txt)
echo "https://www.youtube.com/watch?v=VIDEO_ID1" > my_urls.txt
echo "https://www.youtube.com/watch?v=VIDEO_ID2" >> my_urls.txt

# Скачайте все
node src/cli.js batch my_urls.txt
```

### Поиск и скачивание по списку треков
```bash
# Создайте файл со списком треков (см. tracks.example.txt)
echo "Imagine Dragons - Believer" > tracks.txt
echo "The Weeknd - Blinding Lights" >> tracks.txt

# Поиск YouTube видео и скачивание с подтверждением
node src/cli.js search-and-download tracks.txt
```

## 4. Настройка API для метаданных (опционально)

```bash
# Запустите мастер настройки
node src/cli.js config
```

### Получение API ключей:

**Spotify** (лучшее качество метаданных):
1. Перейдите на https://developer.spotify.com/dashboard
2. Создайте приложение
3. Скопируйте Client ID и Client Secret

**Last.fm** (дополнительно):
1. Зарегистрируйтесь на https://www.last.fm/api/account/create
2. Получите API ключ

## 5. Примеры использования

### Программно в своем коде
```javascript
const { MusicDownloader } = require('./src');

const downloader = new MusicDownloader({
    outputDir: './downloads',
    autoTag: true
});

// Скачивание
const result = await downloader.downloadMusic('YOUTUBE_URL');
console.log('Скачано:', result.filePath);
```

### Просмотр статистики
```bash
node src/cli.js stats
```

### Поиск метаданных без скачивания
```bash
node src/cli.js search "Imagine Dragons Believer"
```

## 🎯 Что делать если трек не найден в Spotify?

### Автоматические решения:
Система автоматически попробует:
1. **Spotify** → **Last.fm** → **Альтернативный поиск**
2. **Поиск по ключевым словам** из названия
3. **Базовые теги из YouTube** (исполнитель = канал, название = заголовок)

### Ручные решения:
```bash
# Скачать без автотегов, потом исправить
node src/cli.js download "URL" --no-tags
node src/cli.js fix-tags "./downloads/filename.mp3"

# Поиск в других базах
node src/cli.js search "исполнитель название"
```

### Индикаторы источника данных:
- 🟢 **Spotify** - лучшее качество
- 🔴 **Last.fm** - широкая база 
- 🟡 **Альтернативный поиск** - частичное совпадение
- 📺 **YouTube fallback** - базовые теги

## ⚠️ Важные заметки

1. **YouTube URL**: Используйте полные URL вида `https://www.youtube.com/watch?v=VIDEO_ID`
2. **FFmpeg**: Обязательно должен быть установлен для конвертации аудио
3. **API ключи**: Не обязательны, но сильно улучшают качество метаданных
4. **Авторские права**: Используйте только для личных целей

## 🆘 Если что-то не работает

1. **Ошибка FFmpeg**: Установите FFmpeg через пакетный менеджер
2. **Ошибка YouTube**: Попробуйте другой URL или другое качество
3. **Метаданные не найдены**: Используйте `fix-tags` команду или настройте API
4. **Проблемы с тегами**: Проверьте что файл не открыт в других программах

## 📁 Структура файлов

После первого запуска у вас появится:
- `downloads/` - скачанные файлы
- `config/config.json` - настройки API

## 🔧 Дополнительные команды

```bash
# Исправить теги существующего файла
node src/cli.js fix-tags "./downloads/song.mp3"

# Поиск метаданных без скачивания
node src/cli.js search "Imagine Dragons Believer"

# Статистика скачиваний
node src/cli.js stats
```

Готово! Теперь вы можете скачивать музыку с YouTube с автоматическими тегами, даже если трек не найден в Spotify! 🎵
