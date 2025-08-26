#!/usr/bin/env node

// Пример использования YouTube Music Downloader

const { MusicDownloader } = require('./src');
const chalk = require('chalk');

async function example() {
    console.log(chalk.blue('🎵 Пример использования YouTube Music Downloader\n'));
    
    // Создание экземпляра загрузчика
    const downloader = new MusicDownloader({
        outputDir: './downloads',
        quality: 'highestaudio',
        autoTag: true,
        createBackup: false
    });

    // Обработка событий
    downloader.on('start', () => {
        console.log(chalk.blue('🚀 Начинаем скачивание...'));
    });

    downloader.on('video-info', (info) => {
        console.log(chalk.cyan(`📺 ${info.title}`));
        console.log(chalk.gray(`👤 ${info.author}`));
    });

    downloader.on('metadata-found', (result) => {
        if (result.bestMatch) {
            console.log(chalk.green(`🎵 Найдено: ${result.bestMatch.artist} - ${result.bestMatch.name}`));
            if (result.bestMatch.album) {
                console.log(chalk.gray(`💿 Альбом: ${result.bestMatch.album}`));
            }
        } else {
            console.log(chalk.yellow('⚠️  Метаданные не найдены'));
        }
    });

    downloader.on('download-progress', (progress) => {
        if (progress.percent) {
            process.stdout.write(`\r📥 Скачивание: ${Math.round(progress.percent)}%`);
        }
    });

    downloader.on('tags-applied', () => {
        console.log('\n🏷️  Теги применены');
    });

    downloader.on('complete', (result) => {
        console.log(chalk.green('✅ Готово!'));
        console.log(chalk.gray(`📁 ${result.filePath}`));
    });

    downloader.on('error', (error) => {
        console.error(chalk.red(`❌ Ошибка: ${error.message}`));
    });

    downloader.on('warning', (message) => {
        console.warn(chalk.yellow(`⚠️  ${message}`));
    });

    // Пример скачивания (замените на реальный URL)
    const exampleUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'; // Rick Roll для примера
    
    try {
        console.log(chalk.yellow('Примечание: Замените URL в example.js на реальный YouTube URL'));
        console.log(chalk.gray('Для демонстрации используется тестовый URL\n'));

        // Получение информации о видео без скачивания
        if (downloader.isValidYouTubeUrl(exampleUrl)) {
            const videoInfo = await downloader.getVideoInfo(exampleUrl);
            console.log(chalk.blue('📺 Информация о видео:'));
            console.log(`Название: ${videoInfo.title}`);
            console.log(`Автор: ${videoInfo.author}`);
            console.log(`Длительность: ${Math.floor(videoInfo.lengthSeconds / 60)}:${(videoInfo.lengthSeconds % 60).toString().padStart(2, '0')}`);
            
            // Поиск метаданных
            console.log('\n🔍 Поиск метаданных...');
            const metadataResult = await downloader.searchMetadata(videoInfo.title);
            
            if (metadataResult.results.length > 0) {
                console.log(chalk.green('✅ Найденные метаданные:'));
                metadataResult.results.slice(0, 3).forEach((track, index) => {
                    console.log(`${index + 1}. ${track.artist} - ${track.name}`);
                    if (track.album) console.log(`   💿 ${track.album}`);
                    if (track.confidence) console.log(`   🎯 Уверенность: ${Math.round(track.confidence * 100)}%`);
                });
            } else {
                console.log(chalk.yellow('⚠️  Метаданные не найдены'));
            }
            
            console.log(chalk.blue('\n💡 Для полного скачивания раскомментируйте строку ниже в example.js'));
            console.log(chalk.gray('// const result = await downloader.downloadMusic(exampleUrl);'));
            
            // Раскомментируйте следующую строку для реального скачивания:
            // const result = await downloader.downloadMusic(exampleUrl);
            
        } else {
            console.log(chalk.red('❌ Неверный YouTube URL'));
        }
        
    } catch (error) {
        console.error(chalk.red(`Ошибка: ${error.message}`));
    }
}

// Запуск примера
if (require.main === module) {
    example().catch(console.error);
}

module.exports = example;
