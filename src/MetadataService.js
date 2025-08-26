const SpotifyWebApi = require('spotify-web-api-node');
const axios = require('axios');

class MetadataService {
    constructor() {
        this.spotifyApi = new SpotifyWebApi();
        this.lastFmApiKey = null; // Будет настроено позже
    }

    /**
     * Настройка Spotify API
     */
    setupSpotify(clientId, clientSecret) {
        this.spotifyApi.setClientId(clientId);
        this.spotifyApi.setClientSecret(clientSecret);
    }

    /**
     * Настройка Last.fm API
     */
    setupLastFm(apiKey) {
        this.lastFmApiKey = apiKey;
    }

    /**
     * Получение токена доступа Spotify
     */
    async authenticateSpotify() {
        try {
            const data = await this.spotifyApi.clientCredentialsGrant();
            this.spotifyApi.setAccessToken(data.body['access_token']);
            
            // Устанавливаем таймер для обновления токена
            setTimeout(() => {
                this.authenticateSpotify();
            }, (data.body['expires_in'] - 60) * 1000);
            
            return true;
        } catch (error) {
            console.error('Ошибка аутентификации Spotify:', error.message);
            return false;
        }
    }

    /**
     * Поиск трека в Spotify
     */
    async searchSpotifyTrack(query, artist = null) {
        try {
            let searchQuery = query;
            if (artist) {
                searchQuery = `track:"${query}" artist:"${artist}"`;
            }

            const results = await this.spotifyApi.searchTracks(searchQuery, { limit: 5 });
            return results.body.tracks.items.map(track => ({
                name: track.name,
                artist: track.artists[0].name,
                album: track.album.name,
                releaseDate: track.album.release_date,
                duration: track.duration_ms,
                popularity: track.popularity,
                genres: track.artists[0].genres || [],
                albumArt: track.album.images[0]?.url,
                spotifyId: track.id,
                confidence: this.calculateConfidence(query, track.name, artist, track.artists[0].name)
            }));
        } catch (error) {
            console.error('Ошибка поиска в Spotify:', error.message);
            return [];
        }
    }

    /**
     * Поиск трека в Last.fm
     */
    async searchLastFmTrack(track, artist = null) {
        if (!this.lastFmApiKey) {
            return [];
        }

        try {
            const params = {
                method: 'track.search',
                track: track,
                api_key: this.lastFmApiKey,
                format: 'json',
                limit: 5
            };

            if (artist) {
                params.artist = artist;
            }

            const response = await axios.get('http://ws.audioscrobbler.com/2.0/', { params });
            
            if (response.data.results && response.data.results.trackmatches) {
                return response.data.results.trackmatches.track.map(track => ({
                    name: track.name,
                    artist: track.artist,
                    listeners: parseInt(track.listeners),
                    url: track.url,
                    confidence: this.calculateConfidence(params.track, track.name, params.artist, track.artist)
                }));
            }
            
            return [];
        } catch (error) {
            console.error('Ошибка поиска в Last.fm:', error.message);
            return [];
        }
    }

    /**
     * Получение дополнительной информации о треке из Last.fm
     */
    async getLastFmTrackInfo(track, artist) {
        if (!this.lastFmApiKey) {
            return null;
        }

        try {
            const params = {
                method: 'track.getInfo',
                track: track,
                artist: artist,
                api_key: this.lastFmApiKey,
                format: 'json'
            };

            const response = await axios.get('http://ws.audioscrobbler.com/2.0/', { params });
            
            if (response.data.track) {
                const trackInfo = response.data.track;
                return {
                    name: trackInfo.name,
                    artist: trackInfo.artist.name,
                    album: trackInfo.album?.title,
                    duration: trackInfo.duration ? parseInt(trackInfo.duration) : null,
                    tags: trackInfo.toptags?.tag?.map(tag => tag.name) || [],
                    wiki: trackInfo.wiki?.summary,
                    albumArt: trackInfo.album?.image?.find(img => img.size === 'large')?.['#text']
                };
            }
            
            return null;
        } catch (error) {
            console.error('Ошибка получения информации о треке из Last.fm:', error.message);
            return null;
        }
    }

    /**
     * Парсинг названия YouTube видео для извлечения исполнителя и трека
     */
    parseYouTubeTitle(title) {
        // Общие паттерны для YouTube названий музыки
        const patterns = [
            /^(.+?)\s*[-–—]\s*(.+)$/,           // Artist - Song
            /^(.+?)\s*:\s*(.+)$/,              // Artist: Song
            /^(.+?)\s*\|\s*(.+)$/,             // Artist | Song
            /^(.+?)\s*by\s+(.+)$/i,            // Song by Artist
            /^(.+?)\s*–\s*(.+)$/,              // Artist – Song (em dash)
        ];

        for (const pattern of patterns) {
            const match = title.match(pattern);
            if (match) {
                let [, part1, part2] = match;
                
                // Очищаем от лишних символов и скобок
                part1 = this.cleanTitle(part1);
                part2 = this.cleanTitle(part2);
                
                // Определяем что есть что (обычно первая часть - исполнитель)
                if (part1.length > 0 && part2.length > 0) {
                    return {
                        artist: part1,
                        track: part2,
                        confidence: 0.8
                    };
                }
            }
        }
        
        // Если паттерн не найден, возвращаем весь заголовок как название трека
        return {
            artist: null,
            track: this.cleanTitle(title),
            confidence: 0.3
        };
    }

    /**
     * Очистка названия от лишних символов
     */
    cleanTitle(title) {
        return title
            .replace(/\([^)]*\)/g, '')          // Убираем скобки и их содержимое
            .replace(/\[[^\]]*\]/g, '')         // Убираем квадратные скобки
            .replace(/\{[^}]*\}/g, '')          // Убираем фигурные скобки
            .replace(/official|video|audio|hd|4k|lyrics|lyric|music|mv/gi, '') // Убираем ключевые слова
            .replace(/\s+/g, ' ')               // Заменяем множественные пробелы
            .trim();
    }

    /**
     * Расчет уверенности совпадения
     */
    calculateConfidence(searchTrack, foundTrack, searchArtist = null, foundArtist = null) {
        let confidence = 0;
        
        // Сравнение названий треков
        const trackSimilarity = this.stringSimilarity(
            searchTrack.toLowerCase(), 
            foundTrack.toLowerCase()
        );
        confidence += trackSimilarity * 0.7;
        
        // Сравнение исполнителей (если есть)
        if (searchArtist && foundArtist) {
            const artistSimilarity = this.stringSimilarity(
                searchArtist.toLowerCase(), 
                foundArtist.toLowerCase()
            );
            confidence += artistSimilarity * 0.3;
        }
        
        return Math.min(confidence, 1.0);
    }

    /**
     * Вычисление схожести строк (простой алгоритм)
     */
    stringSimilarity(str1, str2) {
        const longer = str1.length > str2.length ? str1 : str2;
        const shorter = str1.length > str2.length ? str2 : str1;
        
        if (longer.length === 0) {
            return 1.0;
        }
        
        const editDistance = this.levenshteinDistance(longer, shorter);
        return (longer.length - editDistance) / longer.length;
    }

    /**
     * Расстояние Левенштейна
     */
    levenshteinDistance(str1, str2) {
        const matrix = [];
        
        for (let i = 0; i <= str2.length; i++) {
            matrix[i] = [i];
        }
        
        for (let j = 0; j <= str1.length; j++) {
            matrix[0][j] = j;
        }
        
        for (let i = 1; i <= str2.length; i++) {
            for (let j = 1; j <= str1.length; j++) {
                if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(
                        matrix[i - 1][j - 1] + 1,
                        matrix[i][j - 1] + 1,
                        matrix[i - 1][j] + 1
                    );
                }
            }
        }
        
        return matrix[str2.length][str1.length];
    }

    /**
     * Комбинированный поиск метаданных
     */
    async findMetadata(youtubeTitle, youtubeAuthor = null, youtubeThumbnail = null) {
        // Парсим название YouTube видео
        const parsed = this.parseYouTubeTitle(youtubeTitle);
        
        let searchResults = [];
        
        // Поиск в Spotify
        if (this.spotifyApi.getAccessToken()) {
            const spotifyResults = await this.searchSpotifyTrack(parsed.track, parsed.artist);
            searchResults = searchResults.concat(spotifyResults.map(r => ({ ...r, source: 'spotify' })));
        }
        
        // Поиск в Last.fm
        const lastFmResults = await this.searchLastFmTrack(parsed.track, parsed.artist);
        searchResults = searchResults.concat(lastFmResults.map(r => ({ ...r, source: 'lastfm' })));
        
        // Если ничего не найдено, пробуем альтернативные поисковые запросы
        if (searchResults.length === 0) {
            searchResults = await this.tryAlternativeSearches(youtubeTitle, youtubeAuthor);
        }
        
        // Объединяем результаты и сортируем по уверенности
        searchResults.sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
        
        // Если все еще ничего не найдено, создаем базовые метаданные из YouTube
        let bestMatch = searchResults[0] || null;
        if (!bestMatch) {
            bestMatch = this.createFallbackMetadata(youtubeTitle, youtubeAuthor, parsed);
        }
        
        // Добавляем YouTube обложку если нет обложки из внешних источников
        if (bestMatch && !bestMatch.albumArt && youtubeThumbnail) {
            bestMatch.albumArt = youtubeThumbnail;
            bestMatch.albumArtSource = 'youtube';
        }
        
        return {
            parsed,
            results: searchResults.slice(0, 3), // Топ 3 результата
            bestMatch,
            hasExternalMetadata: searchResults.length > 0
        };
    }

    /**
     * Альтернативные стратегии поиска
     */
    async tryAlternativeSearches(youtubeTitle, youtubeAuthor = null) {
        const results = [];
        
        // Стратегия 1: Поиск только по названию трека (без исполнителя)
        const cleanTitle = this.cleanTitle(youtubeTitle);
        if (this.spotifyApi.getAccessToken()) {
            const spotifyAlt = await this.searchSpotifyTrack(cleanTitle);
            results.push(...spotifyAlt.map(r => ({ ...r, source: 'spotify_alt', confidence: (r.confidence || 0) * 0.8 })));
        }
        
        const lastfmAlt = await this.searchLastFmTrack(cleanTitle);
        results.push(...lastfmAlt.map(r => ({ ...r, source: 'lastfm_alt', confidence: (r.confidence || 0) * 0.8 })));
        
        // Стратегия 2: Использование автора YouTube канала как исполнителя
        if (youtubeAuthor && youtubeAuthor !== 'YouTube') {
            const authorClean = this.cleanTitle(youtubeAuthor);
            if (this.spotifyApi.getAccessToken()) {
                const spotifyAuthor = await this.searchSpotifyTrack(cleanTitle, authorClean);
                results.push(...spotifyAuthor.map(r => ({ ...r, source: 'spotify_author', confidence: (r.confidence || 0) * 0.9 })));
            }
            
            const lastfmAuthor = await this.searchLastFmTrack(cleanTitle, authorClean);
            results.push(...lastfmAuthor.map(r => ({ ...r, source: 'lastfm_author', confidence: (r.confidence || 0) * 0.9 })));
        }
        
        // Стратегия 3: Поиск по ключевым словам из названия
        const keywords = this.extractKeywords(youtubeTitle);
        if (keywords.length >= 2) {
            const keywordQuery = keywords.slice(0, 3).join(' ');
            if (this.spotifyApi.getAccessToken()) {
                const spotifyKeywords = await this.searchSpotifyTrack(keywordQuery);
                results.push(...spotifyKeywords.map(r => ({ ...r, source: 'spotify_keywords', confidence: (r.confidence || 0) * 0.6 })));
            }
        }
        
        return results;
    }

    /**
     * Создание базовых метаданных из YouTube данных
     */
    createFallbackMetadata(youtubeTitle, youtubeAuthor, parsed) {
        return {
            name: parsed.track || this.cleanTitle(youtubeTitle),
            artist: parsed.artist || youtubeAuthor || 'Unknown Artist',
            album: youtubeAuthor || 'YouTube',
            source: 'youtube_fallback',
            confidence: 0.3,
            isFallback: true,
            originalTitle: youtubeTitle
        };
    }

    /**
     * Извлечение ключевых слов из названия
     */
    extractKeywords(title) {
        const stopWords = ['official', 'video', 'audio', 'music', 'hd', '4k', 'lyrics', 'lyric', 'mv', 'clip', 'feat', 'ft'];
        
        return title
            .toLowerCase()
            .replace(/[^\w\s]/g, ' ')
            .split(/\s+/)
            .filter(word => word.length > 2 && !stopWords.includes(word))
            .slice(0, 5);
    }
}

module.exports = MetadataService;
