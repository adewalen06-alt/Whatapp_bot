/**
 * Video Downloader - Download video from YouTube
 */
const youtubedl = require('youtube-dl-exec');
const ffmpegPath = require('ffmpeg-static');
const fs = require('fs');
const path = require('path');

const TMP_DIR = path.join(__dirname, '../../tmp');
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

module.exports = {
  name: 'ytvideo',
  aliases: ['ytv', 'ytmp4', 'video'],
  category: 'media',
  description: 'Download video from YouTube',
  usage: '.video <video name or URL>',

  async execute(sock, msg, args, extra) {
    const chatId = msg.key.remoteJid;
    const text = args.join(' ').trim();

    if (!text) {
      return extra.reply('❌ Usage: .video <video name or URL>\n\nExample: .video Blinding Lights');
    }

    try {
      await extra.reply('⏳ Searching...');

      let videoUrl, videoTitle, videoThumb, videoDuration;

      if (/^https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(text)) {
        videoUrl = text;
      } else {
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

      const info = await youtubedl(videoUrl, {
        dumpSingleJson: true,
        skipDownload: true,
        noWarnings: true,
        noPlaylist: true
      }, { timeout: 60_000 });
      videoTitle = info.title;
      videoThumb = info.thumbnail;
      videoDuration = Number(info.duration) || 0;

      if (videoDuration > 300) {
        return extra.reply('❌ Video too long (max 5 minutes for video download). Use .song for audio of longer content.\n\nTitle: ' + videoTitle);
      }

      if (videoThumb) {
        await sock.sendMessage(chatId, {
          image: { url: videoThumb },
          caption: `🎬 *${videoTitle}*\n⬇️ Downloading video...`
        }, { quoted: msg });
      }

      const tempDir = fs.mkdtempSync(path.join(TMP_DIR, 'video-'));
      const tmpFile = path.join(tempDir, 'video.mp4');
      let videoBuffer;
      try {
        const downloadOptions = {
          format: 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
          mergeOutputFormat: 'mp4',
          output: tmpFile,
          noPlaylist: true,
          noWarnings: true
        };
        if (ffmpegPath) downloadOptions.ffmpegLocation = ffmpegPath;
        await youtubedl(videoUrl, downloadOptions, { timeout: 180_000 });
        videoBuffer = fs.readFileSync(tmpFile);
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }

      await sock.sendMessage(chatId, {
        video: videoBuffer,
        mimetype: 'video/mp4',
        caption: `🎬 *${videoTitle}*`
      }, { quoted: msg });

    } catch (err) {
      console.error('[video] Download failed:', err.stderr || err.message);
      await extra.reply('❌ Download failed. YouTube may be temporarily unavailable; try a shorter video or a different link.');
    }
  }
};
