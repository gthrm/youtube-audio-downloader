const NodeID3 = require('node-id3');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

class TagService {
    constructor() {
        this.supportedFormats = ['.mp3', '.wav', '.flac'];
    }

    /**
     * Применяет ID3 теги к аудиофайлу
     */
    async applyTags(filePath, metadata) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`Файл не найден: ${filePath}`);
            }

            const fileExtension = path.extname(filePath).toLowerCase();
            if (!this.supportedFormats.includes(fileExtension)) {
                throw new Error(`Неподдерживаемый формат файла: ${fileExtension}`);
            }

            // Подготавливаем теги
            const tags = await this.prepareTags(metadata);
            
            // Скачиваем обложку альбома если есть URL
            if (metadata.albumArt && this.isValidUrl(metadata.albumArt)) {
                try {
                    tags.image = await this.downloadAlbumArt(metadata.albumArt);
                } catch (error) {
                    console.warn('Не удалось скачать обложку альбома:', error.message);
                }
            }

            // Применяем теги
            const success = NodeID3.write(tags, filePath);
            
            if (success) {
                return {
                    success: true,
                    filePath: filePath,
                    appliedTags: tags
                };
            } else {
                throw new Error('Не удалось записать теги в файл');
            }

        } catch (error) {
            throw new Error(`Ошибка применения тегов: ${error.message}`);
        }
    }

    /**
     * Подготавливает теги из метаданных
     */
    async prepareTags(metadata) {
        const tags = {};

        // Основные теги
        if (metadata.name || metadata.track) {
            tags.title = metadata.name || metadata.track;
        }
        
        if (metadata.artist) {
            tags.artist = metadata.artist;
            tags.performerInfo = metadata.artist;
        }
        
        if (metadata.album) {
            tags.album = metadata.album;
        }
        
        // Дата релиза
        if (metadata.releaseDate) {
            const year = new Date(metadata.releaseDate).getFullYear();
            if (!isNaN(year)) {
                tags.date = metadata.releaseDate;
                tags.year = year.toString();
            }
        }
        
        // Жанр
        if (metadata.genres && metadata.genres.length > 0) {
            tags.genre = metadata.genres[0]; // Берем первый жанр
        } else if (metadata.tags && metadata.tags.length > 0) {
            tags.genre = metadata.tags[0]; // Или первый тег из Last.fm
        }
        
        // Длительность (в миллисекундах)
        if (metadata.duration) {
            tags.length = metadata.duration.toString();
        }
        
        // Дополнительные теги
        if (metadata.popularity) {
            tags.popularimeter = {
                email: 'spotify@music.app',
                rating: Math.floor(metadata.popularity * 2.55), // Конвертируем 0-100 в 0-255
                counter: metadata.popularity
            };
        }
        
        // Комментарий с дополнительной информацией
        const comments = [];
        if (metadata.spotifyId) {
            comments.push(`Spotify ID: ${metadata.spotifyId}`);
        }
        if (metadata.confidence) {
            comments.push(`Match confidence: ${Math.round(metadata.confidence * 100)}%`);
        }
        if (comments.length > 0) {
            tags.comment = {
                language: 'eng',
                text: comments.join(' | ')
            };
        }
        
        // URL источника
        if (metadata.url) {
            tags.userDefinedUrl = [{
                description: 'Source URL',
                url: metadata.url
            }];
        }

        return tags;
    }

    /**
     * Скачивает и оптимизирует обложку альбома для iPod
     */
    async downloadAlbumArt(imageUrl) {
        try {
            const response = await axios.get(imageUrl, {
                responseType: 'arraybuffer',
                timeout: 10000,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });

            if (response.status === 200 && response.data) {
                // Определяем MIME тип
                const contentType = response.headers['content-type'];
                let mimeType = 'image/jpeg'; // По умолчанию
                
                if (contentType && contentType.includes('image/')) {
                    mimeType = contentType;
                }

                // Оптимизируем изображение для iPod
                const optimizedBuffer = await this.optimizeImageForIPod(response.data, mimeType);

                return {
                    mime: 'image/jpeg', // Всегда конвертируем в JPEG для совместимости
                    type: {
                        id: 3, // Front cover
                        name: 'front cover'
                    },
                    description: 'Album Art (iPod Optimized)',
                    imageBuffer: optimizedBuffer
                };
            }
            
            throw new Error('Пустой ответ от сервера');
        } catch (error) {
            throw new Error(`Не удалось скачать обложку: ${error.message}`);
        }
    }

    /**
     * Оптимизирует изображение для iPod
     */
    async optimizeImageForIPod(imageBuffer, originalMimeType) {
        try {
            const sharp = require('sharp');
            
            // Создаем изображение с помощью Sharp
            let image = sharp(imageBuffer);
            
            // Определяем размеры
            const metadata = await image.metadata();
            const { width, height } = metadata;
            
            // Оптимальные размеры для iPod
            const targetSize = 300; // 300x300 пикселей
            
            // Изменяем размер точно на 300x300 для iPod
            image = image.resize(targetSize, targetSize, {
                fit: 'cover', // Обрезаем до точного размера
                position: 'center' // Центрируем обрезку
            });
            
            // Конвертируем в JPEG с оптимальным качеством
            const optimizedBuffer = await image
                .jpeg({
                    quality: 85, // Оптимальное качество для iPod
                    progressive: false, // Базовый JPEG для лучшей совместимости
                    mozjpeg: true // Используем mozjpeg для лучшего сжатия
                })
                .toBuffer();
            
            console.log(`🖼️  Обложка оптимизирована: ${width}x${height} → ${targetSize}x${targetSize}, размер: ${Math.round(optimizedBuffer.length / 1024)}KB`);
            
            return optimizedBuffer;
            
        } catch (error) {
            console.warn(`⚠️  Не удалось оптимизировать изображение: ${error.message}, используем оригинал`);
            return imageBuffer;
        }
    }

    /**
     * Читает существующие теги из файла
     */
    readTags(filePath) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`Файл не найден: ${filePath}`);
            }

            const tags = NodeID3.read(filePath);
            return tags;
        } catch (error) {
            throw new Error(`Ошибка чтения тегов: ${error.message}`);
        }
    }

    /**
     * Удаляет все теги из файла
     */
    removeTags(filePath) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`Файл не найден: ${filePath}`);
            }

            const success = NodeID3.removeTags(filePath);
            return success;
        } catch (error) {
            throw new Error(`Ошибка удаления тегов: ${error.message}`);
        }
    }

    /**
     * Обновляет только определенные теги
     */
    async updateTags(filePath, newTags) {
        try {
            // Читаем существующие теги
            const existingTags = this.readTags(filePath);
            
            // Объединяем с новыми
            const mergedTags = { ...existingTags, ...newTags };
            
            // Применяем обновленные теги
            const success = NodeID3.write(mergedTags, filePath);
            
            return {
                success: success,
                updatedTags: mergedTags
            };
        } catch (error) {
            throw new Error(`Ошибка обновления тегов: ${error.message}`);
        }
    }

    /**
     * Проверяет валидность URL
     */
    isValidUrl(string) {
        try {
            new URL(string);
            return true;
        } catch (_) {
            return false;
        }
    }

    /**
     * Создает резервную копию файла перед изменением тегов
     */
    createBackup(filePath) {
        try {
            const backupPath = `${filePath}.backup`;
            fs.copyFileSync(filePath, backupPath);
            return backupPath;
        } catch (error) {
            throw new Error(`Не удалось создать резервную копию: ${error.message}`);
        }
    }

    /**
     * Восстанавливает файл из резервной копии
     */
    restoreFromBackup(filePath) {
        try {
            const backupPath = `${filePath}.backup`;
            if (fs.existsSync(backupPath)) {
                fs.copyFileSync(backupPath, filePath);
                fs.unlinkSync(backupPath);
                return true;
            }
            return false;
        } catch (error) {
            throw new Error(`Не удалось восстановить из резервной копии: ${error.message}`);
        }
    }

    /**
     * Валидирует метаданные перед применением
     */
    validateMetadata(metadata) {
        const errors = [];
        
        // Проверяем обязательные поля
        if (!metadata.name && !metadata.track) {
            errors.push('Отсутствует название трека');
        }
        
        if (!metadata.artist) {
            errors.push('Отсутствует исполнитель');
        }
        
        // Проверяем типы данных
        if (metadata.duration && typeof metadata.duration !== 'number') {
            errors.push('Длительность должна быть числом');
        }
        
        if (metadata.year && (isNaN(parseInt(metadata.year)) || parseInt(metadata.year) < 1900 || parseInt(metadata.year) > new Date().getFullYear() + 1)) {
            errors.push('Некорректный год');
        }
        
        return {
            isValid: errors.length === 0,
            errors: errors
        };
    }

    /**
     * Получает информацию о файле
     */
    getFileInfo(filePath) {
        try {
            if (!fs.existsSync(filePath)) {
                throw new Error(`Файл не найден: ${filePath}`);
            }

            const stats = fs.statSync(filePath);
            const extension = path.extname(filePath).toLowerCase();
            
            return {
                path: filePath,
                name: path.basename(filePath),
                size: stats.size,
                extension: extension,
                supported: this.supportedFormats.includes(extension),
                modified: stats.mtime,
                created: stats.birthtime
            };
        } catch (error) {
            throw new Error(`Ошибка получения информации о файле: ${error.message}`);
        }
    }
}

module.exports = TagService;
