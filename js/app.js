/**
 * LumaMap — Multi-Projector (1–4) Application Controller
 * Coordinates:
 * - Independent HDMI Projector Windows (?mode=projector&id=1..4)
 * - Single-port 4K Video-Wall Window (?mode=projector&layout=2x1 or 2x2)
 * - Sequential single-GoPro Gray-code scanning + automatic gamma overlap edge-blending
 * - Real GoPro/Webcam capture + Multi-Projector 3D Rave Stage Simulator
 * - Live Audio FFT, BPM, Auto-Pilot, Keep-Out Mask Editor & VJ Shortcuts
 */

import {
  buildScanSequence,
  drawPattern,
  extractLuma,
  decodeStructuredLight,
  buildMultiProjectorRig
} from './graycode.js';
import { RoomSimulator } from './simulator.js';
import { AudioEngine } from './audio.js';
import { VisualEngine, VISUAL_PRESETS, PALETTES } from './visuals.js';

const params = new URLSearchParams(window.location.search);
const IS_PROJECTOR_MODE = params.get('mode') === 'projector';
const PROJECTOR_ID = parseInt(params.get('id') || '1', 10);
const WALL_LAYOUT = params.get('layout') || null; // '2x1' | '2x2' | null

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lumamap-sync') : null;

if (IS_PROJECTOR_MODE) {
  initProjectorWindow();
} else {
  initControlDeck();
}

/* ==========================================================================
   PROJECTOR OUTPUT WINDOW (?mode=projector&id=1..4 OR ?mode=projector&layout=2x2)
   ========================================================================== */
function initProjectorWindow() {
  document.body.classList.add('projector-mode');
  const canvas = document.getElementById('projectorOutputCanvas');
  const ctx = canvas.getContext('2d');
  const hint = document.getElementById('projectorHint');

  const isWall = Boolean(WALL_LAYOUT);
  if (isWall) {
    // 4K-ready canvas for hardware HDMI video-wall splitters
    canvas.width = 1920;
    canvas.height = WALL_LAYOUT === '2x1' ? 540 : 1080;
    hint.textContent = `4K Video-Wall (${WALL_LAYOUT.toUpperCase()}) • Drag to HDMI Splitter Display • Click or press F for Fullscreen`;
  } else {
    hint.textContent = `Projector P${PROJECTOR_ID} • Drag to HDMI Projector ${PROJECTOR_ID} • Click or press F for Fullscreen`;
  }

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

  // Standby screen
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#22D3EE';
  ctx.font = '700 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    isWall ? `LUMAMAP 4K VIDEO-WALL (${WALL_LAYOUT.toUpperCase()})` : `LUMAMAP PROJECTOR P${PROJECTOR_ID} READY`,
    canvas.width / 2,
    canvas.height / 2 - 12
  );
  ctx.fillStyle = '#8B98AB';
  ctx.font = '16px monospace';
  ctx.fillText('Synced with Control Deck — Press F for Fullscreen', canvas.width / 2, canvas.height / 2 + 24);

  const helloPayload = isWall
    ? { type: 'projector-hello', isWall: true, layout: WALL_LAYOUT }
    : { type: 'projector-hello', projectorId: PROJECTOR_ID };

  if (channel) {
    channel.postMessage(helloPayload);
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'ping') {
        channel.postMessage(helloPayload);
      } else if (msg.type === 'scan-pattern') {
        // Draw Gray-code pattern ONLY on the targeted projector; blank all others!
        if (isWall) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          const targetIdx = msg.targetProjector - 1;
          const isDual = WALL_LAYOUT === '2x1';
          const tw = canvas.width / 2;
          const th = isDual ? canvas.height : canvas.height / 2;
          const coords = isDual
            ? [[0, 0], [tw, 0]]
            : [[0, 0], [tw, 0], [0, th], [tw, th]];
          if (coords[targetIdx]) {
            const [ox, oy] = coords[targetIdx];
            ctx.save();
            ctx.translate(ox, oy);
            drawPattern(ctx, tw, th, msg.pattern, msg.bitsX, msg.bitsY);
            ctx.restore();
          }
          channel.postMessage({ type: 'pattern-drawn', seqId: msg.seqId });
        } else {
          if (msg.targetProjector === PROJECTOR_ID) {
            drawPattern(ctx, canvas.width, canvas.height, msg.pattern, msg.bitsX, msg.bitsY);
            channel.postMessage({ type: 'pattern-drawn', seqId: msg.seqId });
          } else {
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
        }
      } else if (msg.type === 'frame-projector' && !isWall && msg.projectorId === PROJECTOR_ID && msg.bitmap) {
        ctx.drawImage(msg.bitmap, 0, 0, canvas.width, canvas.height);
        msg.bitmap.close?.();
      } else if (msg.type === 'frame-wall' && isWall && msg.bitmap) {
        ctx.drawImage(msg.bitmap, 0, 0, canvas.width, canvas.height);
        msg.bitmap.close?.();
      }
    };
  }
}

/* ==========================================================================
   LAPTOP CONTROL DECK (MULTI-PROJECTOR 1–4)
   ========================================================================== */
function initControlDeck() {
  let projectorCount = 2; // Default 2 overlapping projectors so users immediately see multi-projector blending!
  const simulator = new RoomSimulator(320, 180, projectorCount, 'warehouse_cube');
  const audio = new AudioEngine();
  const visuals = new VisualEngine(320, 180, 640, 360);
  visuals.setProjectorCount(projectorCount);

  // Offscreen scan pattern canvases (one active pattern, plus blank canvas for non-scanning projectors)
  const scanPatternCanvas = document.createElement('canvas');
  scanPatternCanvas.width = 640;
  scanPatternCanvas.height = 360;
  const scanPatternCtx = scanPatternCanvas.getContext('2d');

  const blankCanvas = document.createElement('canvas');
  blankCanvas.width = 640;
  blankCanvas.height = 360;
  const blankCtx = blankCanvas.getContext('2d');
  blankCtx.fillStyle = '#000000';
  blankCtx.fillRect(0, 0, 640, 360);

  const camCaptureCanvas = document.createElement('canvas');
  camCaptureCanvas.width = 320;
  camCaptureCanvas.height = 180;
  const camCaptureCtx = camCaptureCanvas.getContext('2d', { willReadFrequently: true });

  const el = {
    roomPreviewCanvas: document.getElementById('roomPreviewCanvas'),
    projectorPreviewCanvas: document.getElementById('projectorPreviewCanvas'),
    cameraFeedCanvas: document.getElementById('cameraFeedCanvas'),
    uvHeatmapCanvas: document.getElementById('uvHeatmapCanvas'),
    maskEditorCanvas: document.getElementById('maskEditorCanvas'),
    spectrumCanvas: document.getElementById('spectrumCanvas'),
    webcamVideo: document.getElementById('webcamVideo'),

    projectorCountSelect: document.getElementById('projectorCountSelect'),
    projectorLaunchButtons: document.getElementById('projectorLaunchButtons'),
    openWallBtn: document.getElementById('openWallBtn'),
    edgeBlendToggle: document.getElementById('edgeBlendToggle'),
    inspectProjectorSelect: document.getElementById('inspectProjectorSelect'),
    maskProjectorSelect: document.getElementById('maskProjectorSelect'),
    maskEditorLabel: document.getElementById('maskEditorLabel'),
    projPreviewLabel: document.getElementById('projPreviewLabel'),

    cameraSourceSelect: document.getElementById('cameraSourceSelect'),
    webcamDeviceSelect: document.getElementById('webcamDeviceSelect'),
    scanSpaceBtn: document.getElementById('scanSpaceBtn'),
    shimmerBtn: document.getElementById('shimmerBtn'),
    shudderBtn: document.getElementById('shudderBtn'),
    freezeBtn: document.getElementById('freezeBtn'),
    fireBtn: document.getElementById('fireBtn'),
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

    monolithCueBlock: document.getElementById('monolithCueBlock'),
    monolithAutoToggle: document.getElementById('monolithAutoToggle'),
    monolithActButtons: document.getElementById('monolithActButtons'),
    sliderCornerX: document.getElementById('sliderCornerX'),
    sliderCubeTopY: document.getElementById('sliderCubeTopY'),
    sliderCrackOpen: document.getElementById('sliderCrackOpen'),
    valCornerX: document.getElementById('valCornerX'),
    valCubeTopY: document.getElementById('valCubeTopY'),
    valCrackOpen: document.getElementById('valCrackOpen'),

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
    exportSurfacesBtn: document.getElementById('exportSurfacesBtn'),
    exportBlendBtn: document.getElementById('exportBlendBtn')
  };

  const roomCtx = el.roomPreviewCanvas.getContext('2d');
  const projPrevCtx = el.projectorPreviewCanvas.getContext('2d');
  const camFeedCtx = el.cameraFeedCanvas.getContext('2d');
  const uvCtx = el.uvHeatmapCanvas.getContext('2d');
  const maskEdCtx = el.maskEditorCanvas.getContext('2d');
  const specCtx = el.spectrumCanvas.getContext('2d');

  let cameraMode = 'simulator';
  let webcamStream = null;
  const connectedProjectors = new Set(); // projector IDs 1..4
  let wallWindowConnected = false;
  let wallWindowLayout = '2x1';
  let isScanning = false;
  let activeTab = 'live';
  let currentRig = null;
  let autoPilot = false;
  let brushMode = 'mask';
  let isPainting = false;
  let lastAutoSwitchMs = 0;
  let lastBroadcastMs = 0;
  let pendingPatternAck = null;

  if (channel) {
    channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'projector-hello') {
        if (msg.isWall) {
          wallWindowConnected = true;
          wallWindowLayout = msg.layout || (projectorCount <= 2 ? '2x1' : '2x2');
        } else if (msg.projectorId) {
          connectedProjectors.add(msg.projectorId);
        }
        updateProjectorSyncUI();
      } else if (msg.type === 'pattern-drawn' && pendingPatternAck) {
        pendingPatternAck(msg.seqId);
      }
    };
    channel.postMessage({ type: 'ping' });
  }

  /* ---- Multi-Projector Launcher & Selector Controls ---- */
  function rebuildProjectorControls() {
    el.projectorLaunchButtons.innerHTML = '';
    el.inspectProjectorSelect.innerHTML = '<option value="all">All Projectors (Tiled)</option>';
    el.maskProjectorSelect.innerHTML = '';

    for (let id = 1; id <= projectorCount; id++) {
      // Launch button P1..P4
      const btn = document.createElement('button');
      const synced = connectedProjectors.has(id);
      btn.className = 'proj-launch-btn' + (synced ? ' synced' : '');
      btn.dataset.id = String(id);
      btn.innerHTML = `<span class="status-dot ${synced ? 'live' : ''}"></span><span>Open P${id}</span>`;
      btn.title = `Open fullscreen HDMI output window for Projector ${id}`;
      btn.addEventListener('click', () => {
        const url = new URL(window.location.href);
        url.searchParams.set('mode', 'projector');
        url.searchParams.set('id', String(id));
        url.searchParams.delete('layout');
        window.open(url.toString(), `lumamap-projector-${id}`, 'width=1280,height=720,menubar=no,toolbar=no');
      });
      el.projectorLaunchButtons.appendChild(btn);

      // Inspector dropdown
      const opt1 = document.createElement('option');
      opt1.value = String(id);
      opt1.textContent = `Projector P${id}`;
      el.inspectProjectorSelect.appendChild(opt1);

      // Mask editor dropdown
      const opt2 = document.createElement('option');
      opt2.value = String(id);
      opt2.textContent = `Editing: Projector P${id}`;
      el.maskProjectorSelect.appendChild(opt2);
    }

    el.roomPreviewBadge.textContent = projectorCount === 1 ? '1 PROJECTOR' : `${projectorCount} PROJECTORS`;
    el.openWallBtn.style.display = projectorCount > 1 ? 'inline-block' : 'none';
    el.openWallBtn.textContent = projectorCount === 2 ? 'Open 4K 2×1 Video-Wall' : 'Open 4K 2×2 Video-Wall';
    updateProjectorSyncUI();
  }

  function updateProjectorSyncUI() {
    el.projectorLaunchButtons.querySelectorAll('.proj-launch-btn').forEach(btn => {
      const id = parseInt(btn.dataset.id, 10);
      const synced = connectedProjectors.has(id);
      btn.classList.toggle('synced', synced);
      const dot = btn.querySelector('.status-dot');
      if (dot) dot.classList.toggle('live', synced);
    });

    const totalSynced = connectedProjectors.size + (wallWindowConnected ? 1 : 0);
    if (wallWindowConnected) {
      el.projSyncBadge.textContent = `4K WALL (${wallWindowLayout.toUpperCase()}) SYNCED`;
      el.projSyncBadge.style.color = '#10B981';
    } else if (connectedProjectors.size > 0) {
      const ids = Array.from(connectedProjectors).sort().map(i => `P${i}`).join('+');
      el.projSyncBadge.textContent = `HDMI SYNCED: ${ids}`;
      el.projSyncBadge.style.color = '#10B981';
    } else {
      el.projSyncBadge.textContent = totalSynced ? 'SYNCED' : 'LOCAL PREVIEW';
      el.projSyncBadge.style.color = '#22D3EE';
    }
  }

  el.openWallBtn.addEventListener('click', () => {
    const layout = projectorCount <= 2 ? '2x1' : '2x2';
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'projector');
    url.searchParams.set('layout', layout);
    url.searchParams.delete('id');
    window.open(url.toString(), 'lumamap-wall', 'width=1600,height=900,menubar=no,toolbar=no');
  });

  el.projectorCountSelect.addEventListener('change', () => {
    projectorCount = parseInt(el.projectorCountSelect.value, 10);
    simulator.setProjectorCount(projectorCount);
    visuals.setProjectorCount(projectorCount);
    currentRig = null;
    visuals.setRig(null);
    rebuildProjectorControls();
    if (cameraMode === 'simulator') {
      runMultiProjectorScan();
    }
  });

  el.edgeBlendToggle.addEventListener('change', () => {
    visuals.state.edgeBlend = el.edgeBlendToggle.checked;
  });

  el.inspectProjectorSelect.addEventListener('change', () => {
    const v = el.inspectProjectorSelect.value;
    el.projPreviewLabel.textContent = v === 'all' ? 'HDMI OUTPUTS (ALL TILED)' : `HDMI OUTPUT — PROJECTOR P${v}`;
  });

  el.maskProjectorSelect.addEventListener('change', () => {
    el.maskEditorLabel.textContent = `PROJECTOR P${el.maskProjectorSelect.value} MASK EDITOR (PAINT KEEP-OUT ZONES)`;
    renderMaskEditor();
  });

  rebuildProjectorControls();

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
    el.presetGrid.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('selected', b.dataset.id === id));
    if (el.monolithCueBlock) {
      el.monolithCueBlock.style.display = id === 'stone_monolith' ? 'flex' : 'none';
    }
  }

  function triggerMonolithAct(actId) {
    visuals.monolith.setAct(actId);
    if (visuals.state.visualId !== 'stone_monolith') selectVisual('stone_monolith');
    syncMonolithActButtons();
  }

  function syncMonolithActButtons() {
    if (!el.monolithActButtons) return;
    el.monolithActButtons.querySelectorAll('button').forEach(b => {
      b.classList.toggle('selected', b.dataset.act === visuals.monolith.act);
    });
  }

  if (el.monolithActButtons) {
    el.monolithActButtons.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => triggerMonolithAct(btn.dataset.act));
    });
  }
  el.monolithAutoToggle?.addEventListener('change', () => {
    visuals.monolith.autoStory = el.monolithAutoToggle.checked;
  });
  el.sliderCornerX?.addEventListener('input', () => {
    visuals.monolith.cornerX = parseInt(el.sliderCornerX.value, 10) / 100;
    el.valCornerX.textContent = `${el.sliderCornerX.value}%`;
  });
  el.sliderCubeTopY?.addEventListener('input', () => {
    visuals.monolith.cubeTopY = parseInt(el.sliderCubeTopY.value, 10) / 100;
    el.valCubeTopY.textContent = `${el.sliderCubeTopY.value}%`;
  });
  el.sliderCrackOpen?.addEventListener('input', () => {
    visuals.monolith.crackOpenness = parseInt(el.sliderCrackOpen.value, 10) / 100;
    el.valCrackOpen.textContent = `${el.sliderCrackOpen.value}%`;
  });

  function selectPalette(id) {
    visuals.state.paletteId = id;
    el.paletteGrid.querySelectorAll('.palette-btn').forEach(b => b.classList.toggle('selected', b.dataset.id === id));
  }

  buildPresetButtons();
  buildPaletteButtons();
  el.roomPreviewLabel.textContent = 'WAREHOUSE CUBE-IN-A-CUBE (GOPRO VIEW)';

  /* ---- Tabs ---- */
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-pane').forEach(p => {
        p.style.display = p.id === `tab-${activeTab}` ? 'block' : 'none';
      });
      if (activeTab === 'surfaces') renderMaskEditor();
      if (activeTab === 'camera' && currentRig) renderOverlapHeatmap(currentRig);
    });
  });

  /* ---- Camera Source & Simulator Venue Switcher ---- */
  el.cameraSourceSelect.addEventListener('change', async () => {
    const val = el.cameraSourceSelect.value;
    if (val === 'webcam') {
      await startWebcam();
    } else {
      stopWebcam();
      cameraMode = 'simulator';
      el.webcamDeviceSelect.style.display = 'none';
      const scene = val === 'sim_stage' ? 'rave_stage' : 'warehouse_cube';
      simulator.setSceneType(scene);
      el.roomPreviewLabel.textContent = scene === 'warehouse_cube'
        ? 'WAREHOUSE CUBE-IN-A-CUBE (GOPRO VIEW)'
        : '3D RAVE STAGE (GOPRO VIEW)';
      runMultiProjectorScan();
    }
  });

  el.webcamDeviceSelect.addEventListener('change', async () => {
    if (cameraMode === 'webcam') await startWebcam(el.webcamDeviceSelect.value);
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

  /* ---- Sequential Multi-Projector Gray-Code Auto-Scan ---- */
  el.scanSpaceBtn.addEventListener('click', () => runMultiProjectorScan());

  async function runMultiProjectorScan() {
    if (isScanning) return;
    isScanning = true;
    el.scanSpaceBtn.disabled = true;
    el.scanOverlayLive.classList.add('active');

    const bitsX = 7;
    const bitsY = 6;
    const sequence = buildScanSequence(bitsX, bitsY);
    const holdMs = cameraMode === 'simulator' ? 28 : parseInt(el.scanSpeedSelect.value, 10);
    const contrastThreshold = parseInt(el.contrastThreshSlider.value, 10);
    const totalSteps = sequence.length * projectorCount;

    const decodedMaps = [];
    let stepDone = 0;

    for (let pId = 1; pId <= projectorCount; pId++) {
      el.scanOverlayTitle.textContent = `Scanning Projector P${pId} of ${projectorCount} (Others Blacked Out)...`;
      const capturedFrames = [];

      for (let i = 0; i < sequence.length; i++) {
        const pattern = sequence[i];
        stepDone++;
        const pct = Math.round((stepDone / totalSteps) * 100);
        el.scanProgressFill.style.width = `${pct}%`;
        el.scanOverlayStep.textContent = `P${pId} — Pattern ${i + 1}/${sequence.length}: ${pattern.label}`;

        drawPattern(scanPatternCtx, scanPatternCanvas.width, scanPatternCanvas.height, pattern, bitsX, bitsY);

        // Preview active pattern on tiled projector preview
        const simCanvases = [];
        for (let k = 1; k <= projectorCount; k++) {
          simCanvases.push(k === pId ? scanPatternCanvas : blankCanvas);
        }
        const wallPreview = visuals.composeVideoWall(simCanvases, 'auto', true);
        projPrevCtx.drawImage(wallPreview, 0, 0, el.projectorPreviewCanvas.width, el.projectorPreviewCanvas.height);

        // Broadcast scan pattern to live HDMI projector windows / 4K video-wall
        if (channel && (connectedProjectors.has(pId) || wallWindowConnected)) {
          const seqId = stepDone;
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, 130);
            pendingPatternAck = (ackId) => {
              if (ackId === seqId) {
                clearTimeout(timer);
                pendingPatternAck = null;
                resolve();
              }
            };
            channel.postMessage({ type: 'scan-pattern', targetProjector: pId, pattern, bitsX, bitsY, seqId });
          });
        }

        await sleep(holdMs);

        // Capture single-GoPro camera frame
        let imgData;
        if (cameraMode === 'simulator') {
          const sim = simulator.renderCameraView(simCanvases, true);
          imgData = sim.imageData;
          roomCtx.drawImage(sim.canvas, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
        } else {
          camCaptureCtx.drawImage(el.webcamVideo, 0, 0, camCaptureCanvas.width, camCaptureCanvas.height);
          imgData = camCaptureCtx.getImageData(0, 0, camCaptureCanvas.width, camCaptureCanvas.height);
          roomCtx.drawImage(camCaptureCanvas, 0, 0, el.roomPreviewCanvas.width, el.roomPreviewCanvas.height);
        }

        capturedFrames.push({ pattern, luma: extractLuma(imgData) });
      }

      const mapP = decodeStructuredLight({
        frames: capturedFrames,
        camW: camCaptureCanvas.width,
        camH: camCaptureCanvas.height,
        bitsX,
        bitsY,
        projMapW: 320,
        projMapH: 180,
        contrastThreshold,
        projectorId: pId
      });
      decodedMaps.push(mapP);
    }

    el.scanOverlayTitle.textContent = 'Merging Multi-Projector Space & Computing Edge-Blending...';
    el.scanOverlayStep.textContent = 'Calculating gamma-corrected overlap feathering across projectors';
    await sleep(40);

    currentRig = buildMultiProjectorRig(decodedMaps, { edgeBlendEnabled: true, blendGamma: 2.1 });
    visuals.setRig(currentRig);
    renderOverlapHeatmap(currentRig);
    renderSurfacesList();
    renderMaskEditor();

    el.scanStatusDot.classList.add('live');
    el.scanStatusText.textContent = `${currentRig.projectorCount}P Mapped • ${currentRig.totalCoveragePct}% Room (${currentRig.overlapPct}% Blend)`;
    el.coverageBadge.textContent = `${currentRig.totalCoveragePct}% COVERAGE • ${currentRig.overlapPct}% OVERLAP`;
    el.liveTipText.innerHTML = projectorCount > 1
      ? `Mapped <strong>${projectorCount} projectors</strong> across <strong>${currentRig.totalCoveragePct}%</strong> of the room (${currentRig.overlapPct}% overlap auto-blended). Toggle <strong>Auto Edge-Blend</strong> above to see the seam feathering live!`
      : `Mapped <strong>1 projector</strong> (${currentRig.surfaces.length} zones). Switch to 2–4 projectors above anytime to test multi-projector blending.`;

    el.scanOverlayLive.classList.remove('active');
    el.scanSpaceBtn.disabled = false;
    isScanning = false;
  }

  /* ---- Render Multi-Projector Coverage & Overlap Heatmap ---- */
  function renderOverlapHeatmap(rig) {
    const w = rig.camW;
    const h = rig.camH;
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(w, h);
    const d = img.data;

    const pCols = [
      [34, 211, 238],  // P1 Cyan
      [245, 158, 11],  // P2 Amber
      [16, 185, 129],  // P3 Emerald
      [244, 63, 94]    // P4 Rose
    ];

    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const cnt = rig.camOverlapCount[i];
      const edge = rig.camCombinedEdges[i];
      if (cnt === 0) {
        const bg = rig.camCombinedLuma[i] * 0.22;
        d[p] = bg; d[p + 1] = bg; d[p + 2] = bg; d[p + 3] = 255;
      } else if (cnt > 1) {
        // Overlap seam highlighted bright crisp white/ice so you can immediately verify auto-blend zone
        d[p] = Math.min(255, 225 + edge * 0.3);
        d[p + 1] = Math.min(255, 240 + edge * 0.2);
        d[p + 2] = 255;
        d[p + 3] = 255;
      } else {
        let col = pCols[0];
        for (let k = 0; k < rig.projectors.length; k++) {
          if (rig.projectors[k].camValid[i]) { col = pCols[k % pCols.length]; break; }
        }
        d[p] = Math.min(255, col[0] * 0.72 + edge * 0.55);
        d[p + 1] = Math.min(255, col[1] * 0.72 + edge * 0.55);
        d[p + 2] = Math.min(255, col[2] * 0.72 + edge * 0.55);
        d[p + 3] = 255;
      }
    }
    tctx.putImageData(img, 0, 0);
    uvCtx.drawImage(tmp, 0, 0, el.uvHeatmapCanvas.width, el.uvHeatmapCanvas.height);
  }

  /* ---- Surfaces List & Per-Projector Keep-Out Mask Editor ---- */
  function renderSurfacesList() {
    if (!currentRig || currentRig.surfaces.length === 0) {
      el.surfacesList.innerHTML = '<div class="hint-text">No distinct surfaces detected yet.</div>';
      return;
    }

    el.surfacesList.innerHTML = '';
    for (const s of currentRig.surfaces) {
      const card = document.createElement('div');
      card.className = 'surface-card' + (s.enabled ? '' : ' disabled');
      card.innerHTML = `
        <div class="surface-card-top">
          <span class="surface-name">P${s.projectorId} • ${s.name}</span>
          <span class="surface-role">${s.role}</span>
        </div>
        <div class="hint-text">${s.enabled ? 'Active — Click to mute' : 'Muted — Click to enable'}</div>
      `;
      card.addEventListener('click', () => {
        s.enabled = !s.enabled;
        renderSurfacesList();
        renderMaskEditor();
      });
      el.surfacesList.appendChild(card);
    }
  }

  function getSelectedMaskMap() {
    if (!currentRig) return null;
    const idx = Math.max(0, parseInt(el.maskProjectorSelect.value, 10) - 1);
    return currentRig.projectors[idx] || currentRig.projectors[0];
  }

  function renderMaskEditor() {
    const w = el.maskEditorCanvas.width;
    const h = el.maskEditorCanvas.height;
    maskEdCtx.fillStyle = '#07090D';
    maskEdCtx.fillRect(0, 0, w, h);

    const pMap = getSelectedMaskMap();
    if (!pMap) {
      maskEdCtx.fillStyle = '#8B98AB';
      maskEdCtx.font = '14px system-ui, sans-serif';
      maskEdCtx.textAlign = 'center';
      maskEdCtx.fillText('Run Scan All Projectors first to inspect & paint projector keep-out masks.', w / 2, h / 2);
      return;
    }

    const mw = pMap.projMapW;
    const mh = pMap.projMapH;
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
    const enabledMap = new Map(pMap.surfaces.map(s => [s.id, s.enabled]));

    for (let i = 0, p = 0; i < mw * mh; i++, p += 4) {
      if (pMap.projMask[i]) {
        d[p] = 220; d[p + 1] = 38; d[p + 2] = 38; d[p + 3] = 225;
        continue;
      }
      if (!pMap.projValid[i]) {
        d[p] = 10; d[p + 1] = 13; d[p + 2] = 18; d[p + 3] = 255;
        continue;
      }
      const sid = pMap.projSurface[i];
      const edge = pMap.projEdge[i];
      const blend = pMap.projBlend[i] / 255;
      const enabled = sid === 0 ? true : enabledMap.get(sid);
      const col = sid > 0 ? paletteColors[(sid - 1) % paletteColors.length] : [80, 95, 115];
      const mul = (enabled ? 0.52 : 0.14) * (0.45 + blend * 0.55);
      d[p] = Math.min(255, col[0] * mul + edge * 0.65);
      d[p + 1] = Math.min(255, col[1] * mul + edge * 0.65);
      d[p + 2] = Math.min(255, col[2] * mul + edge * 0.65);
      d[p + 3] = 255;
    }

    tctx.putImageData(img, 0, 0);
    maskEdCtx.drawImage(tmp, 0, 0, w, h);
  }

  function paintMaskAtEvent(e) {
    const pMap = getSelectedMaskMap();
    if (!pMap) return;
    const rect = el.maskEditorCanvas.getBoundingClientRect();
    const cx = Math.floor(((e.clientX - rect.left) / rect.width) * pMap.projMapW);
    const cy = Math.floor(((e.clientY - rect.top) / rect.height) * pMap.projMapH);
    const r = parseInt(el.brushSizeSlider.value, 10);
    const val = brushMode === 'mask' ? 1 : 0;

    for (let dy = -r; dy <= r; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= pMap.projMapH) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const px = cx + dx;
        if (px < 0 || px >= pMap.projMapW) continue;
        pMap.projMask[py * pMap.projMapW + px] = val;
      }
    }
    renderMaskEditor();
  }

  el.maskEditorCanvas.addEventListener('pointerdown', (e) => {
    isPainting = true;
    el.maskEditorCanvas.setPointerCapture(e.pointerId);
    paintMaskAtEvent(e);
  });
  el.maskEditorCanvas.addEventListener('pointermove', (e) => { if (isPainting) paintMaskAtEvent(e); });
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
    const pMap = getSelectedMaskMap();
    if (!pMap) return;
    pMap.projMask.fill(0);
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

  /* ---- Recommender, Sliders, Blackout & Export ---- */
  el.autoPilotToggle.addEventListener('change', () => { autoPilot = el.autoPilotToggle.checked; });
  el.applyRecBtn.addEventListener('click', () => {
    if (!audio.recommendation) return;
    selectVisual(audio.recommendation.visualId);
    selectPalette(audio.recommendation.paletteId);
  });

  el.shimmerBtn?.addEventListener('click', () => toggleShimmer());
  function toggleShimmer() {
    visuals.state.shimmer = !visuals.state.shimmer;
    el.shimmerBtn?.classList.toggle('btn-active', visuals.state.shimmer);
    if (el.shimmerBtn) el.shimmerBtn.textContent = visuals.state.shimmer ? 'SHIMMER ON' : 'SHIMMER (Z)';
  }

  el.shudderBtn?.addEventListener('click', () => toggleShudder());
  function toggleShudder() {
    visuals.state.shudder = !visuals.state.shudder;
    el.shudderBtn?.classList.toggle('btn-amber', visuals.state.shudder);
    if (el.shudderBtn) el.shudderBtn.textContent = visuals.state.shudder ? 'SHUDDER ON' : 'SHUDDER (X)';
  }

  el.freezeBtn?.addEventListener('click', () => toggleFreeze());
  function toggleFreeze() {
    visuals.state.freeze = !visuals.state.freeze;
    if (!visuals.state.freeze) visuals.hasFrozenFrame = false;
    el.freezeBtn?.classList.toggle('btn-primary', visuals.state.freeze);
    if (el.freezeBtn) el.freezeBtn.textContent = visuals.state.freeze ? 'FROZEN' : 'FREEZE (C)';
  }

  el.fireBtn?.addEventListener('click', () => toggleFire());
  function toggleFire() {
    visuals.state.fire = !visuals.state.fire;
    el.fireBtn?.classList.toggle('btn-amber', visuals.state.fire);
    if (el.fireBtn) el.fireBtn.textContent = visuals.state.fire ? 'FIRE ON' : 'FIRE (V)';
  }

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

  const getExportIdx = () => {
    const v = el.inspectProjectorSelect.value;
    return v === 'all' ? 0 : Math.max(0, parseInt(v, 10) - 1);
  };
  el.exportEdgesBtn.addEventListener('click', () => {
    const idx = getExportIdx();
    downloadPng(visuals.exportMaskDataUrl('edges', idx), `lumamap-P${idx + 1}-edges-1080p.png`);
  });
  el.exportSurfacesBtn.addEventListener('click', () => {
    const idx = getExportIdx();
    downloadPng(visuals.exportMaskDataUrl('surfaces', idx), `lumamap-P${idx + 1}-mask-1080p.png`);
  });
  el.exportBlendBtn.addEventListener('click', () => {
    const idx = getExportIdx();
    downloadPng(visuals.exportMaskDataUrl('blend', idx), `lumamap-P${idx + 1}-edgeblend-1080p.png`);
  });

  function downloadPng(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
  }

  /* ---- VJ Keyboard Shortcuts ---- */
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      toggleBlackout();
    } else if (e.key === 'z' || e.key === 'Z') {
      toggleShimmer();
    } else if (e.key === 'x' || e.key === 'X') {
      toggleShudder();
    } else if (e.key === 'c' || e.key === 'C') {
      toggleFreeze();
    } else if (e.key === 'v' || e.key === 'V') {
      toggleFire();
    } else if (e.key === 's' || e.key === 'S') {
      runMultiProjectorScan();
    } else if (e.key === 'q' || e.key === 'Q') {
      triggerMonolithAct('space');
    } else if (e.key === 'w' || e.key === 'W') {
      triggerMonolithAct('reentry');
    } else if (e.key === 'e' || e.key === 'E') {
      triggerMonolithAct('impact');
    } else if (e.key === 'r' || e.key === 'R') {
      triggerMonolithAct('cracked');
    } else if (e.key >= '1' && e.key <= '9') {
      const preset = VISUAL_PRESETS[parseInt(e.key, 10) - 1];
      if (preset) selectVisual(preset.id);
    }
  });

  /* ---- Main 60 FPS Render & Multi-Window Broadcast Loop ---- */
  let lastSyncedAct = '';
  function tick(now) {
    requestAnimationFrame(tick);

    const snap = audio.update(now);
    el.bpmReadout.textContent = `${snap.bpm} BPM`;
    el.beatDot.style.transform = `scale(${1 + snap.beatPulse * 0.7})`;
    el.meterBass.style.width = `${Math.round(snap.bass * 100)}%`;
    el.meterMid.style.width = `${Math.round(snap.mid * 100)}%`;
    el.meterHigh.style.width = `${Math.round(snap.high * 100)}%`;
    drawSpectrum(specCtx, el.spectrumCanvas.width, el.spectrumCanvas.height, snap);

    if (visuals.monolith.act !== lastSyncedAct) {
      lastSyncedAct = visuals.monolith.act;
      syncMonolithActButtons();
    }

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

    // Render all active projectors (`P1..Pn`) in unified room coordinates!
    const outputs = visuals.renderAll(now, snap);

    // Draw local inspector preview (All tiled OR specific P1..P4)
    const inspectVal = el.inspectProjectorSelect.value;
    if (inspectVal === 'all') {
      const tiled = visuals.composeVideoWall(outputs, 'auto', projectorCount > 1);
      projPrevCtx.drawImage(tiled, 0, 0, el.projectorPreviewCanvas.width, el.projectorPreviewCanvas.height);
    } else {
      const idx = Math.min(outputs.length - 1, Math.max(0, parseInt(inspectVal, 10) - 1));
      projPrevCtx.drawImage(outputs[idx], 0, 0, el.projectorPreviewCanvas.width, el.projectorPreviewCanvas.height);
    }

    // Stream frames to open HDMI windows &/or 4K Video-Wall window (~40-50fps ImageBitmap transfer)
    if (channel && (connectedProjectors.size > 0 || wallWindowConnected) && now - lastBroadcastMs > 22 && typeof createImageBitmap === 'function') {
      lastBroadcastMs = now;
      for (const pid of connectedProjectors) {
        const c = outputs[pid - 1];
        if (!c) continue;
        createImageBitmap(c).then((bitmap) => {
          channel.postMessage({ type: 'frame-projector', projectorId: pid, bitmap }, [bitmap]);
        }).catch(() => {});
      }
      if (wallWindowConnected) {
        const wallC = visuals.composeVideoWall(outputs, wallWindowLayout, false);
        createImageBitmap(wallC).then((bitmap) => {
          channel.postMessage({ type: 'frame-wall', bitmap }, [bitmap]);
        }).catch(() => {});
      }
    }

    // Update live 3D Stage / GoPro Camera view
    if (cameraMode === 'simulator') {
      const sim = simulator.renderCameraView(outputs, false);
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

  setTimeout(() => {
    if (!currentRig && cameraMode === 'simulator') {
      runMultiProjectorScan();
    }
  }, 450);
}

function drawSpectrum(ctx, w, h, snap) {
  ctx.fillStyle = '#0f1218';
  ctx.fillRect(0, 0, w, h);
  const bars = 40, gap = 2, bw = (w - gap * (bars - 1)) / bars;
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

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
