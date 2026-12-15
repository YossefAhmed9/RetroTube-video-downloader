/* ==========================================================================
   RETROTUBE DECK — RT-8000 PRO Renderer Controller
   ========================================================================== */

const api = window.retrotube;

const state = {
  settings: null,
  engineStatus: null,
  currentVideo: null,
  currentPlaylist: null,
  playlistSelectedIds: new Set(),
  playlistSearch: '',
  batchPreset: 'max', // max | 1080 | 720 | 480 | mp3-320 | m4a | flac
  batchContainer: 'mp4',
  inspecting: false,
  mode: 'video', // 'video' | 'audio' | 'raw'
  container: 'mp4',
  selectedVideoId: 'BEST_AUTO',
  selectedAudioId: 'mp3-320',
  selectedRawId: null,
  selectedAudioTrackKey: 'default',
  selectedSubtitleLang: 'none',
  subtitleMode: 'embed',
  proRackExpanded: false,
  queue: [],
  queueFilter: 'all', // all | active | completed
  queueSearch: '',
  scopeSamples: new Array(64).fill(0),
  scopePeakMbps: 0
};

// ==========================================================================
// RETRO HARDWARE SOUND FX (Web Audio API — zero external assets)
// ==========================================================================

let audioCtx = null;
function getAudioCtx() {
  if (!state.settings?.soundEnabled) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function playClick() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(190, ctx.currentTime + 0.025);
    gain.gain.setValueAtTime(0.045, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.028);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.03);
  } catch {
    // ignore
  }
}

function playChime() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      gain.gain.setValueAtTime(0.001, now + i * 0.085);
      gain.gain.linearRampToValueAtTime(0.06, now + i * 0.085 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.26);
    });
  } catch {
    // ignore
  }
}

// ==========================================================================
// DOM REFERENCES
// ==========================================================================

const els = {
  engineLed: document.getElementById('engineLed'),
  engineStatusBtn: document.getElementById('engineStatusBtn'),
  engineStatusText: document.getElementById('engineStatusText'),
  clipWatchBtn: document.getElementById('clipWatchBtn'),
  sfxBtn: document.getElementById('sfxBtn'),
  sfxIconOn: document.getElementById('sfxIconOn'),
  sfxIconOff: document.getElementById('sfxIconOff'),
  proSettingsBtn: document.getElementById('proSettingsBtn'),
  themeDarkBtn: document.getElementById('themeDarkBtn'),
  themeCreamBtn: document.getElementById('themeCreamBtn'),
  openOutFolderTopBtn: document.getElementById('openOutFolderTopBtn'),
  winTrayBtn: document.getElementById('winTrayBtn'),
  winMinBtn: document.getElementById('winMinBtn'),
  winMaxBtn: document.getElementById('winMaxBtn'),
  winCloseBtn: document.getElementById('winCloseBtn'),

  activeConfigHints: document.getElementById('activeConfigHints'),
  urlInput: document.getElementById('urlInput'),
  clearUrlBtn: document.getElementById('clearUrlBtn'),
  pasteBtn: document.getElementById('pasteBtn'),
  inspectBtn: document.getElementById('inspectBtn'),

  standbyView: document.getElementById('standbyView'),
  scanningView: document.getElementById('scanningView'),
  scanHeaderText: document.getElementById('scanHeaderText'),
  scanningUrlLabel: document.getElementById('scanningUrlLabel'),
  errorView: document.getElementById('errorView'),
  errorMessage: document.getElementById('errorMessage'),
  errorRetryBtn: document.getElementById('errorRetryBtn'),
  inspectorLoaded: document.getElementById('inspectorLoaded'),
  playlistLoaded: document.getElementById('playlistLoaded'),

  videoThumb: document.getElementById('videoThumb'),
  videoPeakBadge: document.getElementById('videoPeakBadge'),
  videoDurationBadge: document.getElementById('videoDurationBadge'),
  videoTitle: document.getElementById('videoTitle'),
  loadFullPlaylistBtn: document.getElementById('loadFullPlaylistBtn'),
  videoChannel: document.getElementById('videoChannel'),
  videoViews: document.getElementById('videoViews'),
  videoDate: document.getElementById('videoDate'),
  videoStreamCount: document.getElementById('videoStreamCount'),

  videoTabCount: document.getElementById('videoTabCount'),
  audioTabCount: document.getElementById('audioTabCount'),
  rawTabCount: document.getElementById('rawTabCount'),
  containerPicker: document.getElementById('containerPicker'),
  qualityContainer: document.getElementById('qualityContainer'),

  proRackToggleBtn: document.getElementById('proRackToggleBtn'),
  proRackCaret: document.getElementById('proRackCaret'),
  proRackBadges: document.getElementById('proRackBadges'),
  proRackActionText: document.getElementById('proRackActionText'),
  proRackBody: document.getElementById('proRackBody'),
  clipStartInput: document.getElementById('clipStartInput'),
  clipEndInput: document.getElementById('clipEndInput'),
  clearClipBtn: document.getElementById('clearClipBtn'),
  optSponsorBlock: document.getElementById('optSponsorBlock'),
  splitChaptersWrap: document.getElementById('splitChaptersWrap'),
  optSplitChapters: document.getElementById('optSplitChapters'),
  splitChaptersLabel: document.getElementById('splitChaptersLabel'),
  audioTrackSelect: document.getElementById('audioTrackSelect'),
  subtitleLangSelect: document.getElementById('subtitleLangSelect'),
  chaptersStrip: document.getElementById('chaptersStrip'),
  chapterPills: document.getElementById('chapterPills'),

  outputDirDisplay: document.getElementById('outputDirDisplay'),
  chooseFolderBtn: document.getElementById('chooseFolderBtn'),
  optMetadata: document.getElementById('optMetadata'),
  optThumbnail: document.getElementById('optThumbnail'),
  selectedFormatSummary: document.getElementById('selectedFormatSummary'),
  downloadBtn: document.getElementById('downloadBtn'),

  playlistTitle: document.getElementById('playlistTitle'),
  playlistMeta: document.getElementById('playlistMeta'),
  playlistSearchInput: document.getElementById('playlistSearchInput'),
  plSelectAllBtn: document.getElementById('plSelectAllBtn'),
  plSelectNoneBtn: document.getElementById('plSelectNoneBtn'),
  batchContainerRocker: document.getElementById('batchContainerRocker'),
  plSubfolderToggle: document.getElementById('plSubfolderToggle'),
  playlistList: document.getElementById('playlistList'),
  playlistSummary: document.getElementById('playlistSummary'),
  queuePlaylistBtn: document.getElementById('queuePlaylistBtn'),
  queuePlaylistBtnLabel: document.getElementById('queuePlaylistBtnLabel'),

  queueCountBadge: document.getElementById('queueCountBadge'),
  concurrencyBtn: document.getElementById('concurrencyBtn'),
  clearDoneBtn: document.getElementById('clearDoneBtn'),
  speedScope: document.getElementById('speedScope'),
  scopeSpeedReadout: document.getElementById('scopeSpeedReadout'),
  scopePeakReadout: document.getElementById('scopePeakReadout'),
  queueSearchInput: document.getElementById('queueSearchInput'),
  queueList: document.getElementById('queueList'),
  queueEmpty: document.getElementById('queueEmpty'),

  railStatus: document.getElementById('railStatus'),
  railCookies: document.getElementById('railCookies'),
  railRate: document.getElementById('railRate'),
  railActive: document.getElementById('railActive'),
  railCompleted: document.getElementById('railCompleted'),

  settingsBackdrop: document.getElementById('settingsBackdrop'),
  settingsDrawer: document.getElementById('settingsDrawer'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  setCookiesBrowser: document.getElementById('setCookiesBrowser'),
  setRateLimit: document.getElementById('setRateLimit'),
  setFilenameTemplate: document.getElementById('setFilenameTemplate'),
  setMaxConcurrent: document.getElementById('setMaxConcurrent'),
  setWatchClipboard: document.getElementById('setWatchClipboard'),
  setMinimizeToTray: document.getElementById('setMinimizeToTray'),
  setSoundEnabled: document.getElementById('setSoundEnabled'),

  toast: document.getElementById('toast')
};

// ==========================================================================
// UTILITIES
// ==========================================================================

let toastTimer = null;
function showToast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3500);
}

function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'EST. --';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

function formatCount(n) {
  if (n === null || typeof n === 'undefined') return '--';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatUploadDate(yyyymmdd) {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '--';
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function looksLikeUrl(text) {
  const t = String(text || '').trim();
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(t) || /^https?:\/\//i.test(t);
}

// ==========================================================================
// THEME & SETTINGS SYNC
// ==========================================================================

function applyTheme(theme) {
  const mode = theme === 'cream' ? 'cream' : 'midnight';
  document.documentElement.setAttribute('data-theme', mode);
  els.themeDarkBtn.classList.toggle('active', mode === 'midnight');
  els.themeCreamBtn.classList.toggle('active', mode === 'cream');
}

function applySettingsToUi() {
  const s = state.settings;
  if (!s) return;

  applyTheme(s.theme);
  state.container = s.container || 'mp4';
  state.subtitleMode = s.subtitleMode || 'embed';
  updateContainerButtons();
  updateSubtitleModeButtons();

  els.outputDirDisplay.textContent = s.outputDir;
  els.outputDirDisplay.title = s.outputDir;
  els.optMetadata.checked = s.embedMetadata !== false;
  els.optThumbnail.checked = Boolean(s.embedThumbnail);
  els.optSponsorBlock.checked = Boolean(s.sponsorBlock);
  els.concurrencyBtn.textContent = `${s.maxConcurrent || 2}x PARALLEL`;

  // Titlebar switches
  els.clipWatchBtn.classList.toggle('active', Boolean(s.watchClipboard));
  const soundOn = s.soundEnabled !== false;
  els.sfxBtn.classList.toggle('muted', !soundOn);
  els.sfxIconOn.classList.toggle('hidden', !soundOn);
  els.sfxIconOff.classList.toggle('hidden', soundOn);

  // Drawer controls
  els.setCookiesBrowser.value = s.cookiesBrowser || 'none';
  els.setRateLimit.value = s.rateLimit || '';
  els.setFilenameTemplate.value = s.filenameTemplate || 'title_id';
  els.setMaxConcurrent.value = String(s.maxConcurrent || 2);
  els.setWatchClipboard.checked = Boolean(s.watchClipboard);
  els.setMinimizeToTray.checked = Boolean(s.minimizeToTray);
  els.setSoundEnabled.checked = soundOn;

  // Status rail indicators
  const cookieLabel = s.cookiesBrowser && s.cookiesBrowser !== 'none' ? s.cookiesBrowser.toUpperCase() : 'OFF';
  els.railCookies.textContent = `COOKIES: ${cookieLabel}`;
  els.railRate.textContent = `SPEED: ${s.rateLimit ? s.rateLimit.toUpperCase() + '/S' : 'UNLIMITED'}`;
  updateProRackBadges();
}

function updateContainerButtons() {
  document.querySelectorAll('.mini-rocker-btn[data-container]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.container === state.container);
  });
}

function updateSubtitleModeButtons() {
  document.querySelectorAll('[data-sub-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.subMode === state.subtitleMode);
  });
}

// ==========================================================================
// LIVE PHOSPHOR SPEED OSCILLOSCOPE
// ==========================================================================

function startOscilloscope() {
  const canvas = els.speedScope;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  setInterval(() => {
    const totalBytesPerSec = state.queue
      .filter((j) => j.status === 'downloading')
      .reduce((acc, j) => acc + (Number(j.speedBytes) || 0), 0);

    const mbps = totalBytesPerSec / (1024 * 1024);
    state.scopeSamples.push(mbps);
    if (state.scopeSamples.length > 64) state.scopeSamples.shift();
    if (mbps > state.scopePeakMbps) state.scopePeakMbps = mbps;

    els.scopeSpeedReadout.textContent = `${mbps.toFixed(1)} MB/s`;
    els.scopePeakReadout.textContent = `PEAK ${state.scopePeakMbps.toFixed(1)}`;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle CRT phosphor grid
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.12)';
    ctx.lineWidth = 1;
    for (let y = 13; y < h; y += 13) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 36; x < w; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    const maxVal = Math.max(2, ...state.scopeSamples) * 1.15;
    const stepX = w / (state.scopeSamples.length - 1);

    // Glow fill
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255, 90, 31, 0.32)');
    grad.addColorStop(0.5, 'rgba(52, 211, 153, 0.22)');
    grad.addColorStop(1, 'rgba(52, 211, 153, 0.02)');

    ctx.beginPath();
    state.scopeSamples.forEach((v, i) => {
      const x = i * stepX;
      const y = h - 4 - (v / maxVal) * (h - 10);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp phosphor trace line
    ctx.beginPath();
    state.scopeSamples.forEach((v, i) => {
      const x = i * stepX;
      const y = h - 4 - (v / maxVal) * (h - 10);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = mbps > 0.05 ? '#34d399' : 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Live head dot
    const lastVal = state.scopeSamples[state.scopeSamples.length - 1];
    const headY = h - 4 - (lastVal / maxVal) * (h - 10);
    ctx.beginPath();
    ctx.arc(w - 2, headY, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = lastVal > 0.05 ? '#ff5a1f' : '#34d399';
    ctx.fill();
  }, 350);
}

// ==========================================================================
// ENGINE STATUS
// ==========================================================================

async function refreshEngineStatus() {
  try {
    const st = await api.engine.getStatus();
    state.engineStatus = st;
    els.engineStatusBtn.classList.toggle('ready', st.ready);
    els.engineStatusBtn.classList.toggle('error', !st.ready);

    if (st.ready) {
      els.engineStatusText.textContent = `YT-DLP ${st.ytDlpVersion || 'OK'} • FFMPEG OK`;
    } else if (!st.ytDlpExists) {
      els.engineStatusText.textContent = 'YT-DLP MISSING (CLICK TO REPAIR)';
    } else if (!st.ffmpegExists) {
      els.engineStatusText.textContent = 'FFMPEG MISSING';
    } else {
      els.engineStatusText.textContent = 'ENGINE ERROR';
    }
    updateMainLed();
  } catch {
    els.engineStatusText.textContent = 'ENGINE CHECK FAILED';
    els.engineStatusBtn.classList.add('error');
  }
}

function updateMainLed() {
  const activeCount = state.queue.filter((j) => j.status === 'downloading' || j.status === 'muxing').length;
  els.engineLed.className = 'brand-led';
  if (activeCount > 0 || state.inspecting) {
    els.engineLed.classList.add('busy');
  } else if (state.engineStatus?.ready) {
    els.engineLed.classList.add('ready');
  } else if (state.engineStatus && !state.engineStatus.ready) {
    els.engineLed.classList.add('error');
  }
}

// ==========================================================================
// INSPECTION (SINGLE VIDEO OR PLAYLIST / CHANNEL)
// ==========================================================================

function setInspectorStage(stage) {
  els.standbyView.classList.toggle('hidden', stage !== 'standby');
  els.scanningView.classList.toggle('hidden', stage !== 'scanning');
  els.errorView.classList.toggle('hidden', stage !== 'error');
  els.inspectorLoaded.classList.toggle('hidden', stage !== 'video');
  els.playlistLoaded.classList.toggle('hidden', stage !== 'playlist');
}

async function inspectUrl(overrideUrl, options = {}) {
  const url = String(overrideUrl || els.urlInput.value).trim();
  if (!url) {
    showToast('Paste a YouTube link first.', true);
    els.urlInput.focus();
    return;
  }
  if (state.inspecting) return;

  els.urlInput.value = url;
  els.clearUrlBtn.classList.remove('hidden');

  state.inspecting = true;
  els.inspectBtn.disabled = true;
  els.scanHeaderText.textContent = options.mode === 'playlist'
    ? 'SCANNING PLAYLIST / CHANNEL'
    : 'READING STREAM MANIFEST';
  els.scanningUrlLabel.textContent = url;
  els.railStatus.textContent = 'SCANNING STREAM MATRIX...';
  setInspectorStage('scanning');
  updateMainLed();

  try {
    const result = await api.video.inspect(url, options);

    if (result.type === 'playlist') {
      state.currentPlaylist = result;
      state.currentVideo = null;
      state.playlistSearch = '';
      els.playlistSearchInput.value = '';
      state.playlistSelectedIds = new Set(result.entries.map((e) => e.id));
      renderPlaylistView();
      setInspectorStage('playlist');
      els.railStatus.textContent = `PLAYLIST LOADED // ${result.itemCount} VIDEOS`;
      playClick();
    } else {
      state.currentVideo = result;
      state.currentPlaylist = null;
      state.selectedVideoId = result.videoQualities[0]?.formatId || 'BEST_AUTO';
      state.selectedAudioId = result.audioPresets[0]?.id || 'mp3-320';
      state.selectedRawId = result.allVideoStreams[0]?.formatId || null;
      state.selectedAudioTrackKey = result.audioTracks?.[0]?.key || 'default';
      state.selectedSubtitleLang = 'none';

      // Reset per-video clip/chapter inputs
      els.clipStartInput.value = '';
      els.clipEndInput.value = '';
      els.optSplitChapters.checked = false;

      renderVideoHero(result);
      renderProToolsForVideo(result);
      renderQualityList();
      updateSelectionSummary();
      setInspectorStage('video');
      els.railStatus.textContent = `LOADED // ${result.videoQualities.length} QUALITY TIERS • ${result.chapters.length} CHAPTERS`;
      playClick();
    }
  } catch (err) {
    els.errorMessage.textContent = err?.message || 'Failed to inspect URL.';
    setInspectorStage('error');
    els.railStatus.textContent = 'ERROR // INSPECT FAILED';
  } finally {
    state.inspecting = false;
    els.inspectBtn.disabled = false;
    updateMainLed();
  }
}

function renderVideoHero(v) {
  els.videoThumb.src = v.thumbnail || '';
  els.videoPeakBadge.textContent = `${v.maxResolution}${v.hasHdr ? ' HDR' : ''}`;
  els.videoDurationBadge.textContent = v.durationString || '--';
  els.videoTitle.textContent = v.title;
  els.videoChannel.textContent = v.channel;
  els.videoViews.textContent = formatCount(v.viewCount);
  els.videoDate.textContent = formatUploadDate(v.uploadDate);
  els.videoStreamCount.textContent = `${v.allVideoStreams.length}V + ${v.rawAudioStreams.length}A`;

  els.loadFullPlaylistBtn.classList.toggle('hidden', !v.hasPlaylist || !v.playlistUrl);

  els.videoTabCount.textContent = String(v.videoQualities.length);
  els.audioTabCount.textContent = String(v.audioPresets.length + v.rawAudioStreams.length);
  els.rawTabCount.textContent = String(v.allVideoStreams.length);
}

function renderProToolsForVideo(v) {
  // Audio Tracks
  const tracks = v.audioTracks && v.audioTracks.length
    ? v.audioTracks
    : [{ key: 'default', label: 'Default Audio Track' }];

  els.audioTrackSelect.innerHTML = tracks.map((t) =>
    `<option value="${escapeHtml(t.key)}">${escapeHtml(t.label)}${t.abr ? ` (${t.abr}k)` : ''}</option>`
  ).join('');
  els.audioTrackSelect.value = state.selectedAudioTrackKey;

  // Subtitles
  const subOpts = ['<option value="none">Off</option>'];
  if (v.subtitleOptions?.length) {
    subOpts.push('<option value="all">All Available Subtitles</option>');
    for (const sub of v.subtitleOptions) {
      subOpts.push(`<option value="${escapeHtml(sub.code)}">${escapeHtml(sub.label)}</option>`);
    }
  }
  els.subtitleLangSelect.innerHTML = subOpts.join('');
  els.subtitleLangSelect.value = 'none';

  // Chapters
  const hasChapters = Array.isArray(v.chapters) && v.chapters.length > 0;
  els.splitChaptersWrap.classList.toggle('hidden', !hasChapters);
  els.chaptersStrip.classList.toggle('hidden', !hasChapters);
  if (hasChapters) {
    els.splitChaptersLabel.textContent = `SPLIT CHAPTERS (${v.chapters.length})`;
    els.chapterPills.innerHTML = v.chapters.slice(0, 30).map((c) => `
      <button class="chapter-pill" type="button" data-ch-start="${escapeHtml(c.startStr)}" data-ch-end="${escapeHtml(c.endStr)}" title="${escapeHtml(c.title)} (${c.startStr} - ${c.endStr})">
        ${c.index}. ${escapeHtml(c.title.slice(0, 22))}${c.title.length > 22 ? '…' : ''} (${escapeHtml(c.startStr)})
      </button>
    `).join('');
  }

  updateProRackBadges();
}

function updateProRackBadges() {
  const badges = [];
  const cs = els.clipStartInput.value.trim();
  const ce = els.clipEndInput.value.trim();
  if (cs || ce) badges.push(`CLIP ${cs || '0:00'}→${ce || 'END'}`);
  if (els.optSponsorBlock.checked) badges.push('SPONSORBLOCK');
  if (els.optSplitChapters.checked) badges.push('SPLIT CHAPTERS');
  if (state.selectedAudioTrackKey && state.selectedAudioTrackKey !== 'default') {
    badges.push(`AUDIO: ${state.selectedAudioTrackKey.toUpperCase()}`);
  }
  if (state.selectedSubtitleLang && state.selectedSubtitleLang !== 'none') {
    badges.push(`SUBS: ${state.selectedSubtitleLang.toUpperCase()} (${state.subtitleMode.toUpperCase()})`);
  }

  if (badges.length) {
    els.proRackBadges.textContent = badges.join(' • ');
    els.proRackBadges.style.color = 'var(--accent-emerald)';
  } else {
    els.proRackBadges.textContent = 'CLIPPER • CHAPTERS • SUBS • DUBS • SPONSORBLOCK';
    els.proRackBadges.style.color = '';
  }
}

function renderQualityList() {
  const v = state.currentVideo;
  if (!v) return;

  els.containerPicker.classList.toggle('hidden', state.mode === 'audio');

  if (state.mode === 'video') {
    const cards = v.videoQualities.map((q) => {
      // Check if either this card's primary formatId or one of its codecVariants is selected
      const matchedVariant = q.codecVariants?.find((cv) => cv.formatId === state.selectedVideoId);
      const selected = q.formatId === state.selectedVideoId || Boolean(matchedVariant);
      const activeVariant = matchedVariant || q;

      const tierClass = q.height >= 1440 || q.isAutoBest || q.isPremium ? 'ultra' : q.height >= 720 ? 'hd' : '';
      const fpsHtml = q.fps >= 45 ? `<span class="pill fps">${q.fps} FPS</span>` : (q.fps ? `<span class="pill">${q.fps} FPS</span>` : '');
      const hdrHtml = q.hdr ? `<span class="pill hdr">${escapeHtml(q.dynamicRange || 'HDR')}</span>` : '';

      // Interactive codec chips when >1 codec exists for this resolution!
      let codecHtml = '';
      if (q.codecVariants && q.codecVariants.length > 1) {
        codecHtml = q.codecVariants.map((cv) => {
          const isCvActive = cv.formatId === activeVariant.formatId;
          return `<span class="codec-chip ${isCvActive ? 'active' : ''}" data-pick-codec="${escapeHtml(cv.formatId)}" title="Switch to ${escapeHtml(cv.vcodec)} (${cv.vbr || '?'}k)">${escapeHtml(cv.vcodec)}</span>`;
        }).join('');
      } else {
        codecHtml = `<span class="pill">${escapeHtml(activeVariant.vcodec)}</span>`;
      }

      return `
        <div class="quality-card ${selected ? 'selected' : ''}" role="button" tabindex="0" data-pick-video="${escapeHtml(activeVariant.formatId)}">
          <div class="qc-top">
            <div class="qc-res-wrap">
              <span class="qc-led"></span>
              <span class="qc-res">${escapeHtml(q.resolution)}</span>
            </div>
            <span class="qc-tier ${tierClass}">${escapeHtml(q.badge)}</span>
          </div>
          <div class="qc-badges">
            ${fpsHtml}${hdrHtml}${codecHtml}
          </div>
          <div class="qc-bottom">
            <span>${activeVariant.hasAudio ? 'DIRECT STREAM' : 'DASH + AUDIO'}</span>
            <span class="qc-size">${formatBytes(activeVariant.estimatedTotalSize)}</span>
          </div>
        </div>
      `;
    }).join('');

    els.qualityContainer.innerHTML = `<div class="quality-grid">${cards}</div>`;
    return;
  }

  if (state.mode === 'audio') {
    const presetCards = v.audioPresets.map((a) => {
      const selected = a.id === state.selectedAudioId;
      return `
        <button class="quality-card ${selected ? 'selected' : ''}" data-pick-audio="${escapeHtml(a.id)}">
          <div class="qc-top">
            <div class="qc-res-wrap">
              <span class="qc-led"></span>
              <span class="qc-res">${escapeHtml(a.label)}</span>
            </div>
            <span class="qc-tier hd">${escapeHtml(a.badge)}</span>
          </div>
          <div class="qc-desc">${escapeHtml(a.desc)}</div>
          <div class="qc-bottom">
            <span>${escapeHtml(a.format.toUpperCase())}</span>
            <span class="qc-size">${formatBytes(a.estimatedSize)}</span>
          </div>
        </button>
      `;
    }).join('');

    const rawRows = v.rawAudioStreams.map((r) => {
      const key = `RAW_AUDIO:${r.formatId}`;
      const selected = key === state.selectedAudioId;
      return `
        <tr class="raw-row ${selected ? 'selected' : ''}" data-pick-audio="${escapeHtml(key)}">
          <td>#${escapeHtml(r.formatId)}</td>
          <td>${escapeHtml(r.acodec)}</td>
          <td>${escapeHtml(r.language || 'orig')}</td>
          <td>${escapeHtml(r.ext.toUpperCase())}</td>
          <td>${r.abr ? `${r.abr} kbps` : '--'}</td>
          <td>${formatBytes(r.filesize)}</td>
        </tr>
      `;
    }).join('');

    const rawSection = v.rawAudioStreams.length
      ? `
        <div class="section-divider">NATIVE YOUTUBE AUDIO STREAMS (UNTOUCHED)</div>
        <table class="raw-table">
          <thead>
            <tr><th>ID</th><th>CODEC</th><th>LANG</th><th>EXT</th><th>BITRATE</th><th>SIZE</th></tr>
          </thead>
          <tbody>${rawRows}</tbody>
        </table>
      `
      : '';

    els.qualityContainer.innerHTML = `<div class="quality-grid">${presetCards}</div>${rawSection}`;
    return;
  }

  // mode === 'raw'
  const rows = v.allVideoStreams.map((s) => {
    const selected = s.formatId === state.selectedRawId;
    return `
      <tr class="raw-row ${selected ? 'selected' : ''}" data-pick-raw="${escapeHtml(s.formatId)}">
        <td>#${escapeHtml(s.formatId)}</td>
        <td><strong>${escapeHtml(s.resolution)}</strong> ${s.width && s.height ? `<span style="color:var(--ink-muted)">(${s.width}×${s.height})</span>` : ''}</td>
        <td>${s.fps ? `${s.fps}fps` : '--'}</td>
        <td>${escapeHtml(s.vcodec)}${s.hdr ? ' <span class="pill hdr">HDR</span>' : ''}${s.isPremium ? ' <span class="pill hdr">PRO</span>' : ''}</td>
        <td>${s.vbr ? `${s.vbr}k` : '--'}</td>
        <td>${escapeHtml(s.ext.toUpperCase())}</td>
        <td>${s.hasAudio ? 'A+V' : 'DASH+A'}</td>
        <td>${formatBytes(s.estimatedTotalSize)}</td>
      </tr>
    `;
  }).join('');

  els.qualityContainer.innerHTML = `
    <table class="raw-table">
      <thead>
        <tr><th>ID</th><th>RESOLUTION</th><th>FPS</th><th>CODEC</th><th>BITRATE</th><th>SRC</th><th>TYPE</th><th>EST. SIZE</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function getSelectedDownloadConfig() {
  const v = state.currentVideo;
  if (!v) return null;

  const track = v.audioTracks?.find((t) => t.key === state.selectedAudioTrackKey);
  const trackPatch = track && track.key !== 'default'
    ? { audioTrackFormatId: track.bestFormatId, audioTrackLang: track.language }
    : {};

  if (state.mode === 'video') {
    let q = v.videoQualities.find((x) => x.formatId === state.selectedVideoId);
    let variant = null;
    if (!q) {
      for (const item of v.videoQualities) {
        const hit = item.codecVariants?.find((cv) => cv.formatId === state.selectedVideoId);
        if (hit) {
          q = item;
          variant = hit;
          break;
        }
      }
    }
    if (!q) q = v.videoQualities[0];
    if (!q) return null;

    const chosen = variant || q;
    const fpsPart = q.fps >= 45 ? ` ${q.fps}fps` : '';
    const hdrPart = q.hdr ? ' HDR' : '';
    return {
      mode: 'video',
      formatId: chosen.formatId,
      hasAudio: chosen.hasAudio,
      container: state.container,
      qualityLabel: `${q.resolution}${fpsPart}${hdrPart} ${chosen.vcodec} • ${state.container.toUpperCase()}`,
      codecBadge: chosen.vcodec,
      estimatedSize: chosen.estimatedTotalSize || 0,
      ...trackPatch
    };
  }

  if (state.mode === 'audio') {
    if (String(state.selectedAudioId).startsWith('RAW_AUDIO:')) {
      const rawId = state.selectedAudioId.replace('RAW_AUDIO:', '');
      const raw = v.rawAudioStreams.find((r) => r.formatId === rawId);
      return {
        mode: 'audio',
        formatId: state.selectedAudioId,
        audioFormat: raw?.ext || 'm4a',
        audioBitrate: '0',
        qualityLabel: `${raw?.acodec || 'AUDIO'} ${raw?.abr || ''}k • ${(raw?.ext || 'M4A').toUpperCase()}`,
        codecBadge: raw?.acodec || 'RAW',
        estimatedSize: raw?.filesize || 0
      };
    }

    const a = v.audioPresets.find((x) => x.id === state.selectedAudioId) || v.audioPresets[0];
    return {
      mode: 'audio',
      formatId: 'BEST_AUDIO',
      audioFormat: a.format,
      audioBitrate: a.bitrate,
      qualityLabel: `${a.label} (${a.badge})`,
      codecBadge: a.format.toUpperCase(),
      estimatedSize: a.estimatedSize || 0,
      ...trackPatch
    };
  }

  const s = v.allVideoStreams.find((x) => x.formatId === state.selectedRawId) || v.allVideoStreams[0];
  if (!s) return null;
  return {
    mode: 'raw',
    formatId: s.formatId,
    hasAudio: s.hasAudio,
    container: state.container,
    qualityLabel: `#${s.formatId} ${s.resolution}${s.fps ? ` ${s.fps}fps` : ''} ${s.vcodec} • ${state.container.toUpperCase()}`,
    codecBadge: s.vcodec,
    estimatedSize: s.estimatedTotalSize || 0,
    ...trackPatch
  };
}

function updateSelectionSummary() {
  const cfg = getSelectedDownloadConfig();
  if (!cfg) {
    els.selectedFormatSummary.textContent = '--';
    return;
  }
  const extras = [];
  const cs = els.clipStartInput.value.trim();
  const ce = els.clipEndInput.value.trim();
  if (cs || ce) extras.push(`CLIP ${cs || '0:00'}-${ce || 'END'}`);
  if (els.optSponsorBlock.checked) extras.push('NO SPONSORS');
  if (els.optSplitChapters.checked) extras.push('CHAPTERS');
  const sizePart = cfg.estimatedSize && !cs && !ce ? ` • ~${formatBytes(cfg.estimatedSize)}` : '';
  const extraPart = extras.length ? ` • ${extras.join(' • ')}` : '';
  els.selectedFormatSummary.textContent = `${cfg.qualityLabel}${sizePart}${extraPart}`;
}

async function triggerDownload() {
  const v = state.currentVideo;
  const cfg = getSelectedDownloadConfig();
  if (!v || !cfg) {
    showToast('Select a video quality first.', true);
    return;
  }
  playClick();

  try {
    await api.downloads.start({
      url: v.webpageUrl || els.urlInput.value.trim(),
      title: v.title,
      channel: v.channel,
      thumbnail: v.thumbnail,
      outputDir: state.settings?.outputDir,
      embedMetadata: els.optMetadata.checked,
      embedThumbnail: els.optThumbnail.checked,
      subtitleLang: state.selectedSubtitleLang,
      subtitleMode: state.subtitleMode,
      clipStart: els.clipStartInput.value.trim(),
      clipEnd: els.clipEndInput.value.trim(),
      splitChapters: els.optSplitChapters.checked,
      sponsorBlock: els.optSponsorBlock.checked,
      ...cfg
    });
    showToast(`Queued: ${cfg.qualityLabel}`);
  } catch (err) {
    showToast(err?.message || 'Failed to queue download.', true);
  }
}

// ==========================================================================
// PLAYLIST / CHANNEL BATCH VIEW
// ==========================================================================

function getFilteredPlaylistEntries() {
  const pl = state.currentPlaylist;
  if (!pl) return [];
  const q = state.playlistSearch.trim().toLowerCase();
  if (!q) return pl.entries;
  return pl.entries.filter((e) =>
    e.title.toLowerCase().includes(q) || String(e.index).includes(q)
  );
}

function getBatchDownloadOptions() {
  const p = state.batchPreset;
  const c = state.batchContainer;
  if (p === 'mp3-320') {
    return { mode: 'audio', audioFormat: 'mp3', audioBitrate: '320K', qualityLabel: 'MP3 320K', formatId: 'BEST_AUDIO' };
  }
  if (p === 'm4a') {
    return { mode: 'audio', audioFormat: 'm4a', audioBitrate: '0', qualityLabel: 'M4A Native', formatId: 'BEST_AUDIO' };
  }
  if (p === 'flac') {
    return { mode: 'audio', audioFormat: 'flac', audioBitrate: '0', qualityLabel: 'FLAC Lossless', formatId: 'BEST_AUDIO' };
  }
  const heightMap = { max: null, '1080': 1080, '720': 720, '480': 480 };
  const labelMap = { max: 'MAX 4K/8K', '1080': '1080p', '720': '720p', '480': '480p' };
  return {
    mode: 'video',
    formatId: 'BEST_AUTO',
    maxHeight: heightMap[p] || null,
    container: c,
    qualityLabel: `${labelMap[p] || 'BEST'} • ${c.toUpperCase()}`
  };
}

function renderPlaylistView() {
  const pl = state.currentPlaylist;
  if (!pl) return;

  els.playlistTitle.textContent = pl.title;
  els.playlistMeta.textContent = `${pl.channel} • ${pl.itemCount} videos`;

  const isAudioPreset = ['mp3-320', 'm4a', 'flac'].includes(state.batchPreset);
  els.batchContainerRocker.classList.toggle('hidden', isAudioPreset);

  const visible = getFilteredPlaylistEntries();
  els.playlistList.innerHTML = visible.map((item) => {
    const checked = state.playlistSelectedIds.has(item.id);
    return `
      <div class="pl-item ${checked ? 'checked' : ''}" data-pl-row="${escapeHtml(item.id)}">
        <input type="checkbox" class="pl-check" ${checked ? 'checked' : ''} data-pl-check="${escapeHtml(item.id)}" />
        <span class="pl-idx">#${String(item.index).padStart(2, '0')}</span>
        <div class="pl-thumb">${item.thumbnail ? `<img src="${escapeHtml(item.thumbnail)}" alt="" />` : ''}</div>
        <div class="pl-info">
          <div class="pl-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</div>
          <div class="pl-sub">${escapeHtml(item.durationString)}${item.channel ? ` • ${escapeHtml(item.channel)}` : ''}</div>
        </div>
        <button class="mini-hw-btn" data-pl-inspect="${escapeHtml(item.url)}" title="Inspect single video qualities">INSPECT</button>
      </div>
    `;
  }).join('');

  const count = state.playlistSelectedIds.size;
  const opts = getBatchDownloadOptions();
  els.playlistSummary.textContent = `${count} of ${pl.itemCount} selected • ${opts.qualityLabel}`;
  els.queuePlaylistBtnLabel.textContent = `QUEUE SELECTED (${count})`;
  els.queuePlaylistBtn.disabled = count === 0;
}

async function triggerPlaylistBatchDownload() {
  const pl = state.currentPlaylist;
  if (!pl) return;
  const selected = pl.entries.filter((e) => state.playlistSelectedIds.has(e.id));
  if (!selected.length) {
    showToast('Select at least one video from the playlist.', true);
    return;
  }
  playClick();

  const shared = {
    ...getBatchDownloadOptions(),
    embedMetadata: state.settings?.embedMetadata !== false,
    embedThumbnail: Boolean(state.settings?.embedThumbnail),
    sponsorBlock: Boolean(state.settings?.sponsorBlock)
  };

  try {
    await api.downloads.startBatch({
      items: selected,
      playlistTitle: pl.title,
      createSubfolder: els.plSubfolderToggle.checked,
      outputDir: state.settings?.outputDir,
      sharedOptions: shared
    });
    showToast(`Queued ${selected.length} playlist items (${shared.qualityLabel})`);
  } catch (err) {
    showToast(err?.message || 'Failed to queue playlist.', true);
  }
}

// ==========================================================================
// TRANSFER QUEUE & HISTORY RENDERING
// ==========================================================================

function renderLedMeter(progress, status) {
  const totalSegs = 20;
  const litCount = status === 'completed'
    ? totalSegs
    : Math.round((Math.max(0, Math.min(100, progress || 0)) / 100) * totalSegs);

  let html = '<div class="led-meter">';
  for (let i = 0; i < totalSegs; i++) {
    const isLit = i < litCount;
    let colorClass = 'green';
    if (status === 'error') colorClass = 'error';
    else if (i >= 16) colorClass = 'orange';
    else if (i >= 12) colorClass = 'amber';
    html += `<span class="led-seg ${isLit ? `lit ${colorClass}` : ''}"></span>`;
  }
  html += '</div>';
  return html;
}

function renderQueue(queue) {
  if (Array.isArray(queue)) state.queue = queue;
  const activeCount = state.queue.filter((j) => ['downloading', 'muxing', 'queued'].includes(j.status)).length;
  const completedCount = state.queue.filter((j) => j.status === 'completed').length;

  els.queueCountBadge.textContent = String(state.queue.length);
  els.railActive.textContent = `ACTIVE: ${activeCount}`;
  els.railCompleted.textContent = `SAVED: ${completedCount}`;
  updateMainLed();

  const qSearch = state.queueSearch.trim().toLowerCase();
  const filtered = state.queue.filter((job) => {
    if (state.queueFilter === 'active' && !['downloading', 'muxing', 'queued'].includes(job.status)) return false;
    if (state.queueFilter === 'completed' && job.status !== 'completed') return false;
    if (qSearch && !job.title.toLowerCase().includes(qSearch) && !(job.qualityLabel || '').toLowerCase().includes(qSearch)) {
      return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    els.queueList.innerHTML = '';
    els.queueList.appendChild(els.queueEmpty);
    els.queueEmpty.classList.remove('hidden');
    return;
  }

  els.queueList.innerHTML = filtered.map((job) => {
    const pctText = `${Math.round(job.progress || 0)}%`;
    const sizeText = job.totalBytes
      ? (job.status === 'completed'
          ? formatBytes(job.totalBytes)
          : `${formatBytes(job.downloadedBytes)} / ${formatBytes(job.totalBytes)}`)
      : '--';

    let actionsHtml = '';
    if (job.status === 'completed') {
      actionsHtml = `
        <button class="q-btn accent" data-q-action="open" data-q-id="${escapeHtml(job.id)}">PLAY</button>
        <button class="q-btn" data-q-action="folder" data-q-id="${escapeHtml(job.id)}">FOLDER</button>
        <button class="q-btn" data-q-action="copy-url" data-q-id="${escapeHtml(job.id)}" title="Copy source YouTube URL">LINK</button>
        <button class="q-btn danger" data-q-action="remove" data-q-id="${escapeHtml(job.id)}">×</button>
      `;
    } else if (['downloading', 'muxing', 'queued'].includes(job.status)) {
      actionsHtml = `
        <button class="q-btn danger" data-q-action="cancel" data-q-id="${escapeHtml(job.id)}">CANCEL</button>
      `;
    } else {
      actionsHtml = `
        <button class="q-btn accent" data-q-action="retry" data-q-id="${escapeHtml(job.id)}">RETRY</button>
        <button class="q-btn" data-q-action="copy-url" data-q-id="${escapeHtml(job.id)}">LINK</button>
        <button class="q-btn danger" data-q-action="remove" data-q-id="${escapeHtml(job.id)}">REMOVE</button>
      `;
    }

    const errHtml = job.error ? `<div class="q-error-text">${escapeHtml(job.error)}</div>` : '';

    return `
      <article class="queue-card ${escapeHtml(job.status)}">
        <div class="q-top">
          <div class="q-thumb">${job.thumbnail ? `<img src="${escapeHtml(job.thumbnail)}" alt="" />` : ''}</div>
          <div class="q-info">
            <div class="q-title" title="${escapeHtml(job.title)}">${escapeHtml(job.title)}</div>
            <div class="q-meta">
              <span class="q-quality">${escapeHtml(job.qualityLabel)}</span>
              <span class="q-phase ${escapeHtml(job.status)}">${escapeHtml(job.phase)}</span>
            </div>
          </div>
        </div>
        ${renderLedMeter(job.progress, job.status)}
        <div class="q-telemetry">
          <span>${pctText} • ${sizeText}</span>
          <span>${job.status === 'downloading' ? `${escapeHtml(job.speed)} • ETA ${escapeHtml(job.eta)}` : (job.status === 'completed' ? 'READY ON DISK' : '')}</span>
        </div>
        ${errHtml}
        <div class="q-actions">${actionsHtml}</div>
      </article>
    `;
  }).join('');
}

// ==========================================================================
// PRO SETTINGS DRAWER
// ==========================================================================

function openSettingsDrawer() {
  playClick();
  els.settingsBackdrop.classList.remove('hidden');
  els.settingsDrawer.classList.remove('hidden');
}

function closeSettingsDrawer() {
  els.settingsBackdrop.classList.add('hidden');
  els.settingsDrawer.classList.add('hidden');
}

// ==========================================================================
// EVENT BINDINGS
// ==========================================================================

function bindEvents() {
  // Window controls
  els.winTrayBtn.addEventListener('click', () => api.window.hideToTray());
  els.winMinBtn.addEventListener('click', () => api.window.minimize());
  els.winMaxBtn.addEventListener('click', () => api.window.maximizeToggle());
  els.winCloseBtn.addEventListener('click', () => api.window.close());

  // Theme switcher
  document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      playClick();
      const theme = btn.dataset.themePick;
      applyTheme(theme);
      state.settings = await api.settings.set({ theme });
    });
  });

  // Top bar Clip Watch toggle
  els.clipWatchBtn.addEventListener('click', async () => {
    playClick();
    const next = !state.settings?.watchClipboard;
    state.settings = await api.settings.set({ watchClipboard: next });
    applySettingsToUi();
    showToast(next ? 'Clipboard Watcher ON — copy any YouTube link to auto-load.' : 'Clipboard Watcher OFF.');
  });

  // Top bar Sound FX toggle
  els.sfxBtn.addEventListener('click', async () => {
    const next = !(state.settings?.soundEnabled !== false);
    state.settings = await api.settings.set({ soundEnabled: next });
    applySettingsToUi();
    if (next) playClick();
  });

  // Pro Settings Drawer open/close
  els.proSettingsBtn.addEventListener('click', openSettingsDrawer);
  els.closeSettingsBtn.addEventListener('click', closeSettingsDrawer);
  els.settingsBackdrop.addEventListener('click', closeSettingsDrawer);

  // Settings drawer bindings
  els.setCookiesBrowser.addEventListener('change', async () => {
    state.settings = await api.settings.set({ cookiesBrowser: els.setCookiesBrowser.value });
    applySettingsToUi();
    showToast(`Browser Cookies: ${els.setCookiesBrowser.value.toUpperCase()}`);
  });
  els.setRateLimit.addEventListener('change', async () => {
    state.settings = await api.settings.set({ rateLimit: els.setRateLimit.value });
    applySettingsToUi();
    showToast(`Bandwidth limit: ${els.setRateLimit.value || 'Unlimited'}`);
  });
  els.setFilenameTemplate.addEventListener('change', async () => {
    state.settings = await api.settings.set({ filenameTemplate: els.setFilenameTemplate.value });
    applySettingsToUi();
  });
  els.setMaxConcurrent.addEventListener('change', async () => {
    state.settings = await api.settings.set({ maxConcurrent: Number(els.setMaxConcurrent.value) || 2 });
    applySettingsToUi();
  });
  els.setWatchClipboard.addEventListener('change', async () => {
    state.settings = await api.settings.set({ watchClipboard: els.setWatchClipboard.checked });
    applySettingsToUi();
  });
  els.setMinimizeToTray.addEventListener('change', async () => {
    state.settings = await api.settings.set({ minimizeToTray: els.setMinimizeToTray.checked });
    applySettingsToUi();
  });
  els.setSoundEnabled.addEventListener('change', async () => {
    state.settings = await api.settings.set({ soundEnabled: els.setSoundEnabled.checked });
    applySettingsToUi();
  });

  // Open downloads folder
  els.openOutFolderTopBtn.addEventListener('click', () => api.files.openFolder(state.settings?.outputDir));

  // Engine update/repair
  els.engineStatusBtn.addEventListener('click', async () => {
    playClick();
    els.engineStatusText.textContent = 'UPDATING YT-DLP...';
    try {
      const msg = await api.engine.update();
      showToast(msg.split('\n')[0] || 'Engine checked.');
    } catch (err) {
      showToast(err?.message || 'Engine update failed.', true);
    } finally {
      await refreshEngineStatus();
    }
  });

  // URL Input interactions
  els.urlInput.addEventListener('input', () => {
    els.clearUrlBtn.classList.toggle('hidden', !els.urlInput.value.trim());
  });
  els.urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      inspectUrl();
    }
  });
  els.clearUrlBtn.addEventListener('click', () => {
    els.urlInput.value = '';
    els.clearUrlBtn.classList.add('hidden');
    els.urlInput.focus();
  });
  els.pasteBtn.addEventListener('click', async () => {
    playClick();
    const text = (await api.clipboard.readText()).trim();
    if (!text) {
      showToast('Clipboard is empty.', true);
      return;
    }
    inspectUrl(text);
  });
  els.inspectBtn.addEventListener('click', () => {
    playClick();
    inspectUrl();
  });
  els.errorRetryBtn.addEventListener('click', () => inspectUrl());

  // Load Full Playlist jump button
  els.loadFullPlaylistBtn.addEventListener('click', () => {
    if (state.currentVideo?.playlistUrl) {
      playClick();
      inspectUrl(state.currentVideo.playlistUrl, { mode: 'playlist' });
    }
  });

  // Global Ctrl+V shortcut
  window.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') {
      closeSettingsDrawer();
      return;
    }
    const tag = document.activeElement?.tagName;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      const text = (await api.clipboard.readText()).trim();
      if (looksLikeUrl(text)) {
        e.preventDefault();
        inspectUrl(text);
      }
    }
  });

  // Mode tabs
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      playClick();
      state.mode = tab.dataset.mode;
      document.querySelectorAll('.mode-tab').forEach((t) => t.classList.toggle('active', t === tab));
      renderQualityList();
      updateSelectionSummary();
    });
  });

  // Container rocker
  document.querySelectorAll('.mini-rocker-btn[data-container]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      playClick();
      state.container = btn.dataset.container;
      updateContainerButtons();
      updateSelectionSummary();
      state.settings = await api.settings.set({ container: state.container });
    });
  });

  // Delegated quality & codec chip clicks
  els.qualityContainer.addEventListener('click', (e) => {
    const codecChip = e.target.closest('[data-pick-codec]');
    if (codecChip) {
      e.stopPropagation();
      playClick();
      state.selectedVideoId = codecChip.dataset.pickCodec;
      renderQualityList();
      updateSelectionSummary();
      return;
    }

    const vBtn = e.target.closest('[data-pick-video]');
    if (vBtn) {
      playClick();
      state.selectedVideoId = vBtn.dataset.pickVideo;
      renderQualityList();
      updateSelectionSummary();
      return;
    }

    const aBtn = e.target.closest('[data-pick-audio]');
    if (aBtn) {
      playClick();
      state.selectedAudioId = aBtn.dataset.pickAudio;
      renderQualityList();
      updateSelectionSummary();
      return;
    }

    const rBtn = e.target.closest('[data-pick-raw]');
    if (rBtn) {
      playClick();
      state.selectedRawId = rBtn.dataset.pickRaw;
      renderQualityList();
      updateSelectionSummary();
    }
  });

  // Pro Deck Tools collapsible rack
  els.proRackToggleBtn.addEventListener('click', () => {
    playClick();
    state.proRackExpanded = !state.proRackExpanded;
    els.proRackBody.classList.toggle('hidden', !state.proRackExpanded);
    els.proRackCaret.textContent = state.proRackExpanded ? '▾' : '▸';
    els.proRackActionText.textContent = state.proRackExpanded ? 'HIDE' : 'EXPAND';
  });

  els.clipStartInput.addEventListener('input', () => { updateProRackBadges(); updateSelectionSummary(); });
  els.clipEndInput.addEventListener('input', () => { updateProRackBadges(); updateSelectionSummary(); });
  els.clearClipBtn.addEventListener('click', () => {
    playClick();
    els.clipStartInput.value = '';
    els.clipEndInput.value = '';
    updateProRackBadges();
    updateSelectionSummary();
  });

  els.optSponsorBlock.addEventListener('change', async () => {
    playClick();
    state.settings = await api.settings.set({ sponsorBlock: els.optSponsorBlock.checked });
    updateProRackBadges();
    updateSelectionSummary();
  });

  els.optSplitChapters.addEventListener('change', () => {
    playClick();
    updateProRackBadges();
    updateSelectionSummary();
  });

  els.audioTrackSelect.addEventListener('change', () => {
    state.selectedAudioTrackKey = els.audioTrackSelect.value;
    updateProRackBadges();
    updateSelectionSummary();
  });

  els.subtitleLangSelect.addEventListener('change', () => {
    state.selectedSubtitleLang = els.subtitleLangSelect.value;
    updateProRackBadges();
    updateSelectionSummary();
  });

  document.querySelectorAll('[data-sub-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      playClick();
      state.subtitleMode = btn.dataset.subMode;
      updateSubtitleModeButtons();
      updateProRackBadges();
      state.settings = await api.settings.set({ subtitleMode: state.subtitleMode });
    });
  });

  els.chapterPills.addEventListener('click', (e) => {
    const pill = e.target.closest('.chapter-pill');
    if (!pill) return;
    playClick();
    els.clipStartInput.value = pill.dataset.chStart || '';
    els.clipEndInput.value = pill.dataset.chEnd || '';
    updateProRackBadges();
    updateSelectionSummary();
    showToast(`Clip range set: ${pill.dataset.chStart} → ${pill.dataset.chEnd}`);
  });

  // Output folder & metadata options
  els.chooseFolderBtn.addEventListener('click', async () => {
    const chosen = await api.files.chooseFolder();
    if (chosen) {
      state.settings.outputDir = chosen;
      els.outputDirDisplay.textContent = chosen;
      els.outputDirDisplay.title = chosen;
      showToast(`Download folder set to ${chosen}`);
    }
  });
  els.optMetadata.addEventListener('change', async () => {
    state.settings = await api.settings.set({ embedMetadata: els.optMetadata.checked });
  });
  els.optThumbnail.addEventListener('change', async () => {
    state.settings = await api.settings.set({ embedThumbnail: els.optThumbnail.checked });
  });

  els.downloadBtn.addEventListener('click', triggerDownload);

  // Playlist Batch Deck events
  els.playlistSearchInput.addEventListener('input', () => {
    state.playlistSearch = els.playlistSearchInput.value;
    renderPlaylistView();
  });
  els.plSelectAllBtn.addEventListener('click', () => {
    playClick();
    for (const item of getFilteredPlaylistEntries()) state.playlistSelectedIds.add(item.id);
    renderPlaylistView();
  });
  els.plSelectNoneBtn.addEventListener('click', () => {
    playClick();
    for (const item of getFilteredPlaylistEntries()) state.playlistSelectedIds.delete(item.id);
    renderPlaylistView();
  });

  document.querySelectorAll('[data-batch-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      state.batchPreset = btn.dataset.batchPreset;
      document.querySelectorAll('[data-batch-preset]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPlaylistView();
    });
  });

  document.querySelectorAll('[data-batch-container]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      state.batchContainer = btn.dataset.batchContainer;
      document.querySelectorAll('[data-batch-container]').forEach((b) => b.classList.toggle('active', b === btn));
      renderPlaylistView();
    });
  });

  els.playlistList.addEventListener('click', (e) => {
    const inspBtn = e.target.closest('[data-pl-inspect]');
    if (inspBtn) {
      e.stopPropagation();
      playClick();
      inspectUrl(inspBtn.dataset.plInspect, { mode: 'single' });
      return;
    }

    const row = e.target.closest('[data-pl-row]');
    if (!row) return;
    const id = row.dataset.plRow;
    if (state.playlistSelectedIds.has(id)) state.playlistSelectedIds.delete(id);
    else state.playlistSelectedIds.add(id);
    renderPlaylistView();
  });

  els.queuePlaylistBtn.addEventListener('click', triggerPlaylistBatchDownload);

  // Queue controls & filters
  els.concurrencyBtn.addEventListener('click', async () => {
    playClick();
    const cur = state.settings?.maxConcurrent || 2;
    const next = cur >= 4 ? 1 : cur + 1;
    state.settings = await api.settings.set({ maxConcurrent: next });
    applySettingsToUi();
    showToast(`Parallel downloads set to ${next}`);
  });

  els.clearDoneBtn.addEventListener('click', async () => {
    playClick();
    await api.downloads.clearCompleted();
  });

  document.querySelectorAll('[data-q-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      state.queueFilter = btn.dataset.qFilter;
      document.querySelectorAll('[data-q-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderQueue();
    });
  });

  els.queueSearchInput.addEventListener('input', () => {
    state.queueSearch = els.queueSearchInput.value;
    renderQueue();
  });

  els.queueList.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-q-action]');
    if (!btn) return;
    const action = btn.dataset.qAction;
    const id = btn.dataset.qId;
    const job = state.queue.find((j) => j.id === id);

    if (action === 'cancel') await api.downloads.cancel(id);
    else if (action === 'retry') await api.downloads.retry(id);
    else if (action === 'remove') await api.downloads.remove(id);
    else if (action === 'copy-url' && job?.url) {
      await api.clipboard.writeText(job.url);
      showToast('Source YouTube link copied to clipboard.');
    } else if (action === 'open' && job?.outputPath) {
      const res = await api.files.openFile(job.outputPath);
      if (!res.ok) showToast(res.error || 'Could not open file.', true);
    } else if (action === 'folder' && job?.outputPath) {
      const res = await api.files.showInFolder(job.outputPath);
      if (!res.ok) showToast(res.error || 'Could not locate file.', true);
    }
  });

  // Push events from main process
  api.downloads.onUpdate((queue) => renderQueue(queue));
  api.downloads.onCompleted(() => playChime());
  api.settings.onChanged((next) => {
    state.settings = next;
    applySettingsToUi();
  });
  api.clipboard.onYoutubeDetected((url) => {
    showToast('Clipboard YouTube link detected—inspecting...');
    inspectUrl(url);
  });
}

// ==========================================================================
// BOOTSTRAP
// ==========================================================================

async function init() {
  bindEvents();
  state.settings = await api.settings.get();
  applySettingsToUi();

  const initialQueue = await api.downloads.getQueue();
  renderQueue(initialQueue);

  startOscilloscope();
  await refreshEngineStatus();
}

init();
