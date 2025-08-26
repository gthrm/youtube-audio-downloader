const ytdl = require('@distube/ytdl-core');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

class YouTubeDownloader extends EventEmitter {
    constructor(options = {}) {
        super();
        this.outputDir = options.outputDir || './downloads';
        this.quality = options.quality || 'highestaudio';
        
        // Создаем папку для скачиваний если она не существует
        if (!fs.existsSync(this.outputDir)) {
            fs.mkdirSync(this.outputDir, { recursive: true });
        }
    }

    /**
     * Проверяет валидность YouTube URL
     */
    isValidYouTubeUrl(url) {
        return ytdl.validateURL(url);
    }

    /**
     * Получает информацию о видео
     */
    async getVideoInfo(url) {
        try {
            if (!this.isValidYouTubeUrl(url)) {
                throw new Error('Неверный YouTube URL');
            }

            const info = await ytdl.getInfo(url);
            const videoDetails = info.videoDetails;
            
            return {
                title: videoDetails.title,
                author: videoDetails.author.name,
                lengthSeconds: parseInt(videoDetails.lengthSeconds),
                description: videoDetails.description,
                keywords: videoDetails.keywords,
                viewCount: videoDetails.viewCount,
                publishDate: videoDetails.publishDate,
                videoId: videoDetails.videoId,
                thumbnail: videoDetails.thumbnails[videoDetails.thumbnails.length - 1].url
            };
        } catch (error) {
            throw new Error(`Ошибка получения информации о видео: ${error.message}`);
        }
    }

    /**
     * Скачивает аудио из YouTube видео
     */
    async downloadAudio(url, filename = null) {
        try {
            const videoInfo = await this.getVideoInfo(url);
            
            // Генерируем имя файла если не предоставлено
            if (!filename) {
                filename = this.sanitizeFilename(videoInfo.title);
            }
            
            const outputPath = path.join(this.outputDir, `${filename}.mp3`);
            
            this.emit('start', { videoInfo, outputPath });

            return new Promise((resolve, reject) => {
                const stream = ytdl(url, {
                    filter: 'audioonly',
                    quality: this.quality,
                    highWaterMark: 1 << 25
                });

                ffmpeg(stream)
                    .audioBitrate(320)
                    .audioCodec('libmp3lame')
                    .format('mp3')
                    .on('start', (commandLine) => {
                        this.emit('ffmpeg-start', commandLine);
                    })
                    .on('progress', (progress) => {
                        this.emit('progress', progress);
                    })
                    .on('end', () => {
                        this.emit('complete', { outputPath, videoInfo });
                        resolve({
                            outputPath,
                            videoInfo,
                            filename: `${filename}.mp3`
                        });
                    })
                    .on('error', (error) => {
                        this.emit('error', error);
                        reject(error);
                    })
                    .save(outputPath);
            });

        } catch (error) {
            this.emit('error', error);
            throw error;
        }
    }

    /**
     * Очищает имя файла от недопустимых символов
     */
    sanitizeFilename(filename) {
        return filename
            .replace(/[<>:"/\\|?*]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .substring(0, 200); // Ограничиваем длину
    }

    /**
     * Получает список форматов аудио для видео
     */
    async getAudioFormats(url) {
        try {
            const info = await ytdl.getInfo(url);
            return info.formats.filter(format => format.hasAudio && !format.hasVideo);
        } catch (error) {
            throw new Error(`Ошибка получения форматов: ${error.message}`);
        }
    }

    /**
     * Скачивает плейлист (если URL ведет на плейлист)
     */
    async downloadPlaylist(playlistUrl) {
        // Эта функциональность может быть добавлена позже
        throw new Error('Скачивание плейлистов пока не поддерживается');
    }
}

module.exports = YouTubeDownloader;
