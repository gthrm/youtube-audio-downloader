#!/usr/bin/env node

const { Command } = require('commander');
const inquirer = require('inquirer');
const chalk = require('chalk');
const ProgressBar = require('progress');
const MusicDownloader = require('./MusicDownloader');
const fs = require('fs');
const path = require('path');

const program = new Command();

// Конфигурация
let config = {};
const configPath = path.join(__dirname, '..', 'config', 'config.json');

// Загрузка конфигурации
function loadConfig() {
    try {
        if (fs.existsSync(configPath)) {
            config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        }
    } catch (error) {
        console.warn(chalk.yellow('Предупреждение: Не удалось загрузить конфигурацию'));
    }
}

// Сохранение конфигурации
function saveConfig() {
    try {
        const configDir = path.dirname(configPath);
        if (!fs.existsSync(configDir)) {
            fs.mkdirSync(configDir, { recursive: true });
        }
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    } catch (error) {
        console.error(chalk.red('Ошибка сохранения конфигурации:', error.message));
    }
}

// Функция поиска видео на YouTube для обложек
async function searchYouTubeCover(query) {
    try {
        const axios = require('axios');
        
        // Проверяем есть ли YouTube API ключ
        if (config.youtube && config.youtube.apiKey) {
            // Используем официальный YouTube Data API
            const apiKey = config.youtube.apiKey;
            const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&maxResults=5&key=${apiKey}`;
            
            const response = await axios.get(searchUrl);
            
            if (response.data && response.data.items) {
                return response.data.items.map(item => ({
                    title: item.snippet.title,
                    author: item.snippet.channelTitle,
                    thumbnail: item.snippet.thumbnails.high?.url || item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url,
                    url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
                    description: item.snippet.description
                }));
            }
        }
        
        // Fallback: простой поиск через YouTube
        const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
        
        return [{
            title: `Поиск: ${query}`,
            author: 'YouTube Search',
            thumbnail: `https://via.placeholder.com/300x300/FF0000/FFFFFF?text=${encodeURIComponent(query)}`,
            url: searchUrl,
            description: `Автоматически найденное видео для: ${query}`
        }];

    } catch (error) {
        console.warn(chalk.yellow('Предупреждение: Не удалось выполнить поиск YouTube:', error.message));
        return [];
    }
}

// Создание downloader с настройками
function createDownloader(options = {}) {
    const downloader = new MusicDownloader({
        outputDir: options.output || config.outputDir || './downloads',
        quality: options.quality || config.quality || 'highestaudio',
        autoTag: options.autoTag !== false,
        createBackup: options.backup || false
    });

    // Настройка API
    console.log(chalk.blue('🔧 Настройка API...'));
    if (config.spotify && config.spotify.clientId && config.spotify.clientSecret) {
        console.log(chalk.green('✅ Настраиваю Spotify API...'));
        downloader.setupSpotify(config.spotify.clientId, config.spotify.clientSecret);
    } else {
        console.log(chalk.yellow('⚠️  Spotify API не настроен в конфигурации'));
    }
    
    if (config.lastfm && config.lastfm.apiKey) {
        console.log(chalk.green('✅ Настраиваю Last.fm API...'));
        downloader.setupLastFm(config.lastfm.apiKey);
    } else {
        console.log(chalk.yellow('⚠️  Last.fm API не настроен'));
    }

    return downloader;
}

// Обработка событий с прогресс-баром
function setupProgressHandlers(downloader, showProgress = true) {
    let progressBar = null;
    let downloadStartTime = null;

    downloader.on('start', (data) => {
        console.log(chalk.blue('🚀 Начинаем скачивание...'));
        downloadStartTime = Date.now();
    });

    downloader.on('video-info', (info) => {
        console.log(chalk.cyan(`📺 ${info.title}`));
        console.log(chalk.gray(`👤 ${info.author} | ⏱️  ${Math.floor(info.lengthSeconds / 60)}:${(info.lengthSeconds % 60).toString().padStart(2, '0')}`));
    });

    downloader.on('metadata-found', (result) => {
        if (result.bestMatch) {
            const match = result.bestMatch;
            let sourceIcon = '🎵';
            let sourceText = '';
            
            // Определяем источник данных
            switch (match.source) {
                case 'spotify':
                    sourceIcon = '🟢';
                    sourceText = 'Spotify';
                    break;
                case 'lastfm':
                    sourceIcon = '🔴';
                    sourceText = 'Last.fm';
                    break;
                case 'spotify_alt':
                    sourceIcon = '🟡';
                    sourceText = 'Spotify (альтернативный поиск)';
                    break;
                case 'lastfm_alt':
                    sourceIcon = '🟠';
                    sourceText = 'Last.fm (альтернативный поиск)';
                    break;
                case 'youtube_fallback':
                    sourceIcon = '📺';
                    sourceText = 'YouTube (базовые теги)';
                    break;
                default:
                    sourceIcon = '🎵';
                    sourceText = 'Автоопределение';
            }
            
            console.log(chalk.green(`${sourceIcon} Найдено: ${match.artist} - ${match.name}`));
            if (match.album) {
                console.log(chalk.gray(`💿 Альбом: ${match.album}`));
            }
            
            // Показываем источник и уверенность
            if (sourceText) {
                console.log(chalk.gray(`📡 Источник: ${sourceText}`));
            }
            if (match.confidence) {
                const confidencePercent = Math.round(match.confidence * 100);
                const confidenceColor = confidencePercent >= 80 ? chalk.green : 
                                      confidencePercent >= 60 ? chalk.yellow : chalk.red;
                console.log(chalk.gray(`🎯 Уверенность: ${confidenceColor(confidencePercent + '%')}`));
            }
            
            // Предупреждение если используются только YouTube данные
            if (match.isFallback) {
                console.log(chalk.yellow('⚠️  Используются базовые теги из YouTube. Рекомендуется настроить API для лучших результатов.'));
            }
        } else {
            console.log(chalk.yellow('⚠️  Метаданные не найдены'));
        }
    });

    downloader.on('download-start', () => {
        if (showProgress) {
            progressBar = new ProgressBar('📥 Скачивание [:bar] :percent :etas', {
                complete: '█',
                incomplete: '░',
                width: 30,
                total: 100
            });
        }
    });

    downloader.on('download-progress', (progress) => {
        if (progressBar && progress.percent) {
            const percent = parseFloat(progress.percent);
            if (!isNaN(percent)) {
                progressBar.update(percent / 100);
            }
        }
    });

    downloader.on('tags-applied', () => {
        console.log(chalk.green('🏷️  Теги применены'));
    });

    downloader.on('complete', (result) => {
        const duration = Date.now() - downloadStartTime;
        console.log(chalk.green(`✅ Готово! (${Math.round(duration / 1000)}с)`));
        console.log(chalk.gray(`📁 ${result.filePath}`));
    });

    downloader.on('error', (error) => {
        console.error(chalk.red(`❌ Ошибка: ${error.message}`));
    });

    downloader.on('warning', (message) => {
        console.warn(chalk.yellow(`⚠️  ${message}`));
    });
}

// Команда для скачивания одного трека
program
    .command('download <url>')
    .alias('dl')
    .description('Скачать трек с YouTube')
    .option('-o, --output <dir>', 'Папка для сохранения')
    .option('-q, --quality <quality>', 'Качество аудио (highestaudio, lowestaudio)')
    .option('-f, --filename <name>', 'Имя файла')
    .option('--no-tags', 'Не применять автоматические теги')
    .option('--backup', 'Создать резервную копию перед изменением тегов')
    .action(async (url, options) => {
        try {
            console.log(chalk.blue('🎵 YouTube Music Downloader\n'));
            
            const downloader = createDownloader(options);
            setupProgressHandlers(downloader);
            
            await downloader.downloadMusic(url, options.filename);
            
        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для скачивания нескольких треков
program
    .command('batch <file>')
    .description('Скачать несколько треков из файла со списком URL')
    .option('-o, --output <dir>', 'Папка для сохранения')
    .option('-c, --concurrent <num>', 'Количество одновременных скачиваний', '1')
    .option('--skip-errors', 'Пропускать ошибки и продолжать')
    .action(async (file, options) => {
        try {
            if (!fs.existsSync(file)) {
                throw new Error(`Файл не найден: ${file}`);
            }

            const urls = fs.readFileSync(file, 'utf8')
                .split('\n')
                .map(line => line.trim())
                .filter(line => line && !line.startsWith('#'));

            if (urls.length === 0) {
                throw new Error('В файле нет URL для скачивания');
            }

            console.log(chalk.blue(`🎵 Пакетное скачивание ${urls.length} треков\n`));

            const downloader = createDownloader(options);
            setupProgressHandlers(downloader, false);

            let completed = 0;
            let failed = 0;

            downloader.on('batch-progress', (progress) => {
                console.log(chalk.blue(`📊 Прогресс: ${progress.current}/${progress.total} | ✅ ${progress.completed || completed} | ❌ ${progress.failed || failed}`));
            });

            const result = await downloader.downloadMultiple(urls, {
                concurrent: parseInt(options.concurrent),
                skipErrors: options.skipErrors
            });

            console.log(chalk.green(`\n🎉 Пакетное скачивание завершено!`));
            console.log(chalk.green(`✅ Успешно: ${result.successful}`));
            console.log(chalk.red(`❌ Ошибок: ${result.failed}`));

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для поиска метаданных
program
    .command('search <query>')
    .description('Поиск метаданных трека')
    .action(async (query) => {
        try {
            const downloader = createDownloader();
            const result = await downloader.searchMetadata(query);

            console.log(chalk.blue(`🔍 Результаты поиска для: "${query}"\n`));

            if (result.results.length > 0) {
                result.results.forEach((track, index) => {
                    console.log(chalk.cyan(`${index + 1}. ${track.artist} - ${track.name}`));
                    if (track.album) console.log(chalk.gray(`   💿 ${track.album}`));
                    if (track.confidence) console.log(chalk.gray(`   🎯 Уверенность: ${Math.round(track.confidence * 100)}%`));
                    console.log();
                });
            } else {
                console.log(chalk.yellow('Результаты не найдены'));
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для настройки API ключей
program
    .command('config')
    .description('Настройка API ключей')
    .action(async () => {
        try {
            console.log(chalk.blue('🔧 Настройка API ключей\n'));

            const answers = await inquirer.prompt([
                {
                    type: 'input',
                    name: 'spotifyClientId',
                    message: 'Spotify Client ID (оставьте пустым для пропуска):',
                    default: config.spotify?.clientId || ''
                },
                {
                    type: 'password',
                    name: 'spotifyClientSecret',
                    message: 'Spotify Client Secret:',
                    when: (answers) => answers.spotifyClientId,
                    default: config.spotify?.clientSecret || ''
                },
                {
                    type: 'input',
                    name: 'lastfmApiKey',
                    message: 'Last.fm API Key (оставьте пустым для пропуска):',
                    default: config.lastfm?.apiKey || ''
                },
                {
                    type: 'input',
                    name: 'youtubeApiKey',
                    message: 'YouTube Data API Key (оставьте пустым для пропуска):',
                    default: config.youtube?.apiKey || ''
                },
                {
                    type: 'input',
                    name: 'outputDir',
                    message: 'Папка для скачиваний по умолчанию:',
                    default: config.outputDir || './downloads'
                },
                {
                    type: 'list',
                    name: 'quality',
                    message: 'Качество аудио по умолчанию:',
                    choices: ['highestaudio', 'lowestaudio'],
                    default: config.quality || 'highestaudio'
                }
            ]);

            // Обновляем конфигурацию
            if (answers.spotifyClientId) {
                config.spotify = {
                    clientId: answers.spotifyClientId,
                    clientSecret: answers.spotifyClientSecret
                };
            }

            if (answers.lastfmApiKey) {
                config.lastfm = {
                    apiKey: answers.lastfmApiKey
                };
            }

            if (answers.youtubeApiKey) {
                config.youtube = {
                    apiKey: answers.youtubeApiKey
                };
            }

            config.outputDir = answers.outputDir;
            config.quality = answers.quality;

            saveConfig();
            console.log(chalk.green('✅ Конфигурация сохранена!'));

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для исправления тегов существующего файла
program
    .command('fix-tags <file>')
    .description('Исправить теги существующего аудиофайла')
    .option('--artist <artist>', 'Исполнитель')
    .option('--track <track>', 'Название трека')
    .option('--album <album>', 'Альбом')
    .option('--youtube-cover', 'Добавить обложку из YouTube')
    .action(async (file, options) => {
        try {
            const fs = require('fs');
            const path = require('path');
            
            if (!fs.existsSync(file)) {
                throw new Error(`Файл не найден: ${file}`);
            }

            console.log(chalk.blue('🔧 Исправление тегов файла\n'));
            
            const downloader = createDownloader();
            
            let searchQuery = '';
            if (options.artist && options.track) {
                searchQuery = `${options.artist} ${options.track}`;
            } else {
                const filename = path.basename(file, path.extname(file));
                searchQuery = filename;
            }

            console.log(chalk.cyan(`🔍 Поиск метаданных для: ${searchQuery}`));
            const metadataResult = await downloader.searchMetadata(searchQuery);

            if (metadataResult.results.length > 0) {
                console.log(chalk.green('\n✅ Найденные варианты:'));
                metadataResult.results.forEach((track, index) => {
                    console.log(chalk.cyan(`${index + 1}. ${track.artist} - ${track.name}`));
                    if (track.album) console.log(chalk.gray(`   💿 ${track.album}`));
                    if (track.source) console.log(chalk.gray(`   📡 ${track.source}`));
                });

                const { choice } = await inquirer.prompt([
                    {
                        type: 'list',
                        name: 'choice',
                        message: 'Выберите подходящие метаданные:',
                        choices: [
                            ...metadataResult.results.map((track, index) => ({
                                name: `${track.artist} - ${track.name}${track.album ? ` (${track.album})` : ''}`,
                                value: index
                            })),
                            { name: 'Ввести данные вручную', value: 'manual' },
                            { name: 'Отмена', value: 'cancel' }
                        ]
                    }
                ]);

                if (choice === 'cancel') {
                    console.log(chalk.yellow('Операция отменена'));
                    return;
                }

                let metadata;
                if (choice === 'manual') {
                    const manual = await inquirer.prompt([
                        { type: 'input', name: 'artist', message: 'Исполнитель:', default: options.artist || '' },
                        { type: 'input', name: 'name', message: 'Название трека:', default: options.track || '' },
                        { type: 'input', name: 'album', message: 'Альбом:', default: options.album || '' }
                    ]);
                    metadata = manual;
                } else {
                    metadata = metadataResult.results[choice];
                }

                            // Применяем теги
            console.log(chalk.blue('\n🏷️  Применение тегов...'));
            await downloader.applyTagsToFile(file, metadata);
            console.log(chalk.green('✅ Теги успешно применены!'));

            // Если запрошена обложка YouTube
            if (options.youtubeCover) {
                console.log(chalk.blue('\n🖼️  Поиск обложки YouTube...'));
                try {
                    const filename = path.basename(file, path.extname(file));
                    const searchQuery = filename.replace(/[^\w\s-]/g, ' ').trim();
                    
                    // Ищем видео на YouTube
                    const searchResults = await searchYouTubeCover(searchQuery);
                    if (searchResults.length > 0) {
                        console.log(chalk.green(`✅ Найдено ${searchResults.length} видео на YouTube`));
                        
                        const { choice } = await inquirer.prompt([
                            {
                                type: 'list',
                                name: 'choice',
                                message: 'Выберите видео для обложки:',
                                choices: [
                                    ...searchResults.map((video, index) => ({
                                        name: `${video.title} (${video.author})`,
                                        value: index
                                    })),
                                    { name: 'Отмена', value: 'cancel' }
                                ]
                            }
                        ]);

                        if (choice !== 'cancel') {
                            const selectedVideo = searchResults[choice];
                            console.log(chalk.blue(`🖼️  Скачивание обложки: ${selectedVideo.title}`));
                            
                            // Скачиваем и применяем обложку
                            await downloader.applyTagsToFile(file, {
                                ...metadata,
                                albumArt: selectedVideo.thumbnail
                            });
                            
                            console.log(chalk.green('✅ Обложка YouTube успешно добавлена!'));
                        }
                    } else {
                        console.log(chalk.yellow('⚠️  Видео на YouTube не найдены'));
                    }
                } catch (error) {
                    console.warn(chalk.yellow(`⚠️  Не удалось добавить обложку YouTube: ${error.message}`));
                }
            }

            } else {
                console.log(chalk.yellow('⚠️  Автоматические метаданные не найдены'));
                
                const manual = await inquirer.prompt([
                    { type: 'input', name: 'artist', message: 'Исполнитель:', default: options.artist || '' },
                    { type: 'input', name: 'name', message: 'Название трека:', default: options.track || '' },
                    { type: 'input', name: 'album', message: 'Альбом:', default: options.album || '' }
                ]);

                if (manual.artist || manual.name) {
                    await downloader.applyTagsToFile(file, manual);
                    console.log(chalk.green('✅ Теги успешно применены!'));
                } else {
                    console.log(chalk.yellow('Операция отменена - не введены данные'));
                }
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для добавления обложки YouTube
program
    .command('add-cover <file>')
    .description('Добавить обложку YouTube к аудиофайлу')
    .option('--youtube-url <url>', 'YouTube URL для получения обложки')
    .action(async (file, options) => {
        try {
            const fs = require('fs');
            const path = require('path');
            
            if (!fs.existsSync(file)) {
                throw new Error(`Файл не найден: ${file}`);
            }

            console.log(chalk.blue('🖼️  Добавление обложки YouTube\n'));
            
            const downloader = createDownloader();
            
            if (options.youtubeUrl) {
                // Если предоставлен URL, получаем обложку напрямую
                try {
                    const videoInfo = await downloader.getVideoInfo(options.youtubeUrl);
                    console.log(chalk.cyan(`📺 ${videoInfo.title}`));
                    console.log(chalk.gray(`👤 ${videoInfo.author}`));
                    
                    // Применяем обложку
                    await downloader.applyTagsToFile(file, {
                        albumArt: videoInfo.thumbnail
                    });
                    
                    console.log(chalk.green('✅ Обложка YouTube успешно добавлена!'));
                    
                } catch (error) {
                    throw new Error(`Не удалось получить обложку: ${error.message}`);
                }
            } else {
                // Интерактивный поиск
                const filename = path.basename(file, path.extname(file));
                console.log(chalk.cyan(`🔍 Поиск обложки для: ${filename}`));
                
                const { youtubeUrl } = await inquirer.prompt([
                    {
                        type: 'input',
                        name: 'youtubeUrl',
                        message: 'Введите YouTube URL для получения обложки:',
                        validate: (input) => {
                            if (input.trim() === '') return 'Введите URL';
                            if (!downloader.isValidYouTubeUrl(input.trim())) return 'Неверный YouTube URL';
                            return true;
                        }
                    }
                ]);

                if (youtubeUrl.trim()) {
                    const videoInfo = await downloader.getVideoInfo(youtubeUrl.trim());
                    console.log(chalk.cyan(`📺 ${videoInfo.title}`));
                    console.log(chalk.gray(`👤 ${videoInfo.author}`));
                    
                    // Применяем обложку
                    await downloader.applyTagsToFile(file, {
                        albumArt: videoInfo.thumbnail
                    });
                    
                    console.log(chalk.green('✅ Обложка YouTube успешно добавлена!'));
                }
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для поиска и скачивания по списку треков
program
    .command('search-and-download <file>')
    .description('Поиск YouTube видео по списку треков и скачивание с подтверждением')
    .option('-o, --output <dir>', 'Папка для сохранения', './downloads')
    .option('-q, --quality <quality>', 'Качество аудио', 'highestaudio')
    .option('--no-tags', 'Не применять автоматические теги')
    .action(async (file, options) => {
        try {
            const fs = require('fs');
            const path = require('path');
            
            if (!fs.existsSync(file)) {
                throw new Error(`Файл не найден: ${file}`);
            }

            console.log(chalk.blue('🔍 Поиск и скачивание по списку треков\n'));
            
            const downloader = createDownloader(options);
            
            // Читаем список треков
            let tracks = [];
            const fileContent = fs.readFileSync(file, 'utf8').trim();
            
            try {
                // Пробуем парсить как JSON
                if (fileContent.startsWith('[') || fileContent.startsWith('{')) {
                    const jsonData = JSON.parse(fileContent);
                    if (Array.isArray(jsonData)) {
                        tracks = jsonData.map(item => {
                            if (typeof item === 'string') {
                                const parts = item.split(' - ');
                                if (parts.length >= 2) {
                                    return {
                                        artist: parts[0].trim(),
                                        track: parts.slice(1).join(' - ').trim(),
                                        original: item
                                    };
                                } else {
                                    return {
                                        artist: null,
                                        track: item,
                                        original: item
                                    };
                                }
                            }
                            return null;
                        }).filter(Boolean);
                    }
                } else {
                    // Парсим как простой текстовый файл
                    tracks = fileContent
                        .split('\n')
                        .map(line => line.trim())
                        .filter(line => line && !line.startsWith('#'))
                        .map(line => {
                            const parts = line.split(' - ');
                            if (parts.length >= 2) {
                                return {
                                    artist: parts[0].trim(),
                                    track: parts.slice(1).join(' - ').trim(),
                                    original: line
                                };
                            } else {
                                return {
                                    artist: null,
                                    track: line,
                                    original: line
                                };
                            }
                        });
                }
            } catch (error) {
                console.warn(chalk.yellow(`⚠️  Ошибка парсинга файла: ${error.message}`));
                console.log(chalk.blue('🔄 Пробуем парсить как простой текстовый файл...'));
                
                // Fallback к простому текстовому формату
                tracks = fileContent
                    .split('\n')
                    .map(line => line.trim())
                    .filter(line => line && !line.startsWith('#'))
                    .map(line => {
                        const parts = line.split(' - ');
                        if (parts.length >= 2) {
                            return {
                                artist: parts[0].trim(),
                                track: parts.slice(1).join(' - ').trim(),
                                original: line
                            };
                        } else {
                            return {
                                artist: null,
                                track: line,
                                original: line
                            };
                        }
                    });
            }

            if (tracks.length === 0) {
                throw new Error('В файле нет треков для обработки');
            }

            console.log(chalk.cyan(`📋 Найдено ${tracks.length} треков для обработки:\n`));
            tracks.forEach((track, index) => {
                if (track.artist) {
                    console.log(chalk.gray(`${index + 1}. ${track.artist} - ${track.track}`));
                } else {
                    console.log(chalk.gray(`${index + 1}. ${track.track}`));
                }
            });

            console.log(chalk.blue('\n🚀 Начинаем поиск YouTube видео...\n'));

            const results = [];
            
            for (let i = 0; i < tracks.length; i++) {
                const track = tracks[i];
                const searchQuery = track.artist ? `${track.artist} ${track.track}` : track.track;
                
                console.log(chalk.cyan(`🔍 [${i + 1}/${tracks.length}] Поиск: "${searchQuery}"`));
                
                try {
                    // Ищем видео на YouTube
                    const searchResults = await searchYouTubeCover(searchQuery);
                    
                    if (searchResults.length > 0) {
                        console.log(chalk.green(`✅ Найдено ${searchResults.length} видео`));
                        
                        // Показываем топ результаты с ссылками
                        const topResults = searchResults.slice(0, 3);
                        topResults.forEach((result, index) => {
                            console.log(chalk.gray(`   ${index + 1}. ${result.title}`));
                            console.log(chalk.gray(`      👤 ${result.author}`));
                            console.log(chalk.blue(`      🔗 ${result.url}`));
                        });

                        // Запрашиваем подтверждение пользователя
                        const { choice } = await inquirer.prompt([
                            {
                                type: 'list',
                                name: 'choice',
                                message: `Выберите видео для "${track.original}":`,
                                choices: [
                                    ...topResults.map((result, index) => ({
                                        name: `${index + 1}. ${result.title} (${result.author})`,
                                        value: index
                                    })),
                                    { name: '❌ Пропустить этот трек', value: 'skip' },
                                    { name: '🔄 Поиск снова', value: 'search_again' }
                                ]
                            }
                        ]);

                        if (choice === 'skip') {
                            console.log(chalk.yellow('⏭️  Трек пропущен'));
                            results.push({ track, status: 'skipped' });
                            continue;
                        } else if (choice === 'search_again') {
                            // Повторный поиск с другим запросом
                            const { newQuery } = await inquirer.prompt([
                                {
                                    type: 'input',
                                    name: 'newQuery',
                                    message: 'Введите новый поисковый запрос:',
                                    default: searchQuery
                                }
                            ]);
                            
                            if (newQuery.trim()) {
                                console.log(chalk.blue(`🔍 Повторный поиск: "${newQuery}"`));
                                const newResults = await searchYouTubeCover(newQuery.trim());
                                
                                if (newResults.length > 0) {
                                    // Показываем результаты повторного поиска
                                    console.log(chalk.green(`✅ Повторный поиск дал ${newResults.length} результатов:`));
                                    newResults.slice(0, 3).forEach((result, index) => {
                                        console.log(chalk.gray(`   ${index + 1}. ${result.title}`));
                                        console.log(chalk.gray(`      👤 ${result.author}`));
                                        console.log(chalk.blue(`      🔗 ${result.url}`));
                                    });
                                    
                                    const { newChoice } = await inquirer.prompt([
                                        {
                                            type: 'list',
                                            name: 'newChoice',
                                            message: 'Выберите видео:',
                                            choices: [
                                                ...newResults.slice(0, 3).map((result, index) => ({
                                                    name: `${index + 1}. ${result.title} (${result.author})`,
                                                    value: index
                                                })),
                                                { name: '❌ Пропустить', value: 'skip' }
                                            ]
                                        }
                                    ]);
                                    
                                    if (newChoice !== 'skip') {
                                        const selectedVideo = newResults[newChoice];
                                        results.push({ track, video: selectedVideo, status: 'selected' });
                                    } else {
                                        results.push({ track, status: 'skipped' });
                                    }
                                } else {
                                    console.log(chalk.yellow('⚠️  Повторный поиск не дал результатов'));
                                    results.push({ track, status: 'no_results' });
                                }
                            }
                        } else {
                            // Выбранное видео
                            const selectedVideo = topResults[choice];
                            results.push({ track, video: selectedVideo, status: 'selected' });
                        }
                        
                    } else {
                        console.log(chalk.yellow('⚠️  Видео не найдены'));
                        results.push({ track, status: 'no_results' });
                    }
                    
                } catch (error) {
                    console.warn(chalk.yellow(`⚠️  Ошибка поиска: ${error.message}`));
                    results.push({ track, status: 'error' });
                }
                
                console.log(); // Пустая строка для разделения
            }

            // Показываем итоговую сводку
            console.log(chalk.blue('\n📊 Итоговая сводка:\n'));
            
            const selectedTracks = results.filter(r => r.status === 'selected');
            const skippedTracks = results.filter(r => r.status === 'skipped');
            const noResultsTracks = results.filter(r => r.status === 'no_results');
            const errorTracks = results.filter(r => r.status === 'error');

            console.log(chalk.green(`✅ Выбрано для скачивания: ${selectedTracks.length}`));
            console.log(chalk.yellow(`⏭️  Пропущено: ${skippedTracks.length}`));
            console.log(chalk.red(`❌ Не найдено: ${noResultsTracks.length}`));
            console.log(chalk.red(`⚠️  Ошибки: ${errorTracks.length}`));

            if (selectedTracks.length > 0) {
                console.log(chalk.blue('\n🎵 Начинаем скачивание выбранных треков...\n'));
                
                for (let i = 0; i < selectedTracks.length; i++) {
                    const { track, video } = selectedTracks[i];
                    console.log(chalk.cyan(`📥 [${i + 1}/${selectedTracks.length}] Скачивание: ${track.original}`));
                    
                    try {
                        const result = await downloader.downloadMusic(video.url, track.original);
                        console.log(chalk.green(`✅ Готово: ${result.filename}`));
                    } catch (error) {
                        console.error(chalk.red(`❌ Ошибка: ${error.message}`));
                    }
                    
                    console.log(); // Пустая строка
                }
                
                console.log(chalk.green('🎉 Скачивание завершено!'));
            } else {
                console.log(chalk.yellow('⚠️  Нет треков для скачивания'));
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для массового добавления обложек
program
    .command('add-covers-all')
    .description('Добавить обложки YouTube ко всем скачанным файлам')
    .option('-d, --dir <directory>', 'Папка для обработки', './downloads')
    .option('--auto', 'Автоматический поиск по названию файла')
    .action(async (options) => {
        try {
            const fs = require('fs');
            const path = require('path');
            
            const targetDir = options.dir;
            if (!fs.existsSync(targetDir)) {
                throw new Error(`Папка не найдена: ${targetDir}`);
            }

            console.log(chalk.blue(`🖼️  Массовое добавление обложек YouTube\n`));
            console.log(chalk.cyan(`📁 Папка: ${targetDir}\n`));
            
            const downloader = createDownloader();
            
            // Получаем список аудиофайлов
            const audioFiles = fs.readdirSync(targetDir)
                .filter(file => ['.mp3', '.wav', '.flac'].includes(path.extname(file).toLowerCase()))
                .map(file => path.join(targetDir, file));

            if (audioFiles.length === 0) {
                console.log(chalk.yellow('⚠️  Аудиофайлы не найдены'));
                return;
            }

            console.log(chalk.blue(`📋 Найдено ${audioFiles.length} аудиофайлов:\n`));
            audioFiles.forEach((file, index) => {
                const filename = path.basename(file);
                console.log(chalk.gray(`${index + 1}. ${filename}`));
            });

            if (options.auto) {
                console.log(chalk.blue('\n🚀 Автоматический режим - поиск обложек по названиям...'));
                
                for (let i = 0; i < audioFiles.length; i++) {
                    const file = audioFiles[i];
                    const filename = path.basename(file, path.extname(file));
                    
                    console.log(chalk.cyan(`\n🖼️  [${i + 1}/${audioFiles.length}] ${filename}`));
                    
                    try {
                        // Пытаемся найти обложку по названию
                        const searchQuery = filename.replace(/[^\w\s-]/g, ' ').trim();
                        console.log(chalk.gray(`🔍 Поиск: "${searchQuery}"`));
                        
                        // Автоматический поиск на YouTube
                        const searchResults = await searchYouTubeCover(searchQuery);
                        
                        if (searchResults.length > 0) {
                            console.log(chalk.green(`✅ Найдено ${searchResults.length} видео на YouTube`));
                            
                            // Показываем топ результат
                            const bestMatch = searchResults[0];
                            console.log(chalk.cyan(`📺 ${bestMatch.title}`));
                            console.log(chalk.gray(`👤 ${bestMatch.author}`));
                            
                            // Автоматически применяем обложку лучшего совпадения
                            await downloader.applyTagsToFile(file, {
                                albumArt: bestMatch.thumbnail
                            });
                            
                            console.log(chalk.green('✅ Обложка автоматически добавлена!'));
                            
                        } else {
                            console.log(chalk.yellow('⚠️  Видео на YouTube не найдены'));
                        }
                        
                    } catch (error) {
                        console.warn(chalk.yellow(`⚠️  Ошибка: ${error.message}`));
                    }
                }
                
                console.log(chalk.green('\n🎉 Массовое добавление обложек завершено!'));
                
            } else {
                // Интерактивный режим
                console.log(chalk.blue('\n🔧 Интерактивный режим'));
                console.log(chalk.gray('Используйте --auto для автоматического режима'));
                
                const { action } = await inquirer.prompt([
                    {
                        type: 'list',
                        name: 'action',
                        message: 'Выберите действие:',
                        choices: [
                            { name: '🔄 Запустить автоматический режим', value: 'auto' },
                            { name: '📋 Показать файлы', value: 'list' },
                            { name: '❌ Отмена', value: 'cancel' }
                        ]
                    }
                ]);

                if (action === 'auto') {
                    // Рекурсивно вызываем с флагом --auto
                    const { execSync } = require('child_process');
                    const command = `node src/cli.js add-covers-all --auto --dir "${targetDir}"`;
                    execSync(command, { stdio: 'inherit' });
                } else if (action === 'list') {
                    audioFiles.forEach((file, index) => {
                        const filename = path.basename(file);
                        console.log(chalk.gray(`${index + 1}. ${filename}`));
                    });
                }
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Команда для просмотра статистики
program
    .command('stats')
    .description('Просмотр статистики скачиваний')
    .option('-d, --dir <directory>', 'Папка для анализа')
    .action((options) => {
        try {
            const downloader = createDownloader();
            const stats = downloader.getDownloadStats(options.dir);

            console.log(chalk.blue('📊 Статистика скачиваний\n'));
            console.log(chalk.cyan(`📁 Всего файлов: ${stats.totalFiles}`));
            console.log(chalk.cyan(`💾 Общий размер: ${stats.totalSizeFormatted}`));

            if (stats.files.length > 0) {
                console.log(chalk.blue('\n📋 Последние файлы:'));
                stats.files.slice(0, 10).forEach((file, index) => {
                    const size = downloader.formatBytes(file.size);
                    const date = file.modified.toLocaleDateString();
                    console.log(chalk.gray(`${index + 1}. ${file.name} (${size}, ${date})`));
                });
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
            process.exit(1);
        }
    });

// Интерактивный режим
program
    .command('interactive')
    .alias('i')
    .description('Интерактивный режим')
    .action(async () => {
        try {
            console.log(chalk.blue('🎵 Интерактивный режим YouTube Music Downloader\n'));

            while (true) {
                const { action } = await inquirer.prompt([
                    {
                        type: 'list',
                        name: 'action',
                        message: 'Что хотите сделать?',
                        choices: [
                            { name: '📥 Скачать трек', value: 'download' },
                            { name: '🔍 Поиск метаданных', value: 'search' },
                            { name: '📊 Статистика', value: 'stats' },
                            { name: '🔧 Настройки', value: 'config' },
                            { name: '🚪 Выход', value: 'exit' }
                        ]
                    }
                ]);

                if (action === 'exit') {
                    console.log(chalk.blue('👋 До свидания!'));
                    break;
                }

                switch (action) {
                    case 'download':
                        const { url, filename } = await inquirer.prompt([
                            { type: 'input', name: 'url', message: 'YouTube URL:', validate: (input) => input.trim() !== '' || 'Введите URL' },
                            { type: 'input', name: 'filename', message: 'Имя файла (необязательно):' }
                        ]);

                        const downloader = createDownloader();
                        setupProgressHandlers(downloader);
                        await downloader.downloadMusic(url.trim(), filename || null);
                        break;

                    case 'search':
                        const { query } = await inquirer.prompt([
                            { type: 'input', name: 'query', message: 'Поисковый запрос:', validate: (input) => input.trim() !== '' || 'Введите запрос' }
                        ]);

                        const searchDownloader = createDownloader();
                        const result = await searchDownloader.searchMetadata(query.trim());
                        
                        if (result.results.length > 0) {
                            result.results.forEach((track, index) => {
                                console.log(chalk.cyan(`${index + 1}. ${track.artist} - ${track.name}`));
                                if (track.album) console.log(chalk.gray(`   💿 ${track.album}`));
                            });
                        } else {
                            console.log(chalk.yellow('Результаты не найдены'));
                        }
                        break;

                    case 'stats':
                        const statsDownloader = createDownloader();
                        const stats = statsDownloader.getDownloadStats();
                        console.log(chalk.cyan(`📁 Файлов: ${stats.totalFiles} | 💾 Размер: ${stats.totalSizeFormatted}`));
                        break;

                    case 'config':
                        // Переиспользуем логику из команды config
                        const configAnswers = await inquirer.prompt([
                            { type: 'input', name: 'outputDir', message: 'Папка для скачиваний:', default: config.outputDir || './downloads' }
                        ]);
                        config.outputDir = configAnswers.outputDir;
                        saveConfig();
                        console.log(chalk.green('✅ Настройки сохранены!'));
                        break;
                }

                console.log(); // Пустая строка для разделения
            }

        } catch (error) {
            console.error(chalk.red(`Ошибка: ${error.message}`));
        }
    });

// Настройка программы
program
    .name('youtube-music-dl')
    .description('YouTube Music Downloader - скачивание музыки с YouTube с автоматическими тегами')
    .version('1.0.0');

// Обработка неизвестных команд
program.on('command:*', () => {
    console.error(chalk.red('Неизвестная команда. Используйте --help для справки.'));
    process.exit(1);
});

// Инициализация
loadConfig();

// Если нет аргументов, показываем help
if (process.argv.length <= 2) {
    program.help();
}

program.parse();
