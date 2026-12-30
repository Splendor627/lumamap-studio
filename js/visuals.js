/**
 * LumaMap — 60 FPS Mapped Rave Visual Engine
 * Renders 8 music-reactive visualizers directly onto the scanned projector-space
 * surfaces and architectural edges, with custom MP4 video loop support and mask export.
 */

export const PALETTES = {
  cyber_ice: {
    id: 'cyber_ice',
    name: 'Cyber Ice',
    primary: [0, 240, 255],
    secondary: [0, 110, 255],
    accent: [230, 252, 255],
    hex: ['#00F0FF', '#006EFF', '#E6FCFF']
  },
  acid_lime: {
    id: 'acid_lime',
    name: 'Acid Lime',
    primary: [184, 255, 0],
    secondary: [0, 224, 118],
    accent: [245, 255, 214],
    hex: ['#B8FF00', '#00E076', '#F5FFD6']
  },
  solar_amber: {
    id: 'solar_amber',
    name: 'Solar Amber',
    primary: [255, 179, 0],
    secondary: [255, 77, 0],
    accent: [255, 243, 210],
    hex: ['#FFB300', '#FF4D00', '#FFF3D2']
  },
  thermal_red: {
    id: 'thermal_red',
    name: 'Thermal Red',
    primary: [255, 30, 56],
    secondary: [255, 106, 0],
    accent: [255, 232, 236],
    hex: ['#FF1E38', '#FF6A00', '#FFE8EC']
  },
  uv_cyan: {
    id: 'uv_cyan',
    name: 'Cobalt Aqua',
    primary: [0, 255, 204],
    secondary: [0, 85, 255],
    accent: [224, 247, 255],
    hex: ['#00FFCC', '#0055FF', '#E0F7FF']
  },
  mono_strobe: {
    id: 'mono_strobe',
    name: 'Mono White',
    primary: [255, 255, 255],
    secondary: [148, 163, 184],
    accent: [255, 255, 255],
    hex: ['#FFFFFF', '#94A3B8', '#FFFFFF']
  }
};

export const VISUAL_PRESETS = [
  { id: 'neon_edges', name: 'Neon Edge Tracer', tag: 'Geometry', desc: 'Laser-sharp pulses racing along every detected room edge' },
  { id: 'wireframe_scan', name: 'LiDAR Cyber Scan', tag: '3D Sweep', desc: 'Radar scanlines sweeping across physical corners & depth planes' },
  { id: 'bass_panels', name: 'Bass Zone Panels', tag: 'Multi-Zone', desc: 'Independent surface lighting driven by bass, mids & highs' },
  { id: 'liquid_aurora', name: 'Liquid Plasma', tag: 'Organic', desc: 'MilkDrop-inspired fluid ribbons locked inside mapped walls' },
  { id: 'hyper_tunnel', name: 'Hyper Tunnel', tag: 'Depth', desc: 'Optical-illusion geometric rings pulsing from room center' },
  { id: 'strobe_matrix', name: 'Strobe Matrix', tag: 'Peak BPM', desc: 'Crisp beat-synced architectural blocks & drop bursts' },
  { id: 'laser_sheets', name: 'Laser Sheet Fans', tag: 'Beams', desc: 'Projector-safe sweeping virtual laser fans & liquid sky' },
  { id: 'custom_video', name: 'Custom Video Loop', tag: 'MP4 / WebM', desc: 'Map your own video clips directly onto scanned surfaces' }
];

function rgb(c, a = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

export class VisualEngine {
  constructor(width = 960, height = 540) {
    this.width = width;
    this.height = height;

    this.outCanvas = document.createElement('canvas');
    this.outCanvas.width = width;
    this.outCanvas.height = height;
    this.ctx = this.outCanvas.getContext('2d');

    // Scratch layer for masked rendering
    this.layerCanvas = document.createElement('canvas');
    this.layerCanvas.width = width;
    this.layerCanvas.height = height;
    this.layerCtx = this.layerCanvas.getContext('2d');

    this.edgeLayerCanvas = document.createElement('canvas');
    this.edgeLayerCanvas.width = width;
    this.edgeLayerCanvas.height = height;
    this.edgeLayerCtx = this.edgeLayerCanvas.getContext('2d');

    // Pre-cached projector-space masks
    this.map = null;
    this.activeMaskCanvas = null;
    this.edgeMaskCanvas = null;
    this.surfaceMasks = new Map(); // surfaceId -> canvas

    // Custom user video element
    this.videoEl = null;
    this.videoReady = false;

    // Live control state
    this.state = {
      visualId: 'neon_edges',
      paletteId: 'cyber_ice',
      brightness: 1.0,
      edgeIntensity: 0.9,
      reactivity: 1.0,
      speed: 1.0,
      blackout: false,
      showCalibrationGrid: false
    };

    this.phase = 0;
    this.lastTime = performance.now();
  }

  setMap(mapData) {
    this.map = mapData;
    this.rebuildMasks();
  }

  rebuildMasks() {
    if (!this.map) {
      this.activeMaskCanvas = null;
      this.edgeMaskCanvas = null;
      this.surfaceMasks.clear();
      return;
    }

    const { projMapW: w, projMapH: h, projValid, projSurface, projEdge, projMask, surfaces } = this.map;
    const enabledSet = new Set(surfaces.filter(s => s.enabled).map(s => s.id));

    // Active room mask canvas
    const actC = document.createElement('canvas');
    actC.width = w;
    actC.height = h;
    const actCtx = actC.getContext('2d');
    const actImg = actCtx.createImageData(w, h);

    // Edge mask canvas
    const edgeC = document.createElement('canvas');
    edgeC.width = w;
    edgeC.height = h;
    const edgeCtx = edgeC.getContext('2d');
    const edgeImg = edgeCtx.createImageData(w, h);

    // Individual surface mask imageData buffers
    this.surfaceMasks.clear();
    const surfBuffers = new Map();
    for (const s of surfaces) {
      if (!s.enabled) continue;
      const sc = document.createElement('canvas');
      sc.width = w;
      sc.height = h;
      const sctx = sc.getContext('2d');
      surfBuffers.set(s.id, { canvas: sc, ctx: sctx, img: sctx.createImageData(w, h) });
    }

    const len = w * h;
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      if (!projValid[i] || projMask[i]) continue;
      const sid = projSurface[i];
      const isSurfaceEnabled = sid === 0 ? true : enabledSet.has(sid);
      if (!isSurfaceEnabled) continue;

      actImg.data[p] = 255;
      actImg.data[p + 1] = 255;
      actImg.data[p + 2] = 255;
      actImg.data[p + 3] = 255;

      const ev = projEdge[i];
      if (ev > 20) {
        edgeImg.data[p] = 255;
        edgeImg.data[p + 1] = 255;
        edgeImg.data[p + 2] = 255;
        edgeImg.data[p + 3] = ev;
      }

      if (sid > 0 && surfBuffers.has(sid)) {
        const sd = surfBuffers.get(sid).img.data;
        sd[p] = 255;
        sd[p + 1] = 255;
        sd[p + 2] = 255;
        sd[p + 3] = 255;
      }
    }

    actCtx.putImageData(actImg, 0, 0);
    edgeCtx.putImageData(edgeImg, 0, 0);
    this.activeMaskCanvas = actC;
    this.edgeMaskCanvas = edgeC;

    for (const [id, entry] of surfBuffers.entries()) {
      entry.ctx.putImageData(entry.img, 0, 0);
      this.surfaceMasks.set(id, entry.canvas);
    }
  }

  loadVideoFile(file) {
    if (!this.videoEl) {
      this.videoEl = document.createElement('video');
      this.videoEl.loop = true;
      this.videoEl.muted = true;
      this.videoEl.playsInline = true;
    }
    this.videoReady = false;
    this.videoEl.src = URL.createObjectURL(file);
    this.videoEl.onloadeddata = () => {
      this.videoReady = true;
      this.videoEl.play();
    };
  }

  render(nowMs, audio) {
    const dt = Math.min(0.05, (nowMs - this.lastTime) * 0.001);
    this.lastTime = nowMs;

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (this.state.blackout) {
      return this.outCanvas;
    }

    if (this.state.showCalibrationGrid) {
      this._renderAlignmentGrid(ctx, w, h);
      return this.outCanvas;
    }

    const pal = PALETTES[this.state.paletteId] || PALETTES.cyber_ice;
    const react = this.state.reactivity;
    const bass = Math.min(1, audio.bass * react);
    const mid = Math.min(1, audio.mid * react);
    const high = Math.min(1, audio.high * react);
    const beat = Math.min(1, audio.beatPulse * react);
    const drop = Math.min(1, audio.dropFlash * react);

    this.phase += dt * this.state.speed * (0.85 + bass * 1.4);
    const t = this.phase;

    // Render base visual into scratch layerCanvas
    const lctx = this.layerCtx;
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.fillStyle = '#000000';
    lctx.fillRect(0, 0, w, h);

    switch (this.state.visualId) {
      case 'neon_edges':
        this._drawNeonEdgesBase(lctx, w, h, t, pal, bass, mid, high, beat);
        break;
      case 'wireframe_scan':
        this._drawWireframeScan(lctx, w, h, t, pal, bass, mid, high, beat);
        break;
      case 'bass_panels':
        this._drawBassPanels(lctx, w, h, t, pal, bass, mid, high, beat, drop);
        break;
      case 'liquid_aurora':
        this._drawLiquidAurora(lctx, w, h, t, pal, bass, mid, high, beat);
        break;
      case 'hyper_tunnel':
        this._drawHyperTunnel(lctx, w, h, t, pal, bass, mid, high, beat);
        break;
      case 'strobe_matrix':
        this._drawStrobeMatrix(lctx, w, h, t, pal, bass, mid, high, beat, drop, audio.beatCount);
        break;
      case 'laser_sheets':
        this._drawLaserSheets(lctx, w, h, t, pal, bass, mid, high, beat);
        break;
      case 'custom_video':
        this._drawCustomVideo(lctx, w, h, t, pal, bass, beat);
        break;
      default:
        this._drawNeonEdgesBase(lctx, w, h, t, pal, bass, mid, high, beat);
    }

    // Apply scanned room surface mask so visuals stay strictly inside scanned geometry!
    if (this.activeMaskCanvas) {
      lctx.globalCompositeOperation = 'destination-in';
      lctx.drawImage(this.activeMaskCanvas, 0, 0, w, h);
      lctx.globalCompositeOperation = 'source-over';
    }

    // Composite masked visual layer onto projector output with master brightness
    ctx.globalAlpha = this.state.brightness;
    ctx.drawImage(this.layerCanvas, 0, 0);

    // Overlay razor-sharp architectural edge highlights driven by audio!
    if (this.edgeMaskCanvas && this.state.edgeIntensity > 0.02) {
      const ectx = this.edgeLayerCtx;
      ectx.globalCompositeOperation = 'source-over';
      ectx.clearRect(0, 0, w, h);

      // Animated gradient sweep traveling across the room's detected physical edges
      const grad = ectx.createLinearGradient(
        w * (0.5 + Math.cos(t * 1.1) * 0.6),
        h * (0.5 + Math.sin(t * 0.9) * 0.6),
        w * (0.5 - Math.cos(t * 1.1) * 0.6),
        h * (0.5 - Math.sin(t * 0.9) * 0.6)
      );
      grad.addColorStop(0, rgb(pal.primary, 1));
      grad.addColorStop(0.5, rgb(pal.accent, 0.95));
      grad.addColorStop(1, rgb(pal.secondary, 1));

      ectx.fillStyle = grad;
      ectx.fillRect(0, 0, w, h);

      // Traveling energy ring across the edges on beat
      if (this.state.visualId === 'neon_edges' || beat > 0.15) {
        const pulseR = ((t * 0.65) % 1.2) * Math.max(w, h) * 0.75;
        ectx.strokeStyle = rgb(pal.accent, 0.85);
        ectx.lineWidth = 40 + bass * 60;
        ectx.beginPath();
        ectx.arc(w * 0.5, h * 0.55, pulseR, 0, Math.PI * 2);
        ectx.stroke();
      }

      ectx.globalCompositeOperation = 'destination-in';
      ectx.drawImage(this.edgeMaskCanvas, 0, 0, w, h);
      ectx.globalCompositeOperation = 'source-over';

      const edgeBoost = this.state.visualId === 'neon_edges' ? 1.0 : 0.72;
      const edgeAlpha = Math.min(1, this.state.edgeIntensity * edgeBoost * (0.55 + beat * 0.45 + high * 0.35) * this.state.brightness);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = edgeAlpha;
      ctx.drawImage(this.edgeLayerCanvas, 0, 0);
      if (beat > 0.35 || this.state.visualId === 'neon_edges') {
        // Second additive pass for punchy real-world projector glow
        ctx.globalAlpha = edgeAlpha * 0.55;
        ctx.drawImage(this.edgeLayerCanvas, 0, 0);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.globalAlpha = 1;
    return this.outCanvas;
  }

  _renderAlignmentGrid(ctx, w, h) {
    ctx.fillStyle = '#07090D';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(w / 2 - 40, h / 2); ctx.lineTo(w / 2 + 40, h / 2);
    ctx.moveTo(w / 2, h / 2 - 40); ctx.lineTo(w / 2, h / 2 + 40);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LUMAMAP PROJECTOR ALIGNMENT', w / 2, h / 2 - 60);
  }

  // 1. Neon Edge Tracer
  _drawNeonEdgesBase(ctx, w, h, t, pal, bass, mid, high, beat) {
    // Subtle dark-ambient interior fill pulsing gently behind the blazing edges
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.52, 20, w * 0.5, h * 0.52, w * 0.65);
    grad.addColorStop(0, rgb(pal.primary, 0.22 + beat * 0.25));
    grad.addColorStop(0.55, rgb(pal.secondary, 0.14 + mid * 0.18));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Expanding beat shockwave rings
    for (let k = 0; k < 3; k++) {
      const p = (t * 0.45 + k / 3) % 1;
      const r = p * w * 0.62;
      ctx.strokeStyle = rgb(k % 2 === 0 ? pal.primary : pal.accent, (1 - p) * (0.45 + beat * 0.5));
      ctx.lineWidth = 2 + bass * 8;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.54, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 2. LiDAR Cyber Scan
  _drawWireframeScan(ctx, w, h, t, pal, bass, mid, high, beat) {
    // Fine architectural grid warped to surfaces
    ctx.strokeStyle = rgb(pal.secondary, 0.22 + mid * 0.22);
    ctx.lineWidth = 1.2;
    const spacing = 28;
    const offset = (t * 36) % spacing;
    for (let x = offset; x < w; x += spacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = offset; y < h; y += spacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Horizontal LiDAR beam sweep
    const scanY = ((Math.sin(t * 1.15) * 0.5 + 0.5) * h);
    const hGrad = ctx.createLinearGradient(0, scanY - 70, 0, scanY + 70);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.5, rgb(pal.primary, 0.72 + beat * 0.28));
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, scanY - 70, w, 140);
    ctx.fillStyle = rgb(pal.accent, 0.95);
    ctx.fillRect(0, scanY - 2, w, 4);

    // Vertical secondary radar bar
    const scanX = ((t * 0.28) % 1) * w;
    const vGrad = ctx.createLinearGradient(scanX - 50, 0, scanX + 50, 0);
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(0.5, rgb(pal.secondary, 0.55 + high * 0.4));
    vGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(scanX - 50, 0, 100, h);
  }

  // 3. Bass Zone Panels (Independent per-surface frequency illumination!)
  _drawBassPanels(ctx, w, h, t, pal, bass, mid, high, beat, drop) {
    if (!this.map || this.surfaceMasks.size === 0) {
      // Fallback when unmapped
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, rgb(pal.primary, 0.4 + bass * 0.6));
      g.addColorStop(1, rgb(pal.secondary, 0.3 + high * 0.6));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const temp = this.edgeLayerCanvas;
    const tctx = this.edgeLayerCtx;

    for (const s of this.map.surfaces) {
      if (!s.enabled) continue;
      const mask = this.surfaceMasks.get(s.id);
      if (!mask) continue;

      let level = bass;
      let col = pal.primary;
      if (s.role === 'bass') {
        level = Math.min(1, bass * 0.75 + beat * 0.65);
        col = pal.primary;
      } else if (s.role === 'high') {
        level = Math.min(1, high * 0.95 + beat * 0.3);
        col = pal.accent;
      } else if (s.role === 'mid') {
        level = Math.min(1, mid * 0.85 + Math.sin(t * 2.5 + s.id) * 0.15 + 0.15);
        col = pal.secondary;
      } else {
        level = Math.min(1, (bass * 0.4 + mid * 0.6) + Math.sin(t * 1.8 + s.id * 1.3) * 0.15);
        col = s.id % 2 === 0 ? pal.primary : pal.secondary;
      }

      if (drop > 0.35) {
        level = 1;
        col = pal.accent;
      }

      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, w, h);

      // Fill surface with centered radial pulse
      const cx = s.projCenter.x * w;
      const cy = s.projCenter.y * h;
      const rad = Math.max(80, Math.hypot((s.projBounds.maxX - s.projBounds.minX) * w, (s.projBounds.maxY - s.projBounds.minY) * h) * 0.65);
      const grad = tctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      grad.addColorStop(0, rgb(pal.accent, level * 0.9));
      grad.addColorStop(0.45, rgb(col, level * 0.85));
      grad.addColorStop(1, rgb(col, level * 0.25));

      tctx.fillStyle = grad;
      tctx.fillRect(0, 0, w, h);

      // Diagonal moving stripe inside each panel
      tctx.strokeStyle = rgb(pal.accent, level * 0.45);
      tctx.lineWidth = 6 + level * 14;
      const barPos = ((t * 0.55 + s.id * 0.23) % 1.4 - 0.2) * h;
      tctx.beginPath();
      tctx.moveTo(0, barPos);
      tctx.lineTo(w, barPos - 80);
      tctx.stroke();

      tctx.globalCompositeOperation = 'destination-in';
      tctx.drawImage(mask, 0, 0, w, h);
      tctx.globalCompositeOperation = 'source-over';

      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(temp, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 4. Liquid Aurora Plasma (MilkDrop-inspired smooth flowing bands)
  _drawLiquidAurora(ctx, w, h, t, pal, bass, mid, high, beat) {
    ctx.globalCompositeOperation = 'lighter';
    const blobs = 6;
    for (let i = 0; i < blobs; i++) {
      const a = t * (0.45 + i * 0.12) + i * 1.4;
      const x = w * (0.5 + Math.cos(a) * 0.36 * Math.sin(t * 0.3 + i));
      const y = h * (0.5 + Math.sin(a * 1.2) * 0.32);
      const r = (140 + i * 32) * (0.85 + bass * 0.55);
      const col = i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.accent;
      const grad = ctx.createRadialGradient(x, y, 5, x, y, r);
      grad.addColorStop(0, rgb(col, 0.55 + beat * 0.28));
      grad.addColorStop(0.6, rgb(col, 0.22));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flowing sine ribbon waves
    for (let r = 0; r < 5; r++) {
      ctx.beginPath();
      ctx.strokeStyle = rgb(r % 2 === 0 ? pal.primary : pal.accent, 0.45 + high * 0.45);
      ctx.lineWidth = 2.5 + mid * 4;
      for (let x = 0; x <= w; x += 18) {
        const nx = x / w;
        const y = h * (0.2 + r * 0.15)
          + Math.sin(nx * 6 + t * (1.8 + r * 0.25)) * (26 + bass * 52)
          + Math.cos(nx * 11 - t * 1.3) * (12 + mid * 24);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 5. Hyper Tunnel Feedback
  _drawHyperTunnel(ctx, w, h, t, pal, bass, mid, high, beat) {
    const cx = w * 0.5 + Math.sin(t * 0.7) * 35;
    const cy = h * 0.48 + Math.cos(t * 0.55) * 20;
    const rings = 14;
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < rings; i++) {
      const z = ((i / rings) + (t * 0.38)) % 1;
      const scale = Math.pow(z, 1.85);
      const radius = scale * Math.max(w, h) * 0.72;
      const sides = 6;
      const rot = t * 0.4 + z * 1.8;
      const alpha = Math.sin(z * Math.PI) * (0.55 + beat * 0.45);
      const col = i % 2 === 0 ? pal.primary : pal.secondary;

      ctx.strokeStyle = rgb(col, alpha);
      ctx.lineWidth = 2 + scale * (6 + bass * 10);
      ctx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const ang = rot + (s / sides) * Math.PI * 2;
        const px = cx + Math.cos(ang) * radius;
        const py = cy + Math.sin(ang) * radius * 0.78;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 6. Strobe Matrix
  _drawStrobeMatrix(ctx, w, h, t, pal, bass, mid, high, beat, drop, beatCount) {
    const cols = 8;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const hash = Math.sin((c * 13.7 + r * 29.3 + beatCount * 7.1)) * 43758.5453;
        const rnd = hash - Math.floor(hash);
        const active = drop > 0.45 ? true : rnd < (0.28 + bass * 0.5);
        if (!active) continue;

        const col = (c + r + beatCount) % 3 === 0 ? pal.accent : (c % 2 === 0 ? pal.primary : pal.secondary);
        const alpha = Math.min(1, (0.35 + beat * 0.65) * (0.7 + rnd * 0.3));
        ctx.fillStyle = rgb(col, alpha);
        ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
      }
    }
  }

  // 7. Laser Sheet Fans (Projector-safe virtual laser planes)
  _drawLaserSheets(ctx, w, h, t, pal, bass, mid, high, beat) {
    ctx.globalCompositeOperation = 'lighter';
    const origins = [
      { x: w * 0.5, y: h * 0.14 },
      { x: w * 0.22, y: h * 0.22 },
      { x: w * 0.78, y: h * 0.22 }
    ];

    origins.forEach((orig, oi) => {
      const rays = 9;
      const sweep = Math.sin(t * (1.3 + oi * 0.35)) * 0.55;
      const col = oi === 0 ? pal.primary : pal.secondary;

      for (let i = 0; i < rays; i++) {
        const frac = (i / (rays - 1)) - 0.5;
        const angle = Math.PI * 0.5 + sweep + frac * (1.25 + bass * 0.45);
        const ex = orig.x + Math.cos(angle) * w * 1.1;
        const ey = orig.y + Math.sin(angle) * h * 1.3;

        // Outer beam glow
        ctx.strokeStyle = rgb(col, 0.28 + beat * 0.38);
        ctx.lineWidth = 8 + bass * 10;
        ctx.beginPath();
        ctx.moveTo(orig.x, orig.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Razor-thin hot core
        ctx.strokeStyle = rgb(pal.accent, 0.85 + high * 0.15);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(orig.x, orig.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    });

    // Horizontal liquid-sky sheet wave
    const yBase = h * (0.45 + Math.sin(t * 0.9) * 0.18);
    ctx.beginPath();
    ctx.strokeStyle = rgb(pal.accent, 0.9);
    ctx.lineWidth = 3 + beat * 4;
    for (let x = 0; x <= w; x += 12) {
      const y = yBase + Math.sin(x * 0.025 + t * 5.0) * (10 + high * 32);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  // 8. Custom User MP4/WebM Video Loop
  _drawCustomVideo(ctx, w, h, t, pal, bass, beat) {
    if (this.videoReady && this.videoEl) {
      ctx.drawImage(this.videoEl, 0, 0, w, h);
      if (beat > 0.3) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgb(pal.primary, beat * 0.18);
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else {
      // Helpful prompt visual if no video loaded yet
      this._drawLiquidAurora(ctx, w, h, t, pal, bass, 0.3, 0.2, beat);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(w * 0.22, h * 0.42, w * 0.56, h * 0.16);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Load an MP4 / WebM video in the Visual Deck to map it here', w * 0.5, h * 0.51);
    }
  }

  /**
   * Exports a high-res PNG mask of the scanned projector space (for Resolume / TouchDesigner / MadMapper).
   */
  exportMaskDataUrl(mode = 'edges') {
    const exp = document.createElement('canvas');
    exp.width = 1920;
    exp.height = 1080;
    const ectx = exp.getContext('2d');
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 1920, 1080);

    if (mode === 'surfaces' && this.activeMaskCanvas) {
      ectx.drawImage(this.activeMaskCanvas, 0, 0, 1920, 1080);
    } else if (this.edgeMaskCanvas) {
      ectx.drawImage(this.edgeMaskCanvas, 0, 0, 1920, 1080);
    }
    return exp.toDataURL('image/png');
  }
}
