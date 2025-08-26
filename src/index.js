const MusicDownloader = require('./MusicDownloader');
const YouTubeDownloader = require('./YouTubeDownloader');
const MetadataService = require('./MetadataService');
const TagService = require('./TagService');

module.exports = {
    MusicDownloader,
    YouTubeDownloader,
    MetadataService,
    TagService
};

// Если файл запущен напрямую, запускаем CLI
if (require.main === module) {
    require('./cli');
}
