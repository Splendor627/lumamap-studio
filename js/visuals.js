/**
 * LumaMap — Multi-Projector Unified Room-Space Visual Engine
 * Renders 8 audio-reactive rave visualizers in shared room coordinates,
 * then warps and edge-blends them simultaneously into 1–4 independent
 * projector outputs using each projector's Gray-code correspondence map.
 */

import { StoneMonolithEngine } from './monolith.js';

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
  { id: 'stone_monolith', name: 'Stone Monolith', tag: '4-Act Story', desc: 'Cube-in-a-cube flying stone monolith: Space -> Reentry -> Slam -> White Light Cracks' },
  { id: 'neon_edges', name: 'Neon Edge Tracer', tag: 'Geometry', desc: 'Laser-sharp pulses racing along every detected room edge' },
  { id: 'wireframe_scan', name: 'LiDAR Cyber Scan', tag: '3D Sweep', desc: 'Radar scanlines sweeping across all projectors seamlessly' },
  { id: 'bass_panels', name: 'Bass Zone Panels', tag: 'Multi-Zone', desc: 'Independent surface lighting driven by bass, mids & highs' },
  { id: 'liquid_aurora', name: 'Liquid Plasma', tag: 'Organic', desc: 'MilkDrop-inspired fluid ribbons locked inside mapped walls' },
  { id: 'hyper_tunnel', name: 'Hyper Tunnel', tag: 'Depth', desc: 'Optical-illusion geometric rings pulsing from room center' },
  { id: 'strobe_matrix', name: 'Strobe Matrix', tag: 'Peak BPM', desc: 'Crisp beat-synced architectural blocks & drop bursts' },
  { id: 'laser_sheets', name: 'Laser Sheet Fans', tag: 'Beams', desc: 'Projector-safe sweeping virtual laser fans & liquid sky' },
  { id: 'custom_video', name: 'Custom Video Loop', tag: 'MP4 / WebM', desc: 'Map Veo/Omni looping videos across all scanned surfaces' }
];

const PROJ_ACCENT_COLORS = ['#22D3EE', '#F59E0B', '#10B981', '#F43F5E'];

function rgb(c, a = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

export class VisualEngine {
  constructor(roomW = 320, roomH = 180, outW = 640, outH = 360) {
    this.roomW = roomW;
    this.roomH = roomH;
    this.outW = outW;
    this.outH = outH;

    // Shared Unified Room Space canvas (rendered once per frame, then warped to P1..P4!)
    this.roomCanvas = document.createElement('canvas');
    this.roomCanvas.width = roomW;
    this.roomCanvas.height = roomH;
    this.roomCtx = this.roomCanvas.getContext('2d', { willReadFrequently: true });

    // Scratch buffers for global Master FX (Shimmer, Shudder, Freeze, Fire)
    this.fxCanvas = document.createElement('canvas');
    this.fxCanvas.width = roomW;
    this.fxCanvas.height = roomH;
    this.fxCtx = this.fxCanvas.getContext('2d');

    this.freezeCanvas = document.createElement('canvas');
    this.freezeCanvas.width = roomW;
    this.freezeCanvas.height = roomH;
    this.freezeCtx = this.freezeCanvas.getContext('2d');
    this.hasFrozenFrame = false;

    this.fireParticles = Array.from({ length: 75 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.45 + Math.random() * 1.1,
      size: 6 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      ember: Math.random() < 0.38
    }));

    // Up to 4 independent projector buffers (fast warp buffer + crisp output canvas)
    this.projectorBuffers = [];
    for (let i = 0; i < 4; i++) {
      const warpC = document.createElement('canvas');
      warpC.width = roomW;
      warpC.height = roomH;
      const warpCtx = warpC.getContext('2d', { willReadFrequently: true });

      const outC = document.createElement('canvas');
      outC.width = outW;
      outC.height = outH;
      const outCtx = outC.getContext('2d');

      this.projectorBuffers.push({
        id: i + 1,
        warpCanvas: warpC,
        warpCtx,
        warpImg: warpCtx.createImageData(roomW, roomH),
        outCanvas: outC,
        outCtx,
        enabled: true
      });
    }

    // Combined 4K Video-Wall / Tiled Preview canvas
    this.wallCanvas = document.createElement('canvas');
    this.wallCanvas.width = outW * 2;
    this.wallCanvas.height = outH * 2;
    this.wallCtx = this.wallCanvas.getContext('2d');

    this.rig = null; // Multi-projector rig object from buildMultiProjectorRig()
    this.projectorCount = 2;
    this.monolith = new StoneMonolithEngine(roomW, roomH);

    this.videoEl = null;
    this.videoReady = false;

    this.state = {
      visualId: 'stone_monolith',
      paletteId: 'cyber_ice',
      brightness: 1.0,
      edgeIntensity: 0.7,
      reactivity: 1.0,
      speed: 1.0,
      blackout: false,
      showCalibrationGrid: false,
      edgeBlend: true,
      shimmer: false,
      shudder: false,
      freeze: false,
      fire: false
    };

    this.phase = 0;
    this.lastTime = performance.now();
  }

  setProjectorCount(count) {
    this.projectorCount = Math.min(4, Math.max(1, count));
  }

  setProjectorEnabled(id, enabled) {
    const buf = this.projectorBuffers[id - 1];
    if (buf) buf.enabled = enabled;
  }

  setRig(rigData) {
    this.rig = rigData;
    if (rigData) {
      this.projectorCount = rigData.projectorCount;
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

  /**
   * Renders the current frame for all active projectors (`1..projectorCount`).
   * Returns an array of output `<canvas>` elements `[P1, P2, ...]`.
   */
  renderAll(nowMs, audio) {
    const dt = Math.min(0.05, (nowMs - this.lastTime) * 0.001);
    this.lastTime = nowMs;

    const pal = PALETTES[this.state.paletteId] || PALETTES.cyber_ice;
    const react = this.state.reactivity;
    const bass = Math.min(1, audio.bass * react);
    const mid = Math.min(1, audio.mid * react);
    const high = Math.min(1, audio.high * react);
    const beat = Math.min(1, audio.beatPulse * react);
    const drop = Math.min(1, audio.dropFlash * react);

    this.phase += dt * this.state.speed * (0.85 + bass * 1.4);
    const t = this.phase;

    const activeOutputs = [];

    // 1. Handle Blackout or Alignment Grid quickly
    if (this.state.blackout) {
      for (let i = 0; i < this.projectorCount; i++) {
        const buf = this.projectorBuffers[i];
        buf.outCtx.fillStyle = '#000000';
        buf.outCtx.fillRect(0, 0, this.outW, this.outH);
        activeOutputs.push(buf.outCanvas);
      }
      return activeOutputs;
    }

    if (this.state.showCalibrationGrid) {
      for (let i = 0; i < this.projectorCount; i++) {
        const buf = this.projectorBuffers[i];
        this._renderAlignmentGrid(buf.outCtx, this.outW, this.outH, i + 1);
        activeOutputs.push(buf.outCanvas);
      }
      return activeOutputs;
    }

    // 2. Render shared visual ONCE into Unified Room Space (`roomCanvas`)
    const rctx = this.roomCtx;
    const rw = this.roomW;
    const rh = this.roomH;
    rctx.globalCompositeOperation = 'source-over';
    rctx.globalAlpha = 1;
    rctx.fillStyle = '#000000';
    rctx.fillRect(0, 0, rw, rh);

    switch (this.state.visualId) {
      case 'stone_monolith':
        this.monolith.render(rctx, rw, rh, dt * this.state.speed, t, { bass, mid, high, beatPulse: beat, dropFlash: drop });
        break;
      case 'neon_edges':
        this._drawNeonEdgesBase(rctx, rw, rh, t, pal, bass, mid, high, beat);
        break;
      case 'wireframe_scan':
        this._drawWireframeScan(rctx, rw, rh, t, pal, bass, mid, high, beat);
        break;
      case 'bass_panels':
        this._drawBassPanelsRoom(rctx, rw, rh, t, pal, bass, mid, high, beat, drop);
        break;
      case 'liquid_aurora':
        this._drawLiquidAurora(rctx, rw, rh, t, pal, bass, mid, high, beat);
        break;
      case 'hyper_tunnel':
        this._drawHyperTunnel(rctx, rw, rh, t, pal, bass, mid, high, beat);
        break;
      case 'strobe_matrix':
        this._drawStrobeMatrix(rctx, rw, rh, t, pal, bass, mid, high, beat, drop, audio.beatCount);
        break;
      case 'laser_sheets':
        this._drawLaserSheets(rctx, rw, rh, t, pal, bass, mid, high, beat);
        break;
      case 'custom_video':
        this._drawCustomVideo(rctx, rw, rh, t, pal, bass, beat);
        break;
      default:
        this._drawNeonEdgesBase(rctx, rw, rh, t, pal, bass, mid, high, beat);
    }

    // 2b. Global Master FX (applies regardless of what visual or MP4 is being projected!)
    const nowS = nowMs * 0.001;

    // FREEZE: lock current visual frame in place + overlay creeping crystalline ice & glacial frost
    if (this.state.freeze) {
      if (!this.hasFrozenFrame) {
        this.freezeCtx.clearRect(0, 0, rw, rh);
        this.freezeCtx.drawImage(this.roomCanvas, 0, 0);
        this.hasFrozenFrame = true;
      } else {
        rctx.clearRect(0, 0, rw, rh);
        rctx.drawImage(this.freezeCanvas, 0, 0);
      }
      // Glacial blue-white frost tint & icy crystalline vignette
      rctx.globalCompositeOperation = 'screen';
      const iceGrad = rctx.createRadialGradient(rw * 0.5, rh * 0.5, rh * 0.15, rw * 0.5, rh * 0.5, rw * 0.68);
      iceGrad.addColorStop(0, `rgba(170, 235, 255, ${0.14 + beat * 0.12})`);
      iceGrad.addColorStop(0.6, `rgba(90, 200, 255, ${0.28 + high * 0.16})`);
      iceGrad.addColorStop(1, `rgba(220, 248, 255, ${0.52 + beat * 0.2})`);
      rctx.fillStyle = iceGrad;
      rctx.fillRect(0, 0, rw, rh);

      // Sharp crystalline frost fractures creeping inward from corners & center
      rctx.strokeStyle = `rgba(230, 250, 255, ${0.52 + high * 0.35})`;
      rctx.lineWidth = 1.2;
      for (let f = 0; f < 10; f++) {
        const ang = (f / 10) * Math.PI * 2 + 0.3;
        const ox = rw * 0.5 + Math.cos(ang) * rw * 0.48;
        const oy = rh * 0.5 + Math.sin(ang) * rh * 0.48;
        rctx.beginPath();
        rctx.moveTo(ox, oy);
        const mx = ox - Math.cos(ang) * (35 + Math.sin(f * 3) * 14);
        const my = oy - Math.sin(ang) * (25 + Math.cos(f * 2) * 10);
        rctx.lineTo(mx, my);
        rctx.lineTo(mx - Math.cos(ang + 0.45) * 22, my - Math.sin(ang + 0.45) * 18);
        rctx.moveTo(mx, my);
        rctx.lineTo(mx - Math.cos(ang - 0.45) * 22, my - Math.sin(ang - 0.45) * 18);
        rctx.stroke();
      }
      rctx.globalCompositeOperation = 'source-over';
    } else {
      this.hasFrozenFrame = false;
    }

    // FIRE: audio-reactive roaring flames + molten base glow + rising embers over any visual!
    if (this.state.fire) {
      rctx.globalCompositeOperation = 'lighter';
      const flameH = rh * (0.48 + bass * 0.3 + beat * 0.16);
      const baseFire = rctx.createLinearGradient(0, rh, 0, rh - flameH);
      baseFire.addColorStop(0, `rgba(255, 245, 195, ${0.82 + beat * 0.18})`);
      baseFire.addColorStop(0.25, `rgba(255, 125, 15, ${0.72 + bass * 0.2})`);
      baseFire.addColorStop(0.65, `rgba(210, 25, 5, ${0.38 + mid * 0.2})`);
      baseFire.addColorStop(1, 'rgba(0, 0, 0, 0)');
      rctx.fillStyle = baseFire;
      rctx.fillRect(0, rh - flameH, rw, flameH);

      for (const fp of this.fireParticles) {
        const life = (fp.y + nowS * fp.speed * (0.9 + bass * 0.8)) % 1;
        const px = (fp.x * rw) + Math.sin(nowS * 5.5 + fp.phase + life * 6) * (fp.ember ? 16 : 9);
        const py = rh * (1.05 - life * (fp.ember ? 1.1 : 0.72 + bass * 0.28));
        if (fp.ember) {
          rctx.fillStyle = `rgba(255, ${180 + Math.floor((1 - life) * 75)}, 70, ${(1 - life) * (0.85 + beat * 0.15)})`;
          rctx.fillRect(px, py, 2.2, 2.2 + bass * 2);
        } else {
          const rad = fp.size * (1 - life * 0.65) * (0.85 + bass * 0.55);
          const fg = rctx.createRadialGradient(px, py, 1, px, py, rad);
          fg.addColorStop(0, `rgba(255, 240, 160, ${(1 - life) * 0.58})`);
          fg.addColorStop(0.45, `rgba(255, 95, 10, ${(1 - life) * 0.42})`);
          fg.addColorStop(1, 'rgba(180, 10, 0, 0)');
          rctx.fillStyle = fg;
          rctx.beginPath();
          rctx.arc(px, py, rad, 0, Math.PI * 2);
          rctx.fill();
        }
      }
      rctx.globalCompositeOperation = 'source-over';
    }

    // SHIMMER & SHUDDER: real-time distortion & seismic rattle
    if (this.state.shimmer || this.state.shudder) {
      const fctx = this.fxCtx;
      fctx.clearRect(0, 0, rw, rh);
      fctx.drawImage(this.roomCanvas, 0, 0);

      rctx.fillStyle = '#000000';
      rctx.fillRect(0, 0, rw, rh);

      const shudX = this.state.shudder ? (Math.random() - 0.5) * (9 + bass * 10 + beat * 8) : 0;
      const shudY = this.state.shudder ? (Math.random() - 0.5) * (7 + bass * 8 + beat * 6) : 0;

      if (this.state.shimmer) {
        const sliceH = 3;
        const amp = 2.6 + bass * 2.8 + beat * 2.0;
        for (let y = 0; y < rh; y += sliceH) {
          const wave = Math.sin(y * 0.16 + nowS * 22.0) * amp
                     + Math.cos(y * 0.34 - nowS * 31.0) * (amp * 0.45);
          rctx.drawImage(this.fxCanvas, 0, y, rw, sliceH, wave + shudX, y + shudY, rw, sliceH);
        }
        rctx.globalCompositeOperation = 'lighter';
        const glintY = ((nowS * 0.9) % 1) * rh;
        const gGrad = rctx.createLinearGradient(0, glintY - 22, 0, glintY + 22);
        gGrad.addColorStop(0, 'rgba(255,255,255,0)');
        gGrad.addColorStop(0.5, `rgba(235,248,255,${0.12 + high * 0.18 + Math.sin(nowS * 40) * 0.05})`);
        gGrad.addColorStop(1, 'rgba(255,255,255,0)');
        rctx.fillStyle = gGrad;
        rctx.fillRect(0, glintY - 22, rw, 44);
        rctx.globalCompositeOperation = 'source-over';
      } else {
        rctx.drawImage(this.fxCanvas, shudX, shudY);
        rctx.globalCompositeOperation = 'lighter';
        rctx.globalAlpha = 0.28 + beat * 0.22;
        rctx.drawImage(this.fxCanvas, -shudX * 0.65, -shudY * 0.65);
        rctx.globalAlpha = 1;
        rctx.globalCompositeOperation = 'source-over';
      }
    }

    const roomPixels = rctx.getImageData(0, 0, rw, rh).data;

    // Animated edge glow color sweep (subtle on Stone Monolith so stone & white cracks stay natural!)
    const edgeMix = Math.sin(t * 1.4) * 0.5 + 0.5;
    const isMonolith = this.state.visualId === 'stone_monolith';
    const edgeR = isMonolith ? 240 : (pal.primary[0] * (1 - edgeMix) + pal.accent[0] * edgeMix);
    const edgeG = isMonolith ? 245 : (pal.primary[1] * (1 - edgeMix) + pal.accent[1] * edgeMix);
    const edgeB = isMonolith ? 255 : (pal.primary[2] * (1 - edgeMix) + pal.accent[2] * edgeMix);
    const edgeBoost = this.state.visualId === 'neon_edges' ? 1.25 : isMonolith ? 0.35 : 0.78;
    const edgeStrength = this.state.edgeIntensity * edgeBoost * (0.55 + beat * 0.45 + high * 0.35);

    // 3. Warp Unified Room Space -> Each Projector's Native Perspective + Gamma Edge-Blend!
    for (let k = 0; k < this.projectorCount; k++) {
      const buf = this.projectorBuffers[k];
      if (!buf.enabled) {
        buf.outCtx.fillStyle = '#000000';
        buf.outCtx.fillRect(0, 0, this.outW, this.outH);
        activeOutputs.push(buf.outCanvas);
        continue;
      }

      const pMap = this.rig?.projectors?.[k] || null;
      if (!pMap) {
        // Unmapped fallback: show slice/full room visual so projector is immediately testable
        buf.outCtx.fillStyle = '#000000';
        buf.outCtx.fillRect(0, 0, this.outW, this.outH);
        buf.outCtx.globalAlpha = this.state.brightness;
        buf.outCtx.drawImage(this.roomCanvas, 0, 0, this.outW, this.outH);
        buf.outCtx.globalAlpha = 1;
        activeOutputs.push(buf.outCanvas);
        continue;
      }

      const enabledSurfaceIds = new Uint8Array(32);
      enabledSurfaceIds[0] = 1; // unassigned valid geometry defaults on
      for (const s of pMap.surfaces) {
        if (s.enabled && s.id < 32) enabledSurfaceIds[s.id] = 1;
      }

      const mw = pMap.projMapW;
      const mh = pMap.projMapH;
      const dst = buf.warpImg.data;
      const valid = pMap.projValid;
      const surf = pMap.projSurface;
      const edge = pMap.projEdge;
      const mask = pMap.projMask;
      const camU = pMap.projCamU;
      const camV = pMap.projCamV;
      const blend = pMap.projBlend;
      const useBlend = this.state.edgeBlend && this.projectorCount > 1;
      const bright = this.state.brightness;
      const len = mw * mh;

      // Per-surface frequency gain for `bass_panels` mode (directly in projector warp!)
      const isBassPanels = this.state.visualId === 'bass_panels';
      const surfGain = new Float32Array(32).fill(1);
      if (isBassPanels) {
        for (const s of pMap.surfaces) {
          if (s.id >= 32) continue;
          if (drop > 0.35) surfGain[s.id] = 1.4;
          else if (s.role === 'bass') surfGain[s.id] = 0.25 + bass * 0.8 + beat * 0.65;
          else if (s.role === 'high') surfGain[s.id] = 0.2 + high * 1.1 + beat * 0.3;
          else surfGain[s.id] = 0.25 + mid * 0.9 + Math.sin(t * 2.4 + s.id) * 0.2;
        }
      }

      for (let i = 0, p = 0; i < len; i++, p += 4) {
        if (!valid[i] || mask[i]) {
          dst[p] = 0; dst[p + 1] = 0; dst[p + 2] = 0; dst[p + 3] = 255;
          continue;
        }
        const sid = surf[i];
        if (!enabledSurfaceIds[sid]) {
          dst[p] = 0; dst[p + 1] = 0; dst[p + 2] = 0; dst[p + 3] = 255;
          continue;
        }

        const u = camU[i];
        const v = camV[i];
        const rx = Math.min(rw - 1, Math.max(0, (u * rw) | 0));
        const ry = Math.min(rh - 1, Math.max(0, (v * rh) | 0));
        const ri = (ry * rw + rx) * 4;

        const blendFactor = useBlend ? (blend[i] / 255) : 1.0;
        const gain = bright * blendFactor * (isBassPanels ? surfGain[sid] : 1.0);

        let r = roomPixels[ri] * gain;
        let g = roomPixels[ri + 1] * gain;
        let b = roomPixels[ri + 2] * gain;

        // Additive architectural edge highlights (also feathered cleanly in overlap zones!)
        const ev = edge[i];
        if (ev > 20 && edgeStrength > 0.02) {
          const eAmt = (ev / 255) * edgeStrength * bright * blendFactor;
          r += edgeR * eAmt;
          g += edgeG * eAmt;
          b += edgeB * eAmt;
        }

        dst[p]     = r > 255 ? 255 : r;
        dst[p + 1] = g > 255 ? 255 : g;
        dst[p + 2] = b > 255 ? 255 : b;
        dst[p + 3] = 255;
      }

      buf.warpCtx.putImageData(buf.warpImg, 0, 0);
      buf.outCtx.fillStyle = '#000000';
      buf.outCtx.fillRect(0, 0, this.outW, this.outH);
      buf.outCtx.imageSmoothingEnabled = true;
      buf.outCtx.drawImage(buf.warpCanvas, 0, 0, this.outW, this.outH);
      activeOutputs.push(buf.outCanvas);
    }

    return activeOutputs;
  }

  /**
   * Composites active projectors into a single tiled 4K Video-Wall canvas (2x1 or 2x2)
   * for hardware HDMI Video-Wall splitters or multi-projector preview monitoring.
   */
  composeVideoWall(outputs, layout = 'auto', showLabels = false) {
    const count = outputs.length;
    const isQuad = layout === '2x2' || (layout === 'auto' && count > 2);
    const isDual = !isQuad && (layout === '2x1' || count === 2);

    const w = this.wallCanvas.width;
    const h = this.wallCanvas.height;
    const ctx = this.wallCtx;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (count === 1 && layout === 'auto') {
      ctx.drawImage(outputs[0], 0, 0, w, h);
    } else if (isDual) {
      const hw = w / 2;
      if (outputs[0]) ctx.drawImage(outputs[0], 0, 0, hw, h);
      if (outputs[1]) ctx.drawImage(outputs[1], hw, 0, hw, h);
      if (showLabels) {
        this._drawTileLabel(ctx, 12, 12, 'P1', PROJ_ACCENT_COLORS[0]);
        this._drawTileLabel(ctx, hw + 12, 12, 'P2', PROJ_ACCENT_COLORS[1]);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(hw, 0); ctx.lineTo(hw, h); ctx.stroke();
      }
    } else {
      const hw = w / 2;
      const hh = h / 2;
      const coords = [[0, 0], [hw, 0], [0, hh], [hw, hh]];
      for (let i = 0; i < 4; i++) {
        if (outputs[i]) {
          ctx.drawImage(outputs[i], coords[i][0], coords[i][1], hw, hh);
        }
        if (showLabels && i < count) {
          this._drawTileLabel(ctx, coords[i][0] + 12, coords[i][1] + 12, `P${i + 1}`, PROJ_ACCENT_COLORS[i]);
        }
      }
      if (showLabels) {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hw, 0); ctx.lineTo(hw, h);
        ctx.moveTo(0, hh); ctx.lineTo(w, hh);
        ctx.stroke();
      }
    }
    return this.wallCanvas;
  }

  _drawTileLabel(ctx, x, y, text, color) {
    ctx.fillStyle = 'rgba(8,10,14,0.82)';
    ctx.fillRect(x, y, 42, 24);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 42, 24);
    ctx.fillStyle = color;
    ctx.font = '700 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + 11, y + 17);
  }

  _renderAlignmentGrid(ctx, w, h, projectorId) {
    const col = PROJ_ACCENT_COLORS[(projectorId - 1) % PROJ_ACCENT_COLORS.length];
    ctx.fillStyle = '#07090D';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(w / 2 - 36, h / 2); ctx.lineTo(w / 2 + 36, h / 2);
    ctx.moveTo(w / 2, h / 2 - 36); ctx.lineTo(w / 2, h / 2 + 36);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = '700 32px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`PROJECTOR P${projectorId}`, w / 2, h / 2 - 48);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '14px monospace';
    ctx.fillText('LUMAMAP MULTI-PROJECTOR ALIGNMENT', w / 2, h / 2 + 64);
  }

  // 1. Neon Edge Tracer
  _drawNeonEdgesBase(ctx, w, h, t, pal, bass, mid, high, beat) {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.52, w * 0.65);
    grad.addColorStop(0, rgb(pal.primary, 0.28 + beat * 0.28));
    grad.addColorStop(0.55, rgb(pal.secondary, 0.16 + mid * 0.2));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let k = 0; k < 3; k++) {
      const p = (t * 0.45 + k / 3) % 1;
      ctx.strokeStyle = rgb(k % 2 === 0 ? pal.primary : pal.accent, (1 - p) * (0.5 + beat * 0.5));
      ctx.lineWidth = 2 + bass * 5;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.54, p * w * 0.65, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 2. LiDAR Cyber Scan (Sweeps seamlessly across ALL projectors!)
  _drawWireframeScan(ctx, w, h, t, pal, bass, mid, high, beat) {
    ctx.strokeStyle = rgb(pal.secondary, 0.22 + mid * 0.22);
    ctx.lineWidth = 1;
    const sp = 16;
    const off = (t * 20) % sp;
    for (let x = off; x < w; x += sp) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = off; y < h; y += sp) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    // Wide horizontal sweep across entire room
    const scanX = ((t * 0.28) % 1) * w;
    const vGrad = ctx.createLinearGradient(scanX - 32, 0, scanX + 32, 0);
    vGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vGrad.addColorStop(0.5, rgb(pal.primary, 0.85 + beat * 0.15));
    vGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(scanX - 32, 0, 64, h);
    ctx.fillStyle = rgb(pal.accent, 0.98);
    ctx.fillRect(scanX - 1.5, 0, 3, h);

    // Vertical LiDAR wave
    const scanY = (Math.sin(t * 1.1) * 0.5 + 0.5) * h;
    const hGrad = ctx.createLinearGradient(0, scanY - 28, 0, scanY + 28);
    hGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.5, rgb(pal.secondary, 0.65 + high * 0.35));
    hGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, scanY - 28, w, 56);
    ctx.fillStyle = rgb(pal.accent, 0.9);
    ctx.fillRect(0, scanY - 1, w, 2);
  }

  // 3. Bass Zone Panels (Base room gradient modulated per-surface in warp loop!)
  _drawBassPanelsRoom(ctx, w, h, t, pal, bass, mid, high, beat, drop) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, rgb(pal.primary, 0.85));
    g.addColorStop(0.5, rgb(pal.secondary, 0.85));
    g.addColorStop(1, rgb(pal.accent, 0.8));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = rgb(pal.accent, 0.55 + beat * 0.45);
    ctx.lineWidth = 4 + bass * 8;
    const barY = ((t * 0.55) % 1.3 - 0.15) * h;
    ctx.beginPath();
    ctx.moveTo(0, barY);
    ctx.lineTo(w, barY - 35);
    ctx.stroke();
  }

  // 4. Liquid Aurora Plasma
  _drawLiquidAurora(ctx, w, h, t, pal, bass, mid, high, beat) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = t * (0.45 + i * 0.12) + i * 1.4;
      const x = w * (0.5 + Math.cos(a) * 0.4 * Math.sin(t * 0.3 + i));
      const y = h * (0.5 + Math.sin(a * 1.2) * 0.34);
      const r = (55 + i * 14) * (0.85 + bass * 0.55);
      const col = i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.accent;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, rgb(col, 0.62 + beat * 0.25));
      grad.addColorStop(0.6, rgb(col, 0.24));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    for (let r = 0; r < 5; r++) {
      ctx.beginPath();
      ctx.strokeStyle = rgb(r % 2 === 0 ? pal.primary : pal.accent, 0.5 + high * 0.45);
      ctx.lineWidth = 1.6 + mid * 2.4;
      for (let x = 0; x <= w; x += 10) {
        const nx = x / w;
        const y = h * (0.2 + r * 0.15) + Math.sin(nx * 6 + t * (1.8 + r * 0.25)) * (14 + bass * 26);
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 5. Hyper Tunnel
  _drawHyperTunnel(ctx, w, h, t, pal, bass, mid, high, beat) {
    const cx = w * 0.5 + Math.sin(t * 0.7) * 16;
    const cy = h * 0.48 + Math.cos(t * 0.55) * 10;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const z = ((i / 14) + (t * 0.38)) % 1;
      const sc = Math.pow(z, 1.85);
      const rad = sc * w * 0.72;
      const rot = t * 0.4 + z * 1.8;
      ctx.strokeStyle = rgb(i % 2 === 0 ? pal.primary : pal.secondary, Math.sin(z * Math.PI) * (0.55 + beat * 0.45));
      ctx.lineWidth = 1.5 + sc * (3.5 + bass * 6);
      ctx.beginPath();
      for (let s = 0; s <= 6; s++) {
        const ang = rot + (s / 6) * Math.PI * 2;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad * 0.75;
        s === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // 6. Strobe Matrix
  _drawStrobeMatrix(ctx, w, h, t, pal, bass, mid, high, beat, drop, beatCount) {
    const cols = 10, rows = 5, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const hash = Math.sin(c * 13.7 + r * 29.3 + beatCount * 7.1) * 43758.5453;
        const rnd = hash - Math.floor(hash);
        if (drop < 0.45 && rnd > 0.28 + bass * 0.5) continue;
        const col = (c + r + beatCount) % 3 === 0 ? pal.accent : (c % 2 === 0 ? pal.primary : pal.secondary);
        ctx.fillStyle = rgb(col, Math.min(1, (0.35 + beat * 0.65) * (0.7 + rnd * 0.3)));
        ctx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
      }
    }
  }

  // 7. Laser Sheet Fans
  _drawLaserSheets(ctx, w, h, t, pal, bass, mid, high, beat) {
    ctx.globalCompositeOperation = 'lighter';
    [[w * 0.5, h * 0.14], [w * 0.2, h * 0.2], [w * 0.8, h * 0.2]].forEach(([ox, oy], oi) => {
      const sweep = Math.sin(t * (1.3 + oi * 0.35)) * 0.55;
      const col = oi === 0 ? pal.primary : pal.secondary;
      for (let i = 0; i < 9; i++) {
        const ang = Math.PI * 0.5 + sweep + (i / 8 - 0.5) * (1.3 + bass * 0.45);
        const ex = ox + Math.cos(ang) * w * 1.1;
        const ey = oy + Math.sin(ang) * h * 1.4;
        ctx.strokeStyle = rgb(col, 0.3 + beat * 0.38);
        ctx.lineWidth = 4 + bass * 5;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.strokeStyle = rgb(pal.accent, 0.9);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // 8. Custom Video Loop (Veo 3.1 / Gemini Omni seamless loops mapped across ALL projectors!)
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
      this._drawLiquidAurora(ctx, w, h, t, pal, bass, 0.3, 0.2, beat);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(w * 0.1, h * 0.4, w * 0.8, h * 0.2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Load an MP4 loop to map across all projectors', w * 0.5, h * 0.52);
    }
  }

  exportMaskDataUrl(mode = 'edges', projectorIndex = 0) {
    const exp = document.createElement('canvas');
    exp.width = 1920;
    exp.height = 1080;
    const ectx = exp.getContext('2d');
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 1920, 1080);

    const pMap = this.rig?.projectors?.[projectorIndex];
    if (!pMap) return exp.toDataURL('image/png');

    const tmp = document.createElement('canvas');
    tmp.width = pMap.projMapW;
    tmp.height = pMap.projMapH;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(pMap.projMapW, pMap.projMapH);
    const d = img.data;
    const len = pMap.projMapW * pMap.projMapH;

    for (let i = 0, p = 0; i < len; i++, p += 4) {
      if (!pMap.projValid[i] || pMap.projMask[i]) continue;
      const val = mode === 'edges' ? pMap.projEdge[i]
        : mode === 'blend' ? pMap.projBlend[i]
        : 255;
      d[p] = val; d[p + 1] = val; d[p + 2] = val; d[p + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    ectx.drawImage(tmp, 0, 0, 1920, 1080);
    return exp.toDataURL('image/png');
  }
}
