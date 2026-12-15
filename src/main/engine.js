const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn, execFile } = require('child_process');
const { EventEmitter } = require('events');

const YTDLP_DOWNLOAD_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

let ffmpegStaticPath = null;
try {
  ffmpegStaticPath = require('ffmpeg-static');
} catch {
  ffmpegStaticPath = null;
}

function isUsableBinary(filePath, minBytes = 500 * 1024) {
  try {
    return Boolean(filePath && fs.existsSync(filePath) && fs.statSync(filePath).size >= minBytes);
  } catch {
    return false;
  }
}

function copyAtomicIfNeeded(src, dest, minBytes = 500 * 1024) {
  if (!isUsableBinary(src, minBytes)) return false;
  if (isUsableBinary(dest, minBytes)) return true;
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${process.pid}.tmp`;
    fs.copyFileSync(src, tmp);
    try {
      fs.renameSync(tmp, dest);
    } catch {
      try { fs.unlinkSync(tmp); } catch {}
    }
    return isUsableBinary(dest, minBytes);
  } catch {
    return false;
  }
}

function downloadYtDlpBinary(dest, url = YTDLP_DOWNLOAD_URL, maxRedirects = 8) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Too many redirects downloading yt-dlp.exe'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });

    const req = https.get(url, { headers: { 'User-Agent': 'RetroTube-Deck/2.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(downloadYtDlpBinary(dest, res.headers.location, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} while downloading yt-dlp.exe`));
      }

      const tmp = `${dest}.${process.pid}.tmp`;
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => {
        out.close(() => {
          try {
            if (fs.existsSync(dest)) fs.unlinkSync(dest);
            fs.renameSync(tmp, dest);
            resolve(dest);
          } catch (err) {
            reject(err);
          }
        });
      });
      out.on('error', (err) => {
        out.close(() => {
          try { fs.unlinkSync(tmp); } catch {}
          reject(err);
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(90000, () => req.destroy(new Error('Timed out downloading yt-dlp.exe')));
  });
}

function getBundledFfmpegCandidates(appPath) {
  const list = [];
  if (ffmpegStaticPath) {
    if (ffmpegStaticPath.includes('app.asar')) {
      list.push(ffmpegStaticPath.replace('app.asar', 'app.asar.unpacked'));
    }
    list.push(ffmpegStaticPath);
  }
  if (process.resourcesPath) {
    list.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'));
    list.push(path.join(process.resourcesPath, 'bin', 'ffmpeg.exe'));
  }
  if (appPath) {
    list.push(path.join(appPath, 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'));
  }
  return list;
}

function getBundledYtDlpCandidates(isPackaged, appPath) {
  const execDir = path.dirname(process.execPath || '');
  const list = [];
  if (process.resourcesPath) {
    list.push(path.join(process.resourcesPath, 'bin', 'yt-dlp.exe'));
  }
  if (execDir) {
    list.push(path.join(execDir, 'resources', 'bin', 'yt-dlp.exe'));
    list.push(path.join(execDir, 'bin', 'yt-dlp.exe'));
  }
  if (appPath) {
    list.push(path.join(appPath, 'bin', 'yt-dlp.exe'));
    if (appPath.includes('app.asar')) {
      list.push(path.join(path.dirname(appPath), 'bin', 'yt-dlp.exe'));
    }
  }
  if (!isPackaged) {
    list.push(path.join(process.cwd(), 'bin', 'yt-dlp.exe'));
  }
  return list;
}

function resolveFfmpegPath(appPath, userDataPath) {
  if (userDataPath) {
    const persistent = path.join(userDataPath, 'bin', 'ffmpeg.exe');
    if (isUsableBinary(persistent)) return persistent;
  }
  for (const candidate of getBundledFfmpegCandidates(appPath)) {
    if (isUsableBinary(candidate)) return candidate;
  }
  return null;
}

function resolveYtDlpPath(isPackaged, appPath, userDataPath) {
  if (userDataPath) {
    const persistent = path.join(userDataPath, 'bin', 'yt-dlp.exe');
    if (isUsableBinary(persistent)) return persistent;
  }
  for (const candidate of getBundledYtDlpCandidates(isPackaged, appPath)) {
    if (isUsableBinary(candidate)) return candidate;
  }
  return userDataPath
    ? path.join(userDataPath, 'bin', 'yt-dlp.exe')
    : path.join(appPath || process.cwd(), 'bin', 'yt-dlp.exe');
}

function formatCodec(codec) {
  if (!codec || codec === 'none') return 'NONE';
  const c = codec.toLowerCase();
  if (c.startsWith('av01')) return 'AV1';
  if (c.startsWith('vp09') || c.startsWith('vp9')) return 'VP9';
  if (c.startsWith('avc1') || c.startsWith('h264')) return 'H.264';
  if (c.startsWith('hev1') || c.startsWith('hvc1')) return 'HEVC';
  if (c.startsWith('mp4a')) return 'AAC';
  if (c.startsWith('opus')) return 'OPUS';
  if (c.startsWith('flac')) return 'FLAC';
  return codec.split('.')[0].toUpperCase();
}

function resolutionBadge(height) {
  if (!height) return 'VIDEO';
  if (height >= 4320) return '8K UHD';
  if (height >= 2160) return '4K UHD';
  if (height >= 1440) return '2K QHD';
  if (height >= 1080) return 'Full HD';
  if (height >= 720) return 'HD';
  if (height >= 480) return 'SD';
  return 'LOW';
}

function estimateBytes(format, durationSec) {
  if (typeof format.filesize === 'number' && format.filesize > 0) {
    return format.filesize;
  }
  if (typeof format.filesize_approx === 'number' && format.filesize_approx > 0) {
    return format.filesize_approx;
  }
  const bitrateKbps = format.tbr || format.vbr || format.abr || 0;
  if (bitrateKbps > 0 && durationSec > 0) {
    return Math.round((bitrateKbps * 1000 / 8) * durationSec);
  }
  return null;
}

function formatDuration(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return 'LIVE';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function sanitizeFolderName(name) {
  return String(name || 'Playlist')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'Playlist';
}

function normalizeYoutubeUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function isValidUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function detectUrlKind(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    const listId = parsed.searchParams.get('list');
    const videoId = parsed.searchParams.get('v');

    if (host.includes('youtube.com')) {
      if (pathname.startsWith('/playlist')) {
        return { isPlaylist: true, hasPlaylist: true, playlistUrl: url };
      }
      if (/^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/.test(pathname)) {
        return { isPlaylist: true, hasPlaylist: true, playlistUrl: url };
      }
      if (videoId && listId && !listId.startsWith('RD')) {
        return {
          isPlaylist: false,
          hasPlaylist: true,
          playlistUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
        };
      }
    }
    if (host.includes('youtu.be') && listId && !listId.startsWith('RD')) {
      return {
        isPlaylist: false,
        hasPlaylist: true,
        playlistUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
      };
    }
  } catch {
    // ignore
  }
  return { isPlaylist: false, hasPlaylist: false, playlistUrl: null };
}

function pickThumbnail(info) {
  if (info.thumbnail) return info.thumbnail;
  if (Array.isArray(info.thumbnails) && info.thumbnails.length > 0) {
    const sorted = [...info.thumbnails].sort((a, b) => (b.width || 0) - (a.width || 0));
    return sorted[0].url || '';
  }
  return '';
}

function normalizeTimestamp(raw) {
  const t = String(raw || '').trim();
  if (!t) return '';
  if (/^\d+(\.\d+)?$/.test(t)) return t;
  if (/^\d{1,2}:\d{2}(:\d{2})?(\.\d+)?$/.test(t)) return t;
  return '';
}

function resolveFilenameTemplate(templateKey, isPlaylistItem = false) {
  if (isPlaylistItem && (!templateKey || templateKey === 'title_id')) {
    return '%(playlist_index)02d - %(title).130B.%(ext)s';
  }
  switch (templateKey) {
    case 'title_only':
      return '%(title).140B.%(ext)s';
    case 'channel_title':
      return '%(uploader).55B - %(title).115B.%(ext)s';
    case 'title_res':
      return '%(title).120B [%(height)sp].%(ext)s';
    case 'playlist_index':
      return '%(playlist_index)02d - %(title).130B.%(ext)s';
    case 'title_id':
    default:
      return '%(title).140B [%(id)s].%(ext)s';
  }
}

const LANG_NAMES = {
  en: 'English',
  ar: 'Arabic',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  hi: 'Hindi',
  tr: 'Turkish',
  nl: 'Dutch',
  pl: 'Polish',
  id: 'Indonesian',
  ur: 'Urdu'
};

function friendlyLangLabel(code) {
  if (!code) return 'Original';
  const base = String(code).split('-')[0].toLowerCase();
  const baseName = LANG_NAMES[base];
  return baseName ? `${baseName} (${code})` : code;
}

function buildQualityCatalog(info, urlKind = {}) {
  const duration = Number(info.duration) || 0;
  const formats = Array.isArray(info.formats) ? info.formats : [];

  const audioOnly = formats
    .filter((f) => f && f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'))
    .map((f) => ({
      formatId: String(f.format_id),
      ext: f.ext || 'm4a',
      acodec: formatCodec(f.acodec),
      rawAcodec: f.acodec,
      abr: Math.round(f.abr || f.tbr || 0),
      asr: f.asr || null,
      audioChannels: f.audio_channels || 2,
      filesize: estimateBytes(f, duration),
      language: f.language || null,
      formatNote: f.format_note || ''
    }))
    .sort((a, b) => (b.abr || 0) - (a.abr || 0));

  const bestAudioM4a = audioOnly.find((a) => a.ext === 'm4a') || audioOnly[0] || null;
  const bestAudioWebm = audioOnly.find((a) => a.ext === 'webm') || audioOnly[0] || null;
  const bestAudioSize = bestAudioM4a?.filesize || bestAudioWebm?.filesize || 0;

  // Multi-audio language tracks (e.g., dubbed YouTube videos)
  const audioTrackMap = new Map();
  for (const a of audioOnly) {
    const langKey = a.language || 'default';
    if (!audioTrackMap.has(langKey)) {
      const isOrig = /original/i.test(a.formatNote || '');
      const label = a.language
        ? `${friendlyLangLabel(a.language)}${isOrig ? ' ★ Original' : ''}`
        : 'Default Audio Track';
      audioTrackMap.set(langKey, {
        key: langKey,
        language: a.language,
        label,
        bestFormatId: a.formatId,
        abr: a.abr,
        acodec: a.acodec,
        isOriginal: isOrig
      });
    }
  }
  const audioTracks = [...audioTrackMap.values()].sort((a, b) => Number(b.isOriginal) - Number(a.isOriginal));

  const videoStreams = formats
    .filter((f) => {
      if (!f || !f.vcodec || f.vcodec === 'none') return false;
      if (f.ext === 'mhtml') return false;
      if (!f.height && !f.width) return false;
      return true;
    })
    .map((f) => {
      const height = Number(f.height) || 0;
      const width = Number(f.width) || 0;
      const fps = Math.round(Number(f.fps) || 0);
      const hasAudio = Boolean(f.acodec && f.acodec !== 'none');
      const vcodec = formatCodec(f.vcodec);
      const dynamicRange = f.dynamic_range && f.dynamic_range !== 'SDR' ? f.dynamic_range : null;
      const isPremium = /premium/i.test(f.format_note || '');
      const rawSize = estimateBytes(f, duration);
      const estimatedTotalSize = rawSize
        ? rawSize + (hasAudio ? 0 : bestAudioSize)
        : null;

      return {
        formatId: String(f.format_id),
        height,
        width,
        resolution: height ? `${height}p` : `${width}w`,
        badge: isPremium ? '1080p PRO' : resolutionBadge(height),
        fps,
        vcodec,
        rawVcodec: f.vcodec,
        acodec: hasAudio ? formatCodec(f.acodec) : 'MUXED AUDIO',
        hasAudio,
        ext: f.ext || 'mp4',
        vbr: Math.round(f.vbr || f.tbr || 0),
        tbr: Math.round(f.tbr || 0),
        dynamicRange,
        hdr: Boolean(dynamicRange),
        isPremium,
        filesize: rawSize,
        estimatedTotalSize,
        formatNote: f.format_note || ''
      };
    });

  const allVideoStreams = [...videoStreams].sort((a, b) => {
    if (b.height !== a.height) return b.height - a.height;
    if (b.hdr !== a.hdr) return Number(b.hdr) - Number(a.hdr);
    if (b.isPremium !== a.isPremium) return Number(b.isPremium) - Number(a.isPremium);
    if (b.fps !== a.fps) return b.fps - a.fps;
    return (b.tbr || 0) - (a.tbr || 0);
  });

  const groupMap = new Map();
  for (const s of allVideoStreams) {
    const fpsBucket = s.fps >= 45 ? 'HFR' : 'STD';
    const key = `${s.height}|${fpsBucket}|${s.hdr ? 'HDR' : 'SDR'}`;
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key).push(s);
  }

  function codecPreferenceScore(stream) {
    let score = 0;
    if (stream.isPremium) score += 25;
    if (stream.height <= 1080 && !stream.hdr) {
      if (stream.vcodec === 'H.264') score += 40;
      else if (stream.vcodec === 'VP9') score += 30;
      else if (stream.vcodec === 'AV1') score += 20;
    } else {
      if (stream.vcodec === 'VP9') score += 40;
      else if (stream.vcodec === 'AV1') score += 35;
      else if (stream.vcodec === 'H.264') score += 25;
    }
    if (stream.ext === 'mp4') score += 5;
    if (!stream.hasAudio && stream.height >= 720) score += 8;
    score += Math.min(stream.tbr / 1000, 15);
    return score;
  }

  const videoQualities = [];
  for (const [, variants] of groupMap.entries()) {
    const ranked = [...variants].sort((a, b) => codecPreferenceScore(b) - codecPreferenceScore(a));
    const best = ranked[0];

    // Pick best representative stream per discrete codec (H.264 / VP9 / AV1)
    const codecMap = new Map();
    for (const v of ranked) {
      if (!codecMap.has(v.vcodec)) {
        codecMap.set(v.vcodec, {
          formatId: v.formatId,
          vcodec: v.vcodec,
          ext: v.ext,
          hasAudio: v.hasAudio,
          vbr: v.vbr,
          estimatedTotalSize: v.estimatedTotalSize,
          isPremium: v.isPremium
        });
      }
    }
    const codecVariants = [...codecMap.values()];

    videoQualities.push({
      ...best,
      codecVariants,
      availableCodecs: codecVariants.map((c) => c.vcodec),
      variantCount: codecVariants.length
    });
  }

  videoQualities.sort((a, b) => {
    if (b.height !== a.height) return b.height - a.height;
    if (b.hdr !== a.hdr) return Number(b.hdr) - Number(a.hdr);
    return b.fps - a.fps;
  });

  if (videoQualities.length > 0) {
    const top = videoQualities[0];
    videoQualities.unshift({
      formatId: 'BEST_AUTO',
      height: top.height,
      width: top.width,
      resolution: `MAX (${top.resolution})`,
      badge: 'AUTO BEST',
      fps: top.fps,
      vcodec: top.vcodec,
      acodec: 'BEST AUDIO',
      hasAudio: false,
      ext: top.ext,
      vbr: top.vbr,
      tbr: top.tbr,
      dynamicRange: top.dynamicRange,
      hdr: top.hdr,
      filesize: top.filesize,
      estimatedTotalSize: top.estimatedTotalSize,
      codecVariants: [],
      availableCodecs: top.availableCodecs,
      variantCount: 1,
      isAutoBest: true
    });
  }

  const audioPresets = [
    {
      id: 'mp3-320',
      label: 'MP3 Studio',
      format: 'mp3',
      bitrate: '320K',
      badge: '320 KBPS',
      desc: 'Maximum MP3 fidelity for universal playback',
      estimatedSize: duration ? Math.round((320 * 1000 / 8) * duration) : null
    },
    {
      id: 'mp3-192',
      label: 'MP3 Balanced',
      format: 'mp3',
      bitrate: '192K',
      badge: '192 KBPS',
      desc: 'Crisp sound with compact file size',
      estimatedSize: duration ? Math.round((192 * 1000 / 8) * duration) : null
    },
    {
      id: 'mp3-128',
      label: 'MP3 Compact',
      format: 'mp3',
      bitrate: '128K',
      badge: '128 KBPS',
      desc: 'Lightweight voice & podcast friendly',
      estimatedSize: duration ? Math.round((128 * 1000 / 8) * duration) : null
    },
    {
      id: 'm4a-best',
      label: 'M4A / AAC Native',
      format: 'm4a',
      bitrate: '0',
      badge: bestAudioM4a?.abr ? `~${bestAudioM4a.abr} KBPS` : 'BEST AAC',
      desc: 'Original YouTube AAC stream with zero re-encoding loss',
      estimatedSize: bestAudioM4a?.filesize || null
    },
    {
      id: 'opus-best',
      label: 'OPUS Native',
      format: 'opus',
      bitrate: '0',
      badge: bestAudioWebm?.abr ? `~${bestAudioWebm.abr} KBPS` : 'BEST OPUS',
      desc: 'Highest-efficiency modern audio codec from YouTube',
      estimatedSize: bestAudioWebm?.filesize || null
    },
    {
      id: 'flac-lossless',
      label: 'FLAC Lossless',
      format: 'flac',
      bitrate: '0',
      badge: 'LOSSLESS',
      desc: 'Uncompressed archival audio container',
      estimatedSize: duration ? Math.round((900 * 1000 / 8) * duration) : null
    },
    {
      id: 'wav-pcm',
      label: 'WAV Master',
      format: 'wav',
      bitrate: '0',
      badge: 'PCM 16-BIT',
      desc: 'Direct studio DAW-ready uncompressed WAV',
      estimatedSize: duration ? Math.round((1411 * 1000 / 8) * duration) : null
    }
  ];

  // Build subtitle catalog (manual first, then popular auto-captions)
  const subtitleOptions = [];
  const seenSub = new Set();
  for (const code of Object.keys(info.subtitles || {})) {
    if (code === 'live_chat') continue;
    seenSub.add(code);
    subtitleOptions.push({
      code,
      label: `${friendlyLangLabel(code)}`,
      auto: false
    });
  }
  const priorityAuto = ['en', 'en-orig', 'ar', 'es', 'fr', 'de', 'pt', 'it', 'ru', 'ja', 'ko', 'hi', 'tr'];
  const autoKeys = Object.keys(info.automatic_captions || {});
  const sortedAuto = [
    ...priorityAuto.filter((k) => autoKeys.includes(k)),
    ...autoKeys.filter((k) => !priorityAuto.includes(k))
  ];
  for (const code of sortedAuto.slice(0, 28)) {
    if (seenSub.has(code)) continue;
    seenSub.add(code);
    subtitleOptions.push({
      code,
      label: `${friendlyLangLabel(code)} [Auto]`,
      auto: true
    });
  }

  // Chapters
  const chapters = Array.isArray(info.chapters)
    ? info.chapters.map((c, idx) => ({
        index: idx + 1,
        title: c.title || `Chapter ${idx + 1}`,
        start: Number(c.start_time) || 0,
        end: Number(c.end_time) || 0,
        startStr: formatDuration(Number(c.start_time) || 0),
        endStr: formatDuration(Number(c.end_time) || 0)
      }))
    : [];

  return {
    type: 'video',
    id: info.id || '',
    title: info.title || 'Untitled Video',
    channel: info.uploader || info.channel || 'Unknown Channel',
    channelUrl: info.channel_url || info.uploader_url || '',
    duration,
    durationString: info.duration_string || formatDuration(duration),
    viewCount: typeof info.view_count === 'number' ? info.view_count : null,
    likeCount: typeof info.like_count === 'number' ? info.like_count : null,
    uploadDate: info.upload_date || '',
    thumbnail: pickThumbnail(info),
    webpageUrl: info.webpage_url || info.original_url || '',
    isLive: Boolean(info.is_live),
    hasPlaylist: Boolean(urlKind.hasPlaylist),
    playlistUrl: urlKind.playlistUrl || null,
    maxResolution: videoQualities.find((v) => !v.isAutoBest)?.resolution || 'N/A',
    hasHdr: videoQualities.some((v) => v.hdr),
    videoQualities,
    allVideoStreams,
    audioPresets,
    rawAudioStreams: audioOnly,
    audioTracks,
    subtitleOptions,
    chapters
  };
}

function buildPlaylistCatalog(info, originalUrl) {
  const rawEntries = Array.isArray(info.entries) ? info.entries : [];
  const entries = rawEntries
    .filter((e) => e && (e.id || e.url))
    .map((e, idx) => {
      const id = e.id || '';
      const url = e.webpage_url || (e.url && /^https?:\/\//i.test(e.url) ? e.url : `https://www.youtube.com/watch?v=${id}`);
      const thumb = pickThumbnail(e) || (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '');
      const duration = Number(e.duration) || 0;
      return {
        index: idx + 1,
        id,
        title: e.title || `Video #${idx + 1}`,
        channel: e.uploader || e.channel || info.uploader || info.channel || '',
        duration,
        durationString: e.duration_string || (duration ? formatDuration(duration) : '--'),
        thumbnail: thumb,
        url
      };
    });

  return {
    type: 'playlist',
    id: info.id || '',
    title: info.title || 'YouTube Playlist',
    channel: info.uploader || info.channel || 'YouTube',
    webpageUrl: info.webpage_url || originalUrl,
    itemCount: entries.length,
    thumbnail: pickThumbnail(info) || entries[0]?.thumbnail || '',
    entries
  };
}

function killProcessTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore'
    });
    killer.on('error', () => {});
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // ignore
    }
  }
}

class RetroEngine extends EventEmitter {
  constructor({ isPackaged, appPath, userDataPath, historyPath }) {
    super();
    this.isPackaged = isPackaged;
    this.appPath = appPath;
    this.userDataPath = userDataPath || null;
    this.historyPath = historyPath;
    this.stageBinaries();
    this.ytDlpPath = resolveYtDlpPath(isPackaged, appPath, this.userDataPath);
    this.ffmpegPath = resolveFfmpegPath(appPath, this.userDataPath);
    this.maxConcurrent = 2;
    this.cookiesBrowser = 'none';
    this.rateLimit = '';
    this.filenameTemplate = 'title_id';
    this.queue = [];
    this.activeProcs = new Map();
    this.hasNodeOnPath = false;
    this._detectNodeOnPath();
    this._loadHistory();
  }

  stageBinaries() {
    if (!this.userDataPath) return;
    const binDir = path.join(this.userDataPath, 'bin');

    const persistentYtDlp = path.join(binDir, 'yt-dlp.exe');
    if (!isUsableBinary(persistentYtDlp)) {
      for (const src of getBundledYtDlpCandidates(this.isPackaged, this.appPath)) {
        if (copyAtomicIfNeeded(src, persistentYtDlp)) break;
      }
    }

    const persistentFfmpeg = path.join(binDir, 'ffmpeg.exe');
    if (!isUsableBinary(persistentFfmpeg)) {
      for (const src of getBundledFfmpegCandidates(this.appPath)) {
        if (copyAtomicIfNeeded(src, persistentFfmpeg)) break;
      }
    }
  }

  async ensureYtDlpReady() {
    this.stageBinaries();
    this.ytDlpPath = resolveYtDlpPath(this.isPackaged, this.appPath, this.userDataPath);
    this.ffmpegPath = resolveFfmpegPath(this.appPath, this.userDataPath);
    if (isUsableBinary(this.ytDlpPath)) return this.ytDlpPath;

    const target = this.userDataPath
      ? path.join(this.userDataPath, 'bin', 'yt-dlp.exe')
      : this.ytDlpPath;
    await downloadYtDlpBinary(target);
    this.ytDlpPath = target;
    return target;
  }

  _detectNodeOnPath() {
    execFile('node', ['-v'], { windowsHide: true, timeout: 3000 }, (err) => {
      this.hasNodeOnPath = !err;
    });
  }

  applyConfig(cfg = {}) {
    if (typeof cfg.maxConcurrent !== 'undefined') {
      this.maxConcurrent = Math.max(1, Math.min(4, Number(cfg.maxConcurrent) || 2));
    }
    if (typeof cfg.cookiesBrowser === 'string') {
      this.cookiesBrowser = cfg.cookiesBrowser || 'none';
    }
    if (typeof cfg.rateLimit === 'string') {
      this.rateLimit = cfg.rateLimit.trim();
    }
    if (typeof cfg.filenameTemplate === 'string') {
      this.filenameTemplate = cfg.filenameTemplate || 'title_id';
    }
    this._pumpQueue();
  }

  setMaxConcurrent(n) {
    this.applyConfig({ maxConcurrent: n });
  }

  _baseYtDlpArgs(cookiesOverride) {
    const args = ['--no-warnings', '--encoding', 'utf-8'];
    if (this.hasNodeOnPath) {
      args.push('--js-runtimes', 'node');
    }
    const browser = typeof cookiesOverride === 'string' ? cookiesOverride : this.cookiesBrowser;
    if (browser && browser !== 'none') {
      args.push('--cookies-from-browser', browser);
    }
    return args;
  }

  _loadHistory() {
    if (!this.historyPath || !fs.existsSync(this.historyPath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8'));
      if (Array.isArray(parsed)) {
        this.queue = parsed.map((item) => ({
          ...item,
          speedBytes: 0,
          status: ['downloading', 'muxing', 'queued'].includes(item.status)
            ? 'cancelled'
            : item.status
        }));
      }
    } catch {
      this.queue = [];
    }
  }

  _saveHistory() {
    if (!this.historyPath) return;
    try {
      const dir = path.dirname(this.historyPath);
      fs.mkdirSync(dir, { recursive: true });
      const serializable = this.queue.slice(0, 150);
      fs.writeFileSync(this.historyPath, JSON.stringify(serializable, null, 2), 'utf8');
    } catch {
      // non-fatal
    }
  }

  getEngineStatus() {
    this.stageBinaries();
    this.ytDlpPath = resolveYtDlpPath(this.isPackaged, this.appPath, this.userDataPath);
    this.ffmpegPath = resolveFfmpegPath(this.appPath, this.userDataPath);
    const ytDlpExists = isUsableBinary(this.ytDlpPath);
    const ffmpegExists = isUsableBinary(this.ffmpegPath);

    return new Promise((resolve) => {
      if (!ytDlpExists) {
        return resolve({
          ready: false,
          ytDlpExists: false,
          ffmpegExists,
          ytDlpVersion: null,
          ytDlpPath: this.ytDlpPath,
          ffmpegPath: this.ffmpegPath
        });
      }

      execFile(this.ytDlpPath, ['--version'], { windowsHide: true, timeout: 8000 }, (err, stdout) => {
        resolve({
          ready: !err && ffmpegExists,
          ytDlpExists: !err,
          ffmpegExists,
          ytDlpVersion: err ? null : String(stdout || '').trim(),
          ytDlpPath: this.ytDlpPath,
          ffmpegPath: this.ffmpegPath
        });
      });
    });
  }

  async updateEngine() {
    await this.ensureYtDlpReady();
    return new Promise((resolve, reject) => {
      execFile(this.ytDlpPath, ['-U'], { windowsHide: true, timeout: 60000 }, (err, stdout, stderr) => {
        if (err) {
          return reject(new Error(stderr || err.message || 'Engine update failed'));
        }
        resolve((stdout || stderr || 'Engine is up to date').trim());
      });
    });
  }

  async inspectUrl(rawUrl, options = {}) {
    const url = normalizeYoutubeUrl(rawUrl);
    if (!isValidUrl(url)) {
      throw new Error('Please paste a valid YouTube link.');
    }
    await this.ensureYtDlpReady();

    const kind = detectUrlKind(url);
    const wantPlaylist = options.mode === 'playlist' || (options.mode !== 'single' && kind.isPlaylist);

    return new Promise((resolve, reject) => {
      const args = [
        ...this._baseYtDlpArgs(options.cookiesBrowser),
        '--dump-single-json',
        '--skip-download'
      ];

      if (wantPlaylist) {
        args.push('--flat-playlist', '--yes-playlist', '--playlist-end', '200');
      } else {
        args.push('--no-playlist');
      }

      args.push(url);

      const proc = spawn(this.ytDlpPath, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });
      proc.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8');
      });

      const timer = setTimeout(() => {
        killProcessTree(proc.pid);
        reject(new Error('Timed out while inspecting link.'));
      }, wantPlaylist ? 75000 : 45000);

      proc.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`Failed to launch yt-dlp: ${err.message}`));
      });

      proc.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          let cleanErr = stderr
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(-2)
            .join(' ');
          if (/could not copy .* cookie database|dpapi|permission denied/i.test(cleanErr)) {
            cleanErr += ' (Tip: Close that browser or switch Cookies to Firefox/None in Pro Settings.)';
          }
          return reject(new Error(cleanErr || `Could not inspect URL (exit ${code}).`));
        }

        try {
          const info = JSON.parse(stdout);
          if (wantPlaylist || (info._type === 'playlist' && Array.isArray(info.entries))) {
            resolve(buildPlaylistCatalog(info, url));
          } else {
            resolve(buildQualityCatalog(info, kind));
          }
        } catch (parseErr) {
          reject(new Error(`Failed to parse metadata: ${parseErr.message}`));
        }
      });
    });
  }

  getQueue() {
    return this.queue;
  }

  _emitQueue() {
    this._saveHistory();
    this.emit('queue-update', this.queue);
  }

  enqueueDownload(request) {
    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const job = {
      id,
      url: normalizeYoutubeUrl(request.url),
      title: request.title || 'YouTube Download',
      channel: request.channel || '',
      thumbnail: request.thumbnail || '',
      mode: request.mode || 'video', // 'video' | 'audio' | 'raw'
      qualityLabel: request.qualityLabel || 'Best Available',
      codecBadge: request.codecBadge || '',
      formatId: request.formatId || 'BEST_AUTO',
      maxHeight: request.maxHeight || null, // used by playlist batch presets (e.g. 2160, 1080, 720, 480)
      hasAudio: Boolean(request.hasAudio),
      audioTrackFormatId: request.audioTrackFormatId || null,
      audioTrackLang: request.audioTrackLang || null,
      container: request.container || 'mp4',
      audioFormat: request.audioFormat || 'mp3',
      audioBitrate: request.audioBitrate || '320K',
      outputDir: request.outputDir,
      filenameTemplate: request.filenameTemplate || this.filenameTemplate,
      isPlaylistItem: Boolean(request.isPlaylistItem),
      playlistIndex: request.playlistIndex || null,
      embedMetadata: request.embedMetadata !== false,
      embedThumbnail: Boolean(request.embedThumbnail),
      subtitleLang: request.subtitleLang || 'none',
      subtitleMode: request.subtitleMode || 'embed', // 'embed' | 'srt'
      clipStart: normalizeTimestamp(request.clipStart),
      clipEnd: normalizeTimestamp(request.clipEnd),
      splitChapters: Boolean(request.splitChapters),
      sponsorBlock: Boolean(request.sponsorBlock),
      rateLimit: typeof request.rateLimit === 'string' ? request.rateLimit : this.rateLimit,
      cookiesBrowser: typeof request.cookiesBrowser === 'string' ? request.cookiesBrowser : this.cookiesBrowser,
      status: 'queued',
      phase: 'QUEUED',
      progress: 0,
      speed: '--',
      speedBytes: 0,
      eta: '--',
      downloadedBytes: 0,
      totalBytes: request.estimatedSize || 0,
      outputPath: null,
      error: null,
      createdAt: Date.now(),
      completedAt: null
    };

    this.queue.unshift(job);
    this._emitQueue();
    this._pumpQueue();
    return job;
  }

  enqueueBatch({ items, playlistTitle, createSubfolder, outputDir, sharedOptions }) {
    const baseDir = createSubfolder && playlistTitle
      ? path.join(outputDir, sanitizeFolderName(playlistTitle))
      : outputDir;

    const added = [];
    // Enqueue in order so FIFO runs #1, #2, #3...
    for (const item of items) {
      const job = this.enqueueDownload({
        ...sharedOptions,
        url: item.url,
        title: item.title,
        channel: item.channel,
        thumbnail: item.thumbnail,
        outputDir: baseDir,
        isPlaylistItem: true,
        playlistIndex: item.index
      });
      added.push(job);
    }
    return added;
  }

  _pumpQueue() {
    if (this.activeProcs.size >= this.maxConcurrent) return;
    const queued = [...this.queue].reverse().find((j) => j.status === 'queued');
    if (!queued) return;
    this._startJob(queued);
    if (this.activeProcs.size < this.maxConcurrent) {
      this._pumpQueue();
    }
  }

  _buildDownloadArgs(job) {
    const outputDir = job.outputDir;
    fs.mkdirSync(outputDir, { recursive: true });

    let template = resolveFilenameTemplate(job.filenameTemplate, job.isPlaylistItem);
    if (job.isPlaylistItem && job.playlistIndex && template.includes('%(playlist_index)')) {
      template = template.replace('%(playlist_index)02d', String(job.playlistIndex).padStart(2, '0'));
    }
    if (job.clipStart || job.clipEnd) {
      const tag = `${(job.clipStart || '0').replace(/:/g, '-')}_${(job.clipEnd || 'end').replace(/:/g, '-')}`;
      template = template.replace('.%(ext)s', ` [clip ${tag}].%(ext)s`);
    }

    const outTemplate = path.join(outputDir, template);
    const args = [
      ...this._baseYtDlpArgs(job.cookiesBrowser),
      '--no-playlist',
      '--newline',
      '--progress',
      '--windows-filenames',
      '--no-overwrites',
      '--progress-template',
      'download:RTPROG|%(progress.status)s|%(progress._percent_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.speed)s',
      '--progress-template',
      'postprocess:RTPOST|%(progress.status)s|%(progress.postprocessor)s',
      '--print',
      'after_move:RTFILE|%(filepath)s',
      '-o',
      outTemplate
    ];

    if (this.ffmpegPath && fs.existsSync(this.ffmpegPath)) {
      args.push('--ffmpeg-location', this.ffmpegPath);
    }

    if (job.rateLimit) {
      args.push('--limit-rate', job.rateLimit);
    }

    if (job.mode === 'audio') {
      if (job.formatId && job.formatId.startsWith('RAW_AUDIO:')) {
        const rawId = job.formatId.replace('RAW_AUDIO:', '');
        args.push('-f', rawId);
      } else {
        const audioSel = job.audioTrackFormatId
          ? `${job.audioTrackFormatId}/bestaudio/best`
          : (job.audioTrackLang && job.audioTrackLang !== 'default'
              ? `bestaudio[language=${job.audioTrackLang}]/bestaudio/best`
              : 'bestaudio/best');
        args.push(
          '-f',
          audioSel,
          '-x',
          '--audio-format',
          job.audioFormat || 'mp3',
          '--audio-quality',
          job.audioBitrate || '0'
        );
      }
    } else {
      const container = (job.container || 'mp4').toLowerCase();
      const customAudio = job.audioTrackFormatId
        ? job.audioTrackFormatId
        : (job.audioTrackLang && job.audioTrackLang !== 'default'
            ? `bestaudio[language=${job.audioTrackLang}]`
            : null);

      const audioFallbackMp4 = customAudio
        ? `${customAudio}/bestaudio[ext=m4a]/bestaudio`
        : 'bestaudio[ext=m4a]/bestaudio';
      const audioFallbackWebm = customAudio
        ? `${customAudio}/bestaudio[ext=webm]/bestaudio`
        : 'bestaudio[ext=webm]/bestaudio';
      const audioFallbackAny = customAudio
        ? `${customAudio}/bestaudio`
        : 'bestaudio';

      let selector;
      if (job.maxHeight && (!job.formatId || job.formatId === 'BEST_AUTO')) {
        const h = Number(job.maxHeight);
        if (container === 'mp4') {
          selector = `bestvideo[height<=${h}][ext=mp4]+${audioFallbackMp4}/bestvideo[height<=${h}]+${audioFallbackAny}/best[height<=${h}]`;
        } else if (container === 'webm') {
          selector = `bestvideo[height<=${h}][ext=webm]+${audioFallbackWebm}/bestvideo[height<=${h}]+${audioFallbackAny}/best[height<=${h}]`;
        } else {
          selector = `bestvideo[height<=${h}]+${audioFallbackAny}/best[height<=${h}]`;
        }
      } else if (!job.formatId || job.formatId === 'BEST_AUTO') {
        if (container === 'mp4') {
          selector = `bestvideo[ext=mp4]+${audioFallbackMp4}/bestvideo+${audioFallbackAny}/best`;
        } else if (container === 'webm') {
          selector = `bestvideo[ext=webm]+${audioFallbackWebm}/bestvideo+${audioFallbackAny}/best`;
        } else {
          selector = `bestvideo+${audioFallbackAny}/best`;
        }
      } else if (job.hasAudio && !customAudio) {
        selector = job.formatId;
      } else if (container === 'mp4') {
        selector = `${job.formatId}+${audioFallbackMp4}/${job.formatId}+bestaudio/best`;
      } else if (container === 'webm') {
        selector = `${job.formatId}+${audioFallbackWebm}/${job.formatId}+bestaudio/best`;
      } else {
        selector = `${job.formatId}+${audioFallbackAny}/best`;
      }

      args.push('-f', selector);
      args.push('--merge-output-format', container);
    }

    // Clip time-range section
    if (job.clipStart || job.clipEnd) {
      const start = job.clipStart || '0:00';
      const end = job.clipEnd || 'inf';
      args.push('--download-sections', `*${start}-${end}`, '--force-keyframes-at-cuts');
    }

    // Chapter splitting
    if (job.splitChapters) {
      args.push('--split-chapters');
    }

    // SponsorBlock auto-cut
    if (job.sponsorBlock) {
      args.push('--sponsorblock-remove', 'sponsor,intro,outro,selfpromo,interaction');
    }

    if (job.embedMetadata) {
      args.push('--embed-metadata');
    }
    if (job.embedThumbnail && job.audioFormat !== 'wav' && job.container !== 'webm') {
      args.push('--embed-thumbnail');
    }

    // Subtitles
    if (job.subtitleLang && job.subtitleLang !== 'none') {
      args.push('--write-subs', '--write-auto-subs', '--sub-langs', job.subtitleLang);
      if (job.subtitleMode === 'embed' && job.mode !== 'audio' && job.container !== 'webm') {
        args.push('--embed-subs');
      } else {
        args.push('--convert-subs', 'srt');
      }
    }

    args.push(job.url);
    return args;
  }

  _startJob(job) {
    this.stageBinaries();
    this.ytDlpPath = resolveYtDlpPath(this.isPackaged, this.appPath, this.userDataPath);
    this.ffmpegPath = resolveFfmpegPath(this.appPath, this.userDataPath);

    if (!isUsableBinary(this.ytDlpPath)) {
      job.status = 'error';
      job.phase = 'ENGINE MISSING';
      job.error = 'yt-dlp.exe not found. Click the engine pill in the top bar to repair.';
      this._emitQueue();
      this._pumpQueue();
      return;
    }

    job.status = 'downloading';
    job.phase = 'CONNECTING';
    job.progress = 0;
    job.speedBytes = 0;
    job.error = null;
    this._emitQueue();

    const args = this._buildDownloadArgs(job);
    const proc = spawn(this.ytDlpPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    this.activeProcs.set(job.id, proc);

    let stderrTail = [];
    let stdoutBuf = '';
    let lastEmit = 0;

    const throttledEmit = (force = false) => {
      const now = Date.now();
      if (force || now - lastEmit >= 140) {
        lastEmit = now;
        this.emit('queue-update', this.queue);
      }
    };

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      if (trimmed.startsWith('RTPROG|')) {
        const parts = trimmed.split('|');
        const st = parts[1];
        const pctStr = (parts[2] || '').replace('%', '').trim();
        const dlBytes = Number(parts[3]) || 0;
        const totBytes = Number(parts[4]) || Number(parts[5]) || job.totalBytes || 0;
        const speed = (parts[6] || '--').replace('NA', '--').trim();
        const eta = (parts[7] || '--').replace('NA', '--').trim();
        const speedNum = Number.parseFloat(parts[8]);

        const pct = Number.parseFloat(pctStr);
        if (Number.isFinite(pct)) {
          job.progress = Math.max(0, Math.min(100, pct));
        }
        if (dlBytes > 0) job.downloadedBytes = dlBytes;
        if (totBytes > 0) job.totalBytes = totBytes;
        job.speed = speed || '--';
        job.speedBytes = Number.isFinite(speedNum) && speedNum > 0 ? speedNum : 0;
        job.eta = eta || '--';
        job.status = 'downloading';
        job.phase = st === 'finished' ? 'STREAM DONE' : (job.clipStart || job.clipEnd ? 'CLIPPING' : 'DOWNLOADING');
        throttledEmit(st === 'finished');
        return;
      }

      if (trimmed.startsWith('RTPOST|')) {
        const parts = trimmed.split('|');
        const ppName = (parts[2] || 'FFMPEG').toLowerCase();
        job.status = 'muxing';
        job.progress = 99;
        job.speed = '--';
        job.speedBytes = 0;
        job.eta = '00:00';
        if (ppName.includes('sponsor')) job.phase = 'SPONSORBLOCK';
        else if (ppName.includes('split')) job.phase = 'SPLITTING CHAPTERS';
        else if (ppName.includes('extract')) job.phase = 'ENCODING AUDIO';
        else job.phase = 'MUXING FFMPEG';
        throttledEmit(true);
        return;
      }

      if (trimmed.startsWith('RTFILE|')) {
        const filePath = trimmed.slice('RTFILE|'.length).trim();
        if (filePath) {
          job.outputPath = filePath;
        }
        return;
      }

      if (trimmed.includes('[Merger]') || trimmed.includes('[ExtractAudio]') || trimmed.includes('[SponsorBlock]')) {
        job.status = 'muxing';
        job.speedBytes = 0;
        if (trimmed.includes('[SponsorBlock]')) job.phase = 'SPONSORBLOCK';
        else if (trimmed.includes('[ExtractAudio]')) job.phase = 'ENCODING AUDIO';
        else job.phase = 'MUXING FFMPEG';
        throttledEmit(true);
      }
    };

    proc.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) handleLine(line);
    });

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (!t) continue;
        if (t.startsWith('RTPROG|') || t.startsWith('RTPOST|') || t.startsWith('RTFILE|')) {
          handleLine(t);
        } else {
          stderrTail.push(t);
          if (stderrTail.length > 8) stderrTail.shift();
        }
      }
    });

    proc.on('error', (err) => {
      this.activeProcs.delete(job.id);
      job.speedBytes = 0;
      if (job.status !== 'cancelled') {
        job.status = 'error';
        job.phase = 'ERROR';
        job.error = err.message;
      }
      this._emitQueue();
      this._pumpQueue();
    });

    proc.on('close', (code) => {
      if (stdoutBuf) handleLine(stdoutBuf);
      this.activeProcs.delete(job.id);
      job.speedBytes = 0;

      if (job.status === 'cancelled') {
        this._emitQueue();
        this._pumpQueue();
        return;
      }

      if (code === 0) {
        job.status = 'completed';
        job.phase = 'COMPLETED';
        job.progress = 100;
        job.speed = '--';
        job.eta = '00:00';
        job.completedAt = Date.now();
        if (job.outputPath && fs.existsSync(job.outputPath)) {
          try {
            job.totalBytes = fs.statSync(job.outputPath).size;
            job.downloadedBytes = job.totalBytes;
          } catch {
            // ignore
          }
        }
        this.emit('job-completed', job);
      } else {
        job.status = 'error';
        job.phase = 'FAILED';
        job.error = stderrTail.slice(-2).join(' ') || `Download exited with code ${code}`;
      }

      this._emitQueue();
      this._pumpQueue();
    });
  }

  cancelDownload(id) {
    const job = this.queue.find((j) => j.id === id);
    if (!job) return false;

    job.status = 'cancelled';
    job.phase = 'CANCELLED';
    job.speed = '--';
    job.speedBytes = 0;
    job.eta = '--';

    const proc = this.activeProcs.get(id);
    if (proc) {
      killProcessTree(proc.pid);
      this.activeProcs.delete(id);
    }

    this._emitQueue();
    this._pumpQueue();
    return true;
  }

  retryDownload(id) {
    const job = this.queue.find((j) => j.id === id);
    if (!job) return false;
    if (['downloading', 'muxing', 'queued'].includes(job.status)) return false;

    job.status = 'queued';
    job.phase = 'QUEUED';
    job.progress = 0;
    job.speed = '--';
    job.speedBytes = 0;
    job.eta = '--';
    job.error = null;
    this._emitQueue();
    this._pumpQueue();
    return true;
  }

  removeDownload(id) {
    const proc = this.activeProcs.get(id);
    if (proc) {
      killProcessTree(proc.pid);
      this.activeProcs.delete(id);
    }
    this.queue = this.queue.filter((j) => j.id !== id);
    this._emitQueue();
    this._pumpQueue();
    return true;
  }

  clearCompleted() {
    this.queue = this.queue.filter((j) => ['queued', 'downloading', 'muxing'].includes(j.status));
    this._emitQueue();
    return true;
  }

  shutdown() {
    for (const [, proc] of this.activeProcs.entries()) {
      killProcessTree(proc.pid);
    }
    this.activeProcs.clear();
  }
}

module.exports = {
  RetroEngine,
  resolveYtDlpPath,
  resolveFfmpegPath,
  normalizeYoutubeUrl,
  detectUrlKind
};
