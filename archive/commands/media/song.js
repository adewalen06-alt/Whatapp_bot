/**
 * Song Downloader - Download audio from YouTube
 */
const youtubedl = require('youtube-dl-exec');
const ffmpegPath = require('ffmpeg-static');
const fs = require('fs');
const path = require('path');

const TMP_DIR = path.join(__dirname, '../../tmp');
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

module.exports = {
  name: 'song',
  aliases: ['play', 'music', 'yta'],
  category: 'media',
  description: 'Download audio from YouTube',
  usage: '.song <song name or YouTube link>',

  async execute(sock, msg, args, extra) {
    const chatId = msg.key.remoteJid;
    const text = args.join(' ').trim();

    if (!text) {
      return extra.reply('❌ Usage: .song <song name or YouTube link>\n\nExample: .song Shape of You');
    }

    let stage = 'searching for video';
    try {
      await extra.reply('⏳ Searching...');

      let videoUrl, videoTitle, videoThumb, videoDuration;

      if (/^https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(text)) {
        videoUrl = text;
      } else {
        stage = 'searching YouTube';
        const search = await youtubedl(`ytsearch1:${text}`, {
          dumpSingleJson: true,
          skipDownload: true,
          noWarnings: true,
          noPlaylist: true
        }, { timeout: 60_000 });
        const result = search.entries?.find(entry => entry.webpage_url || entry.url);
        if (!result) return extra.reply('❌ No results found for: ' + text);
        videoUrl = result.webpage_url || result.url;
      }

      stage = 'reading video information';
      const info = await youtubedl(videoUrl, {
        dumpSingleJson: true,
        skipDownload: true,
        noWarnings: true,
        noPlaylist: true
      }, { timeout: 60_000 });
      videoTitle = info.title;
      videoThumb = info.thumbnail;
      videoDuration = Number(info.duration) || 0;

      if (videoDuration > 600) {
        return extra.reply('❌ Video too long (max 10 minutes). Title: ' + videoTitle);
      }

      if (videoThumb) {
        stage = 'sending video thumbnail';
        await sock.sendMessage(chatId, {
          image: { url: videoThumb },
          caption: `🎵 *${videoTitle}*\n⬇️ Downloading audio...`
        }, { quoted: msg });
      }

      const tempDir = fs.mkdtempSync(path.join(TMP_DIR, 'song-'));
      const tmpFile = path.join(tempDir, 'audio.mp3');
      let audioBuffer;
      try {
        stage = 'downloading audio';
        const downloadOptions = {
          extractAudio: true,
          audioFormat: 'mp3',
          audioQuality: '0',
          output: tmpFile,
          noPlaylist: true,
          noWarnings: true
        };
        if (ffmpegPath) downloadOptions.ffmpegLocation = ffmpegPath;
        await youtubedl(videoUrl, downloadOptions, { timeout: 180_000 });
        audioBuffer = fs.readFileSync(tmpFile);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }

      stage = 'sending audio to WhatsApp';
      await sock.sendMessage(chatId, {
        audio: audioBuffer,
        mimetype: 'audio/mpeg',
        ptt: false
      }, { quoted: msg });

    } catch (err) {
      const error = err && typeof err === 'object' ? err : {};
      const details = [
        error.stderr,
        error.message,
        error.stdout,
        error.cause?.message,
        typeof err === 'string' ? err : ''
      ].find(value => typeof value === 'string' && value.trim());
      const summary = details?.trim().slice(-2000) || 'No error output was provided';
      console.error('[song] Download failed:', {
        stage,
        exitCode: error.exitCode ?? null,
        signal: error.signal ?? null,
        code: error.code ?? null,
        details: summary
      });
      await extra.reply('❌ Download failed. YouTube may be temporarily unavailable; try again later or use a different video.');
    }
  }
};
