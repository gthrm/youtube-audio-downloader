const YouTubeDownloader = require('./YouTubeDownloader');
const MetadataService = require('./MetadataService');
const TagService = require('./TagService');
const { EventEmitter } = require('events');

class MusicDownloader extends EventEmitter {
    constructor(options = {}) {
        super();
        
        this.downloader = new YouTubeDownloader({
            outputDir: options.outputDir || './downloads',
            quality: options.quality || 'highestaudio'
        });
        
        this.metadataService = new MetadataService();
        this.tagService = new TagService();
        
        this.options = {
            autoTag: options.autoTag !== false, // По умолчанию включено
            createBackup: options.createBackup || false,
            skipExisting: options.skipExisting || false,
            ...options
        };

        // Пробрасываем события от загрузчика
        this.downloader.on('start', (data) => this.emit('download-start', data));
        this.downloader.on('progress', (data) => this.emit('download-progress', data));
        this.downloader.on('complete', (data) => this.emit('download-complete', data));
        this.downloader.on('error', (error) => this.emit('download-error', error));
    }

    /**
     * Настройка Spotify API
     */
    setupSpotify(clientId, clientSecret) {
        this.metadataService.setupSpotify(clientId, clientSecret);
        return this.metadataService.authenticateSpotify();
    }

    /**
     * Настройка Last.fm API
     */
    setupLastFm(apiKey) {
        this.metadataService.setupLastFm(apiKey);
    }

    /**
     * Основной метод для скачивания музыки с YouTube
     */
    async downloadMusic(url, customFilename = null, customMetadata = null) {
        try {
            this.emit('start', { url });

            // 1. Получаем информацию о видео
            this.emit('info', 'Получение информации о видео...');
            const videoInfo = await this.downloader.getVideoInfo(url);
            this.emit('video-info', videoInfo);

            // 2. Ищем метаданные если не предоставлены
            let metadata = customMetadata;
            if (!metadata && this.options.autoTag) {
                this.emit('info', 'Поиск метаданных...');
                const metadataResult = await this.metadataService.findMetadata(
                    videoInfo.title, 
                    videoInfo.author,
                    videoInfo.thumbnail // Передаем обложку YouTube
                );
                this.emit('metadata-found', metadataResult);
                metadata = metadataResult.bestMatch;
            }

            // 3. Скачиваем аудио
            this.emit('info', 'Начинаем скачивание...');
            const downloadResult = await this.downloader.downloadAudio(url, customFilename);
            this.emit('download-finished', downloadResult);

            // 4. Применяем теги если найдены метаданные
            if (metadata && this.options.autoTag) {
                this.emit('info', 'Применение метаданных...');
                
                // Создаем резервную копию если требуется
                if (this.options.createBackup) {
                    this.tagService.createBackup(downloadResult.outputPath);
                }

                try {
                    const tagResult = await this.tagService.applyTags(downloadResult.outputPath, metadata);
                    this.emit('tags-applied', tagResult);
                } catch (tagError) {
                    this.emit('warning', `Не удалось применить теги: ${tagError.message}`);
                    
                    // Восстанавливаем из резервной копии при ошибке
                    if (this.options.createBackup) {
                        this.tagService.restoreFromBackup(downloadResult.outputPath);
                    }
                }
            }

            const result = {
                success: true,
                videoInfo,
                metadata,
                filePath: downloadResult.outputPath,
                filename: downloadResult.filename
            };

            this.emit('complete', result);
            return result;

        } catch (error) {
            this.emit('error', error);
            throw error;
        }
    }

    /**
     * Скачивание нескольких треков
     */
    async downloadMultiple(urls, options = {}) {
        const results = [];
        const { concurrent = 1, skipErrors = true } = options;

        this.emit('batch-start', { total: urls.length, concurrent });

        if (concurrent === 1) {
            // Последовательное скачивание
            for (let i = 0; i < urls.length; i++) {
                this.emit('batch-progress', { current: i + 1, total: urls.length, url: urls[i] });
                
                try {
                    const result = await this.downloadMusic(urls[i]);
                    results.push({ success: true, url: urls[i], result });
                } catch (error) {
                    const errorResult = { success: false, url: urls[i], error: error.message };
                    results.push(errorResult);
                    
                    if (!skipErrors) {
                        throw error;
                    }
                    
                    this.emit('batch-error', errorResult);
                }
            }
        } else {
            // Параллельное скачивание (ограниченное)
            const chunks = this.chunkArray(urls, concurrent);
            
            for (const chunk of chunks) {
                const promises = chunk.map(async (url) => {
                    try {
                        const result = await this.downloadMusic(url);
                        return { success: true, url, result };
                    } catch (error) {
                        const errorResult = { success: false, url, error: error.message };
                        if (!skipErrors) {
                            throw error;
                        }
                        return errorResult;
                    }
                });

                const chunkResults = await Promise.all(promises);
                results.push(...chunkResults);
                
                this.emit('batch-progress', { 
                    current: results.length, 
                    total: urls.length, 
                    completed: results.filter(r => r.success).length,
                    failed: results.filter(r => !r.success).length
                });
            }
        }

        const batchResult = {
            total: urls.length,
            successful: results.filter(r => r.success).length,
            failed: results.filter(r => !r.success).length,
            results
        };

        this.emit('batch-complete', batchResult);
        return batchResult;
    }

    /**
     * Только поиск метаданных без скачивания
     */
    async searchMetadata(query) {
        return await this.metadataService.findMetadata(query);
    }

    /**
     * Применение тегов к существующему файлу
     */
    async applyTagsToFile(filePath, metadata) {
        return await this.tagService.applyTags(filePath, metadata);
    }

    /**
     * Получение информации о YouTube видео
     */
    async getVideoInfo(url) {
        return await this.downloader.getVideoInfo(url);
    }

    /**
     * Проверка валидности YouTube URL
     */
    isValidYouTubeUrl(url) {
        return this.downloader.isValidYouTubeUrl(url);
    }

    /**
     * Разбивка массива на чанки
     */
    chunkArray(array, chunkSize) {
        const chunks = [];
        for (let i = 0; i < array.length; i += chunkSize) {
            chunks.push(array.slice(i, i + chunkSize));
        }
        return chunks;
    }

    /**
     * Получение статистики по скачанным файлам
     */
    getDownloadStats(downloadDir = null) {
        const dir = downloadDir || this.downloader.outputDir;
        const fs = require('fs');
        const path = require('path');

        if (!fs.existsSync(dir)) {
            return { totalFiles: 0, totalSize: 0, files: [] };
        }

        const files = fs.readdirSync(dir)
            .filter(file => ['.mp3', '.wav', '.flac'].includes(path.extname(file).toLowerCase()))
            .map(file => {
                const filePath = path.join(dir, file);
                const stats = fs.statSync(filePath);
                return {
                    name: file,
                    path: filePath,
                    size: stats.size,
                    modified: stats.mtime
                };
            });

        const totalSize = files.reduce((sum, file) => sum + file.size, 0);

        return {
            totalFiles: files.length,
            totalSize,
            totalSizeFormatted: this.formatBytes(totalSize),
            files: files.sort((a, b) => b.modified - a.modified)
        };
    }

    /**
     * Форматирование размера файла
     */
    formatBytes(bytes, decimals = 2) {
        if (bytes === 0) return '0 Bytes';

        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];

        const i = Math.floor(Math.log(bytes) / Math.log(k));

        return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    }

    /**
     * Очистка временных файлов
     */
    cleanup() {
        // Здесь можно добавить логику очистки временных файлов
        this.emit('cleanup-complete');
    }
}

module.exports = MusicDownloader;
