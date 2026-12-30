/**
 * LumaMap — Main Application Controller
 * Coordinates:
 * - Dual-window HDMI Projector sync via BroadcastChannel ('lumamap-sync')
 * - Real GoPro/Webcam capture + 3D Rave Room Simulator
 * - Complementary Gray-code structured-light scanning & decoding
 * - Interactive keep-out brush mask editor & surface toggles
 * - Live Audio FFT, BPM, Auto-Pilot & Visual Recommender
 */

import { buildScanSequence, drawPattern, extractLuma, decodeStructuredLight } from './graycode.js';
import { RoomSimulator } from './simulator.js';
import { AudioEngine } from './audio.js';
import { VisualEngine, VISUAL_PRESETS, PALETTES } from './visuals.js';

const params = new URLSearchParams(window.location.search);
const IS_PROJECTOR_MODE = params.get('mode') === 'projector';

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lumamap-sync') : null;

if (IS_PROJECTOR_MODE) {
  initProjectorWindow();
} else {
  initControlDeck();
}

/* ==========================================================================
   PROJECTOR OUTPUT WINDOW (?mode=projector)
   Runs on the HDMI-connected projector screen in fullscreen.
   Receives either Gray-code scan pattern commands OR live 60 FPS visual frames.
   ========================================================================== */
function initProjectorWindow() {
  document.body.classList.add('projector-mode');
  const canvas = document.getElementById('projectorOutputCanvas');
  const ctx = canvas.getContext('2d');
  const hint = document.getElementById('projectorHint');

  const requestFS = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    hint.classList.add('hidden');
  };

  hint.addEventListener('click', requestFS);
  canvas.addEventListener('dblclick', requestFS);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') requestFS();
  });

  // Initial standby screen
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#22D3EE';
  ctx.font = '600 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LUMAMAP PROJECTOR READY', canvas.width / 2, canvas.height / 2 - 12);
  ctx.fillStyle = '#8B98AB';
  ctx.font = '16px monospace';
  ctx.fillText('Connected to Control Deck — Press F for Fullscreen', canvas.width / 2, canvas.height / 2 + 24);

  if (channel) {
    channel.postMessage({ type: 'projector-hello' });
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'ping') {
        channel.postMessage({ type: 'projector-hello' });
      } else if (msg.type === 'scan-pattern') {
        drawPattern(ctx, canvas.width, canvas.height, msg.pattern, msg.bitsX, msg.bitsY);
        channel.postMessage({ type: 'pattern-drawn', seqId: msg.seqId });
      } else if (msg.type === 'frame' && msg.bitmap) {
        ctx.drawImage(msg.bitmap, 0, 0, canvas.width, canvas.height);
        msg.bitmap.close?.();
      }
    };
  }
}

/* ==========================================================================
   LAPTOP CONTROL DECK
   ========================================================================== */
function initControlDeck() {
  const simulator = new RoomSimulator(320, 180);
  const audio = new AudioEngine();
  const visuals = new VisualEngine(640, 360);

  // Offscreen scan pattern canvas (used by simulator and local preview)
  const scanPatternCanvas = document.createElement('canvas');
  scanPatternCanvas.width = 640;
  scanPatternCanvas.height = 360;
  const scanPatternCtx = scanPatternCanvas.getContext('2d');

  // Webcam capture scratch canvas
  const camCaptureCanvas = document.createElement('canvas');
  camCaptureCanvas.width = 320;
  camCaptureCanvas.height = 180;
  const camCaptureCtx = camCaptureCanvas.getContext('2d', { willReadFrequently: true });

  // DOM References
  const el = {
    roomPreviewCanvas: document.getElementById('roomPreviewCanvas'),
    projectorPreviewCanvas: document.getElementById('projectorPreviewCanvas'),
    cameraFeedCanvas: document.getElementById('cameraFeedCanvas'),
    uvHeatmapCanvas: document.getElementById('uvHeatmapCanvas'),
    maskEditorCanvas: document.getElementById('maskEditorCanvas'),
    spectrumCanvas: document.getElementById('spectrumCanvas'),
    webcamVideo: document.getElementById('webcamVideo'),

    cameraSourceSelect: document.getElementById('cameraSourceSelect'),
    webcamDeviceSelect: document.getElementById('webcamDeviceSelect'),
    openProjectorBtn: document.getElementById('openProjectorBtn'),
    scanSpaceBtn: document.getElementById('scanSpaceBtn'),
    blackoutBtn: document.getElementById('blackoutBtn'),
    alignmentGridToggle: document.getElementById('alignmentGridToggle'),
    scanSpeedSelect: document.getElementById('scanSpeedSelect'),

    scanStatusDot: document.getElementById('scanStatusDot'),
    scanStatusText: document.getElementById('scanStatusText'),
    beatDot: document.getElementById('beatDot'),
    bpmReadout: document.getElementById('bpmReadout'),
    projSyncBadge: document.getElementById('projSyncBadge'),
    roomPreviewLabel: document.getElementById('roomPreviewLabel'),
    roomPreviewBadge: document.getElementById('roomPreviewBadge'),
    camResBadge: document.getElementById('camResBadge'),
    coverageBadge: document.getElementById('coverageBadge'),

    scanOverlayLive: document.getElementById('scanOverlayLive'),
    scanOverlayTitle: document.getElementById('scanOverlayTitle'),
    scanOverlayStep: document.getElementById('scanOverlayStep'),
    scanProgressFill: document.getElementById('scanProgressFill'),
    liveTipText: document.getElementById('liveTipText'),

    surfacesList: document.getElementById('surfacesList'),
    brushMaskBtn: document.getElementById('brushMaskBtn'),
    brushEraseBtn: document.getElementById('brushEraseBtn'),
    clearMaskBtn: document.getElementById('clearMaskBtn'),
    brushSizeSlider: document.getElementById('brushSizeSlider'),
    brushModeBadge: document.getElementById('brushModeBadge'),

    contrastThreshSlider: document.getElementById('contrastThreshSlider'),
    contrastThreshVal: document.getElementById('contrastThreshVal'),

    demoGenreSelect: document.getElementById('demoGenreSelect'),
    playDemoAudioBtn: document.getElementById('playDemoAudioBtn'),
    micAudioBtn: document.getElementById('micAudioBtn'),
    loadAudioBtn: document.getElementById('loadAudioBtn'),
    audioFileInput: document.getElementById('audioFileInput'),
    audioStatusLabel: document.getElementById('audioStatusLabel'),

    meterBass: document.getElementById('meterBass'),
    meterMid: document.getElementById('meterMid'),
    meterHigh: document.getElementById('meterHigh'),

    autoPilotToggle: document.getElementById('autoPilotToggle'),
    recVibeText: document.getElementById('recVibeText'),
    recReasonText: document.getElementById('recReasonText'),
    recTargetLabel: document.getElementById('recTargetLabel'),
    applyRecBtn: document.getElementById('applyRecBtn'),

    presetGrid: document.getElementById('presetGrid'),
    paletteGrid: document.getElementById('paletteGrid'),
    loadVideoBtn: document.getElementById('loadVideoBtn'),
    videoFileInput: document.getElementById('videoFileInput'),

    sliderBrightness: document.getElementById('sliderBrightness'),
    sliderEdge: document.getElementById('sliderEdge'),
    sliderReact: document.getElementById('sliderReact'),
    sliderSpeed: document.getElementById('sliderSpeed'),
    valBrightness: document.getElementById('valBrightness'),
    valEdge: document.getElementById('valEdge'),
    valReact: document.getElementById('valReact'),
    valSpeed: document.getElementById('valSpeed'),

    exportEdgesBtn: document.getElementById('exportEdgesBtn'),
    exportSurfacesBtn: document.getElementById('exportSurfacesBtn')
  };

  const roomCtx = el.roomPreviewCanvas.getContext('2d');
  const projPrevCtx = el.projectorPreviewCanvas.getContext('2d');
  const camFeedCtx = el.cameraFeedCanvas.getContext('2d');
  const uvCtx = el.uvHeatmapCanvas.getContext('2d');
  const maskEdCtx = el.maskEditorCanvas.getContext('2d');
  const specCtx = el.spectrumCanvas.getContext('2d');

  // App Runtime State
  let cameraMode = 'simulator'; // 'simulator' | 'webcam'
  let webcamStream = null;
  let projectorConnected = false;
  let isScanning = false;
  let activeTab = 'live';
  let currentMap = null;
  let autoPilot = false;
  let brushMode = 'mask'; // 'mask' | 'erase'
  let isPainting = false;
  let lastAutoSwitchMs = 0;
  let lastBroadcastMs = 0;
  let pendingPatternAck = null;

  if (channel) {
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'projector-hello') {
        projectorConnected = true;
        el.projSyncBadge.textContent = 'HDMI WINDOW SYNCED';
        el.projSyncBadge.style.color = '#10B981';
      } else if (msg.type === 'pattern-drawn' && pendingPatternAck) {
        pendingPatternAck(msg.seqId);
      }
    };
    channel.postMessage({ type: 'ping' });
  }

  /* ---- Build UI Preset & Palette Grids ---- */
  function buildPresetButtons() {
    el.presetGrid.innerHTML = '';
    for (const p of VISUAL_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'preset-btn' + (visuals.state.visualId === p.id ? ' selected' : '');
      btn.dataset.id = p.id;
      btn.title = p.desc;
      btn.innerHTML = `<span class="p-title">${p.name}</span><span class="p-tag">${p.tag}</span>`;
      btn.addEventListener('click', () => selectVisual(p.id));
      el.presetGrid.appendChild(btn);
    }
  }

  function buildPaletteButtons() {
    el.paletteGrid.innerHTML = '';
    for (const pal of Object.values(PALETTES)) {
      const btn = document.createElement('button');
      btn.className = 'palette-btn' + (visuals.state.paletteId === pal.id ? ' selected' : '');
      btn.dataset.id = pal.id;
      btn.innerHTML = `
        <span class="swatch" style="background:linear-gradient(135deg,${pal.hex[0]},${pal.hex[1]})"></span>
        <span>${pal.name}</span>
      `;
      btn.addEventListener('click', () => selectPalette(pal.id));
      el.paletteGrid.appendChild(btn);
    }
  }

  function selectVisual(id) {
    visuals.state.visualId = id;
    el.presetGrid.querySelectorAll('.preset-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.id === id);
    });
  }

  function selectPalette(id) {
    visuals.state.paletteId = id;
    el.paletteGrid.querySelectorAll('.palette-btn').forEach(b => {
      b.classList.toggle('selected', b.dataset.id === id);
    });
  }

  buildPresetButtons();
  buildPaletteButtons();

  /* ---- Tabs ---- */
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-pane').forEach(p => {
        p.style.display = p.id === `tab-${activeTab}` ? 'block' : 'none';
      });
      if (activeTab === 'surfaces') renderMaskEditor();
      if (activeTab === 'camera' && currentMap) renderUvHeatmap(currentMap);
    });
  });

  /* ---- Open HDMI Projector Window ---- */
  el.openProjectorBtn.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'projector');
    window.open(url.toString(), 'lumamap-projector', 'width=1280,height=720,menubar=no,toolbar=no');
  });

  /* ---- Camera Source Switcher (Simulator vs GoPro/Webcam) ---- */
  el.cameraSourceSelect.addEventListener('change', async () => {
    const val = el.cameraSourceSelect.value;
    if (val === 'webcam') {
      await startWebcam();
    } else {
      stopWebcam();
      cameraMode = 'simulator';
      el.webcamDeviceSelect.style.display = 'none';
      el.roomPreviewLabel.textContent = '3D RAVE ROOM (GOPRO VIEW)';
      el.roomPreviewBadge.textContent = 'SIMULATOR';
    }
  });

  el.webcamDeviceSelect.addEventListener('change', async () => {
    if (cameraMode === 'webcam') {
      await startWebcam(el.webcamDeviceSelect.value);
    }
  });

  async function startWebcam(deviceId = null) {
    try {
      stopWebcam();
      const constraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      };
      webcamStream = await navigator.mediaDevices.getUserMedia(constraints);
      el.webcamVideo.srcObject = webcamStream;
      await el.webcamVideo.play();
      cameraMode = 'webcam';

      // Populate device list (shows GoPro Webcam, MacBook FaceTime Cam, HDMI Capture Card)
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === 'videoinput');
      el.webcamDeviceSelect.innerHTML = '';
      cams.forEach((c, i) => {
        const opt = document.createElement('option');
        opt.value = c.deviceId;
        opt.textContent = c.label || `Camera ${i + 1}`;
        if (deviceId && c.deviceId === deviceId) opt.selected = true;
        el.webcamDeviceSelect.appendChild(opt);
      });
      el.webcamDeviceSelect.style.display = cams.length > 0 ? 'inline-block' : 'none';

      el.roomPreviewLabel.textContent = 'LIVE GOPRO / WEBCAM FEED';
      el.roomPreviewBadge.textContent = 'CAMERA LIVE';
      el.camResBadge.textContent = `${el.webcamVideo.videoWidth || 1280}×${el.webcamVideo.videoHeight || 720}`;
    } catch (err) {
      alert(`Could not access webcam/GoPro: ${err.message}\n\nFalling back to Simulated 3D Room.`);
      el.cameraSourceSelect.value = 'simulator';
      cameraMode = 'simulator';
    }
  }

  function stopWebcam() {
    if (webcamStream) {
      webcamStream.getTracks().forEach(t => t.stop());
      webcamStream = null;
    }
  }

  /* ---- Complementary Gray-Code Auto-Scan ---- */
  el.scanSpaceBtn.addEventListener('click', () => runAutoScan());

  async function runAutoScan() {
    if (isScanning) return;
    isScanning = true;
    el.scanSpaceBtn.disabled = true;
    el.scanOverlayLive.classList.add('active');
    el.scanOverlayTitle.textContent = cameraMode === 'webcam'
      ? 'Scanning Space via GoPro + Projector...'
      : 'Running Structured-Light Scan on 3D Rave Room...';

    const bitsX = 7; // 128 cols
    const bitsY = 6; // 64 rows
    const sequence = buildScanSequence(bitsX, bitsY);
    const holdMs = cameraMode === 'simulator' ? 45 : parseInt(el.scanSpeedSelect.value, 10);
    const contrastThreshold = parseInt(el.contrastThreshSlider.value, 10);

    const capturedFrames = [];

    for (let i = 0; i < sequence.length; i++) {
      const pattern = sequence[i];
      const pct = Math.round(((i + 1) / sequence.length) * 100);
      el.scanProgressFill.style.width = `${pct}%`;
      el.scanOverlayStep.textContent = `Pattern ${i + 1}/${sequence.length}: ${pattern.label}`;

      // 1. Project pattern onto local preview AND synced HDMI projector window
      drawPattern(scanPatternCtx, scanPatternCanvas.width, scanPatternCanvas.height, pattern, bitsX, bitsY);
      projPrevCtx.drawImage(scanPatternCanvas, 0, 0, el.projectorPreviewCanvas.width, el.projectorPreviewCanvas.height);

      if (channel && projectorConnected) {
        const seqId = i + 1;
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 120);
          pendingPatternAck = (ackId) => {
            if (ackId === seqId) {
              clearTimeout(timer);
              pendingPatternAck = null;
              resolve();
            }
          };
          channel.postMessage({ type: 'scan-pattern', pattern, bitsX, bitsY, seqId });
        });
      }

      // 2. Wait for projector + GoPro exposure pipeline to settle
      await sleep(holdMs);

      // 3. Capture camera frame
      let imgData;
      if (cameraMode === 'simulator') {
        const sim = simulator.renderCameraView(scanPatternCanvas, true);
        imgData = sim.imageData;
        roomCtx.drawImage(sim.canvas, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
      } else {
        camCaptureCtx.drawImage(el.webcamVideo, 0, 0, camCaptureCanvas.width, camCaptureCanvas.height);
        imgData = camCaptureCtx.getImageData(0, 0, camCaptureCanvas.width, camCaptureCanvas.height);
        roomCtx.drawImage(camCaptureCanvas, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
      }

      capturedFrames.push({ pattern, luma: extractLuma(imgData) });
    }

    el.scanOverlayTitle.textContent = 'Decoding 3D Geometry & Segmenting Surfaces...';
    el.scanOverlayStep.textContent = 'Computing projector UV map & architectural edges';
    await sleep(40);

    // 4. Decode Gray codes -> Projector UV map + Auto-segmented surfaces + Edges
    currentMap = decodeStructuredLight({
      frames: capturedFrames,
      camW: camCaptureCanvas.width,
      camH: camCaptureCanvas.height,
      bitsX,
      bitsY,
      projMapW: 320,
      projMapH: 180,
      contrastThreshold
    });

    visuals.setMap(currentMap);
    renderUvHeatmap(currentMap);
    renderSurfacesList();
    renderMaskEditor();

    // Update UI badges
    el.scanStatusDot.classList.add('live');
    el.scanStatusText.textContent = `Mapped: ${currentMap.surfaces.length} Zones (${currentMap.coveragePct}%)`;
    el.coverageBadge.textContent = `${currentMap.coveragePct}% COVERAGE • ${currentMap.surfaces.length} ZONES`;
    el.liveTipText.innerHTML = `Space mapped! Found <strong>${currentMap.surfaces.length} distinct surfaces</strong>. Visuals are now locked to every detected wall, booth &amp; edge.`;

    el.scanOverlayLive.classList.remove('active');
    el.scanSpaceBtn.disabled = false;
    isScanning = false;
  }

  /* ---- Render UV Heatmap + Detected Edges ---- */
  function renderUvHeatmap(map) {
    const w = map.camW;
    const h = map.camH;
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(w, h);
    const d = img.data;

    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      if (!map.camValid[i]) {
        const bg = map.whiteLuma[i] * 0.25;
        d[p] = bg; d[p + 1] = bg; d[p + 2] = bg; d[p + 3] = 255;
      } else {
        const u = map.camProjX[i];
        const v = map.camProjY[i];
        const edge = map.camEdges[i];
        d[p] = Math.min(255, Math.floor(u * 220) + edge * 0.65);
        d[p + 1] = Math.min(255, Math.floor((1 - v) * 200) + edge * 0.8);
        d[p + 2] = Math.min(255, Math.floor(v * 235) + edge * 0.9);
        d[p + 3] = 255;
      }
    }
    tctx.putImageData(img, 0, 0);
    uvCtx.drawImage(tmp, 0, 0, el.uvHeatmapCanvas.width, el.uvHeatmapCanvas.height);
  }

  /* ---- Surface Zone Cards & Mask Brush Editor ---- */
  function renderSurfacesList() {
    if (!currentMap || currentMap.surfaces.length === 0) {
      el.surfacesList.innerHTML = '<div class="hint-text">No distinct surfaces detected. Try lowering Contrast Threshold and re-scanning.</div>';
      return;
    }

    el.surfacesList.innerHTML = '';
    for (const s of currentMap.surfaces) {
      const card = document.createElement('div');
      card.className = 'surface-card' + (s.enabled ? '' : ' disabled');
      card.innerHTML = `
        <div class="surface-card-top">
          <span class="surface-name">#${s.id} ${s.name}</span>
          <span class="surface-role">${s.role}</span>
        </div>
        <div class="hint-text">${s.enabled ? 'Active — Click to mute zone' : 'Muted — Click to enable'}</div>
      `;
      card.addEventListener('click', () => {
        s.enabled = !s.enabled;
        visuals.rebuildMasks();
        renderSurfacesList();
        renderMaskEditor();
      });
      el.surfacesList.appendChild(card);
    }
  }

  function renderMaskEditor() {
    const w = el.maskEditorCanvas.width;
    const h = el.maskEditorCanvas.height;
    maskEdCtx.fillStyle = '#07090D';
    maskEdCtx.fillRect(0, 0, w, h);

    if (!currentMap) {
      maskEdCtx.fillStyle = '#8B98AB';
      maskEdCtx.font = '14px system-ui, sans-serif';
      maskEdCtx.textAlign = 'center';
      maskEdCtx.fillText('Run Scan Space first to inspect & paint projector masks.', w / 2, h / 2);
      return;
    }

    const mw = currentMap.projMapW;
    const mh = currentMap.projMapH;
    const tmp = document.createElement('canvas');
    tmp.width = mw;
    tmp.height = mh;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(mw, mh);
    const d = img.data;

    const paletteColors = [
      [34, 211, 238], [245, 158, 11], [16, 185, 129], [59, 130, 246],
      [249, 115, 22], [20, 184, 166], [234, 179, 8], [14, 165, 233]
    ];
    const enabledMap = new Map(currentMap.surfaces.map(s => [s.id, s.enabled]));

    for (let i = 0, p = 0; i < mw * mh; i++, p += 4) {
      if (currentMap.projMask[i]) {
        // Painted keep-out zone (red hatch look)
        d[p] = 220; d[p + 1] = 38; d[p + 2] = 38; d[p + 3] = 220;
        continue;
      }
      if (!currentMap.projValid[i]) {
        d[p] = 10; d[p + 1] = 13; d[p + 2] = 18; d[p + 3] = 255;
        continue;
      }
      const sid = currentMap.projSurface[i];
      const edge = currentMap.projEdge[i];
      const enabled = sid === 0 ? true : enabledMap.get(sid);
      const col = sid > 0 ? paletteColors[(sid - 1) % paletteColors.length] : [80, 95, 115];
      const mul = enabled ? 0.52 : 0.14;
      d[p] = Math.min(255, col[0] * mul + edge * 0.7);
      d[p + 1] = Math.min(255, col[1] * mul + edge * 0.7);
      d[p + 2] = Math.min(255, col[2] * mul + edge * 0.7);
      d[p + 3] = 255;
    }

    tctx.putImageData(img, 0, 0);
    maskEdCtx.drawImage(tmp, 0, 0, w, h);

    // Draw surface ID labels
    maskEdCtx.font = '600 12px monospace';
    maskEdCtx.textAlign = 'center';
    for (const s of currentMap.surfaces) {
      const lx = s.projCenter.x * w;
      const ly = s.projCenter.y * h;
      maskEdCtx.fillStyle = 'rgba(0,0,0,0.72)';
      maskEdCtx.fillRect(lx - 42, ly - 10, 84, 18);
      maskEdCtx.fillStyle = s.enabled ? '#FFFFFF' : '#94A3B8';
      maskEdCtx.fillText(`#${s.id} ${s.role.toUpperCase()}`, lx, ly + 3);
    }
  }

  function paintMaskAtEvent(e) {
    if (!currentMap) return;
    const rect = el.maskEditorCanvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const cx = Math.floor(nx * currentMap.projMapW);
    const cy = Math.floor(ny * currentMap.projMapH);
    const r = parseInt(el.brushSizeSlider.value, 10);
    const val = brushMode === 'mask' ? 1 : 0;

    for (let dy = -r; dy <= r; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= currentMap.projMapH) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const px = cx + dx;
        if (px < 0 || px >= currentMap.projMapW) continue;
        currentMap.projMask[py * currentMap.projMapW + px] = val;
      }
    }
    visuals.rebuildMasks();
    renderMaskEditor();
  }

  el.maskEditorCanvas.addEventListener('pointerdown', (e) => {
    isPainting = true;
    el.maskEditorCanvas.setPointerCapture(e.pointerId);
    paintMaskAtEvent(e);
  });
  el.maskEditorCanvas.addEventListener('pointermove', (e) => {
    if (isPainting) paintMaskAtEvent(e);
  });
  el.maskEditorCanvas.addEventListener('pointerup', () => { isPainting = false; });

  el.brushMaskBtn.addEventListener('click', () => {
    brushMode = 'mask';
    el.brushMaskBtn.classList.add('btn-active');
    el.brushEraseBtn.classList.remove('btn-active');
    el.brushModeBadge.textContent = 'BRUSH: BLACKOUT MASK';
  });
  el.brushEraseBtn.addEventListener('click', () => {
    brushMode = 'erase';
    el.brushEraseBtn.classList.add('btn-active');
    el.brushMaskBtn.classList.remove('btn-active');
    el.brushModeBadge.textContent = 'BRUSH: RESTORE';
  });
  el.clearMaskBtn.addEventListener('click', () => {
    if (!currentMap) return;
    currentMap.projMask.fill(0);
    visuals.rebuildMasks();
    renderMaskEditor();
  });

  /* ---- Audio Controls ---- */
  el.playDemoAudioBtn.addEventListener('click', () => {
    if (audio.mode === 'synth') {
      audio.stopAll();
      el.playDemoAudioBtn.textContent = 'Play Demo Beat';
      el.audioStatusLabel.textContent = 'Idle';
    } else {
      const genre = el.demoGenreSelect.value;
      audio.startSynth(genre);
      el.playDemoAudioBtn.textContent = 'Stop Demo Beat';
      el.audioStatusLabel.textContent = `Demo: ${genre.toUpperCase()}`;
    }
  });

  el.demoGenreSelect.addEventListener('change', () => {
    if (audio.mode === 'synth') {
      audio.startSynth(el.demoGenreSelect.value);
      el.audioStatusLabel.textContent = `Demo: ${el.demoGenreSelect.value.toUpperCase()}`;
    }
  });

  el.micAudioBtn.addEventListener('click', async () => {
    try {
      await audio.startMic();
      el.playDemoAudioBtn.textContent = 'Play Demo Beat';
      el.audioStatusLabel.textContent = 'Live Mac Mic / Line-In';
    } catch (err) {
      alert(`Microphone access failed: ${err.message}`);
    }
  });

  el.loadAudioBtn.addEventListener('click', () => el.audioFileInput.click());
  el.audioFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    audio.startFile(file);
    el.playDemoAudioBtn.textContent = 'Play Demo Beat';
    el.audioStatusLabel.textContent = `File: ${file.name.slice(0, 22)}`;
  });

  el.loadVideoBtn.addEventListener('click', () => el.videoFileInput.click());
  el.videoFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    visuals.loadVideoFile(file);
    selectVisual('custom_video');
  });

  /* ---- Recommender & Auto-Pilot ---- */
  el.autoPilotToggle.addEventListener('change', () => {
    autoPilot = el.autoPilotToggle.checked;
  });

  el.applyRecBtn.addEventListener('click', () => {
    const rec = audio.recommendation;
    if (!rec) return;
    selectVisual(rec.visualId);
    selectPalette(rec.paletteId);
  });

  /* ---- Sliders, Blackout & Export ---- */
  el.blackoutBtn.addEventListener('click', () => toggleBlackout());
  function toggleBlackout() {
    visuals.state.blackout = !visuals.state.blackout;
    el.blackoutBtn.classList.toggle('active', visuals.state.blackout);
    el.blackoutBtn.textContent = visuals.state.blackout ? 'BLACKOUT ON' : 'BLACKOUT';
  }

  el.alignmentGridToggle.addEventListener('change', () => {
    visuals.state.showCalibrationGrid = el.alignmentGridToggle.checked;
  });

  el.contrastThreshSlider.addEventListener('input', () => {
    el.contrastThreshVal.textContent = el.contrastThreshSlider.value;
  });

  el.sliderBrightness.addEventListener('input', () => {
    visuals.state.brightness = parseInt(el.sliderBrightness.value, 10) / 100;
    el.valBrightness.textContent = `${el.sliderBrightness.value}%`;
  });
  el.sliderEdge.addEventListener('input', () => {
    visuals.state.edgeIntensity = parseInt(el.sliderEdge.value, 10) / 100;
    el.valEdge.textContent = `${el.sliderEdge.value}%`;
  });
  el.sliderReact.addEventListener('input', () => {
    visuals.state.reactivity = parseInt(el.sliderReact.value, 10) / 100;
    el.valReact.textContent = `${el.sliderReact.value}%`;
  });
  el.sliderSpeed.addEventListener('input', () => {
    visuals.state.speed = parseInt(el.sliderSpeed.value, 10) / 100;
    el.valSpeed.textContent = `${el.sliderSpeed.value}%`;
  });

  el.exportEdgesBtn.addEventListener('click', () => downloadPng(visuals.exportMaskDataUrl('edges'), 'lumamap-edges-1080p.png'));
  el.exportSurfacesBtn.addEventListener('click', () => downloadPng(visuals.exportMaskDataUrl('surfaces'), 'lumamap-surfaces-1080p.png'));

  function downloadPng(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
  }

  /* ---- Keyboard Shortcuts (VJ Workflow) ---- */
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleBlackout();
    } else if (e.key === 's' || e.key === 'S') {
      runAutoScan();
    } else if (e.key >= '1' && e.key <= '8') {
      const preset = VISUAL_PRESETS[parseInt(e.key, 10) - 1];
      if (preset) selectVisual(preset.id);
    }
  });

  /* ---- Main 60 FPS Render Loop ---- */
  function tick(now) {
    requestAnimationFrame(tick);

    const snap = audio.update(now);

    // Update audio meters & BPM indicator
    el.bpmReadout.textContent = `${snap.bpm} BPM`;
    el.beatDot.style.transform = `scale(${1 + snap.beatPulse * 0.7})`;
    el.meterBass.style.width = `${Math.round(snap.bass * 100)}%`;
    el.meterMid.style.width = `${Math.round(snap.mid * 100)}%`;
    el.meterHigh.style.width = `${Math.round(snap.high * 100)}%`;

    drawSpectrum(specCtx, el.spectrumCanvas.width, el.spectrumCanvas.height, snap);

    // Update recommendation box & Auto-Pilot
    const rec = snap.recommendation;
    if (rec) {
      const presetObj = VISUAL_PRESETS.find(p => p.id === rec.visualId);
      const palObj = PALETTES[rec.paletteId];
      el.recVibeText.textContent = rec.vibe;
      el.recReasonText.textContent = rec.reason;
      el.recTargetLabel.textContent = `Suggested: ${presetObj?.name || rec.visualId} (${palObj?.name || ''})`;

      if (autoPilot && snap.mode !== 'idle' && now - lastAutoSwitchMs > 6000) {
        if (visuals.state.visualId !== rec.visualId || visuals.state.paletteId !== rec.paletteId) {
          selectVisual(rec.visualId);
          selectPalette(rec.paletteId);
          lastAutoSwitchMs = now;
        }
      }
    }

    if (isScanning) return;

    // Render live projector visual frame
    const projCanvas = visuals.render(now, snap);
    projPrevCtx.drawImage(projCanvas, 0, 0, el.projectorPreviewCanvas.width, el.projectorPreviewCanvas.height);

    // Stream frame to HDMI Projector Window (~30-60fps via ImageBitmap transfer)
    if (channel && projectorConnected && now - lastBroadcastMs > 20 && typeof createImageBitmap === 'function') {
      lastBroadcastMs = now;
      createImageBitmap(projCanvas).then((bitmap) => {
        channel.postMessage({ type: 'frame', bitmap }, [bitmap]);
      }).catch(() => {});
    }

    // Update live stage / camera view
    if (cameraMode === 'simulator') {
      const sim = simulator.renderCameraView(projCanvas, false);
      if (activeTab === 'live') {
        roomCtx.drawImage(sim.canvas, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
      } else if (activeTab === 'camera') {
        camFeedCtx.drawImage(sim.canvas, 0, 0, el.cameraFeedCanvas.width, el.cameraFeedCanvas.height);
      }
    } else if (el.webcamVideo.readyState >= 2) {
      if (activeTab === 'live') {
        roomCtx.drawImage(el.webcamVideo, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
      } else if (activeTab === 'camera') {
        camFeedCtx.drawImage(el.webcamVideo, 0, 0, el.cameraFeedCanvas.width, el.cameraFeedCanvas.height);
      }
    }
  }

  requestAnimationFrame(tick);

  // Auto-run a quick initial scan on the simulated 3D room after 500ms so the user sees it alive immediately
  setTimeout(() => {
    if (!currentMap && cameraMode === 'simulator') {
      runAutoScan();
    }
  }, 450);
}

function drawSpectrum(ctx, w, h, snap) {
  ctx.fillStyle = '#0f1218';
  ctx.fillRect(0, 0, w, h);

  const bars = 40;
  const gap = 2;
  const bw = (w - gap * (bars - 1)) / bars;

  for (let i = 0; i < bars; i++) {
    let v = 0;
    if (snap.freqData && snap.mode !== 'idle') {
      const bin = Math.min(snap.freqData.length - 1, Math.floor(Math.pow(i / bars, 1.55) * 180) + 1);
      v = snap.freqData[bin] / 255;
    } else {
      v = 0.08 + Math.abs(Math.sin(performance.now() * 0.002 + i * 0.35)) * 0.14;
    }
    const bh = Math.max(2, v * (h - 4));
    ctx.fillStyle = i < 6 ? '#f59e0b' : i < 22 ? '#22d3ee' : '#10b981';
    ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}
