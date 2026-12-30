/**
 * LumaMap — 4-Act Cinematic "Stone Monolith: Orbital Drop" Engine
 * Specifically designed for projecting onto a Cube-in-a-Cube corner:
 *  - Outer warehouse walls = Deep Space / Rushing Atmosphere / Impact Shockwave
 *  - Inner protruding cube = Chiseled floating basalt stone monolith
 *
 * Acts:
 *   1. `space`   — Stone cube flying through deep space (stars, planetary horizon, cosmic rim-light)
 *   2. `reentry` — Falling through Earth's atmosphere (rushing wind/cloud streaks, molten Mach plasma & sparks)
 *   3. `impact`  — Slamming into the ground (seismic camera shake, ground flash, billowing dust shockwave)
 *   4. `cracked` — Stone cube cracking open along its corner & faces with blinding pure white light bleeding out
 */

export const MONOLITH_ACTS = [
  { id: 'space', label: '1. Space Flight', durationSec: 14 },
  { id: 'reentry', label: '2. Reentry Fall', durationSec: 12 },
  { id: 'impact', label: '3. Ground Slam!', durationSec: 4.5 },
  { id: 'cracked', label: '4. Crack & Light', durationSec: 16 }
];

export class StoneMonolithEngine {
  constructor(width = 320, height = 180) {
    this.w = width;
    this.h = height;

    // Interactive story state
    this.act = 'space'; // 'space' | 'reentry' | 'impact' | 'cracked'
    this.autoStory = true;
    this.actTime = 0;
    this.cornerX = 0.50; // normalized vertical corner X of inner cube in unified room space
    this.cubeTopY = 0.34; // normalized top roof edge of inner cube
    this.cubeSpanX = 0.34; // half-width of the inner cube in room space
    this.crackOpenness = 0.78; // 0..1 how wide the stone fractures open in Act 4

    // Pre-generate crisp procedural basalt stone texture (craggy blocks + micro-grain + bevels)
    this.stoneCanvas = this._generateStoneTexture(width, height);

    // Pre-generate stars & debris particles
    this.stars = Array.from({ length: 180 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.25 + Math.random() * 0.75,
      size: 0.6 + Math.random() * 1.6,
      twinkle: Math.random() * Math.PI * 2
    }));

    this.sparks = Array.from({ length: 90 }, () => ({
      x: (Math.random() - 0.5) * 0.7,
      y: Math.random(),
      speed: 0.6 + Math.random() * 1.4,
      size: 1 + Math.random() * 2.2,
      drift: (Math.random() - 0.5) * 0.35
    }));

    // Procedural branching fracture paths radiating from the central cube corner across both faces!
    this.cracks = this._generateCrackNetwork();
  }

  setAct(actId) {
    this.act = actId;
    this.actTime = 0;
  }

  _generateStoneTexture(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;

    // Multi-octave procedural rock grain + chiseled ashlar stone blocks
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const n1 = valueNoise(x * 0.08, y * 0.08);
        const n2 = valueNoise(x * 0.22, y * 0.22) * 0.5;
        const n3 = valueNoise(x * 0.55, y * 0.55) * 0.25;
        let rock = (n1 + n2 + n3) / 1.75; // 0..1

        // Large monolithic stone slabs with subtle bevel seams
        const rowH = 26;
        const row = Math.floor(y / rowH);
        const colW = 48;
        const offsetX = (row % 2) * (colW * 0.5);
        const lx = (x + offsetX) % colW;
        const ly = y % rowH;
        const seam = (lx < 1.6 || ly < 1.6) ? 0.42 : (lx < 3.2 || ly < 3.2) ? 1.16 : 1.0;

        // Perspective shading: slightly cooler darker left face, brighter right face across cornerX
        const faceShade = x < w * 0.5 ? 0.86 : 1.04;
        const base = Math.max(0, Math.min(255, (72 + rock * 95) * seam * faceShade));

        // Cool weathered basalt slate tint
        d[i]     = base * 0.96;
        d[i + 1] = base * 0.99;
        d[i + 2] = Math.min(255, base * 1.06);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  _generateCrackNetwork() {
    // 10 major jagged fissures starting along the cube's central vertical corner (x = 0)
    // and branching left (-X) and right (+X) across both cube faces!
    const paths = [];
    const seeds = [
      { y0: 0.16, dir: -1, dy: -0.05, len: 0.34 },
      { y0: 0.28, dir: 1,  dy: -0.06, len: 0.36 },
      { y0: 0.36, dir: -1, dy: 0.08,  len: 0.38 },
      { y0: 0.44, dir: 1,  dy: 0.05,  len: 0.34 },
      { y0: 0.52, dir: -1, dy: -0.04, len: 0.30 },
      { y0: 0.58, dir: 1,  dy: 0.12,  len: 0.35 },
      { y0: 0.68, dir: -1, dy: 0.09,  len: 0.33 },
      { y0: 0.74, dir: 1,  dy: -0.07, len: 0.29 },
      // Vertical main corner split running top-to-bottom right along the cube's corner!
      { y0: 0.04, dir: 0,  dy: 0.92,  len: 0.92, isSpine: true }
    ];

    for (const s of seeds) {
      const pts = [];
      const steps = s.isSpine ? 14 : 9;
      let cx = 0;
      let cy = s.y0;
      pts.push({ x: cx, y: cy });
      for (let k = 1; k <= steps; k++) {
        const frac = k / steps;
        if (s.isSpine) {
          cx = (Math.sin(k * 2.7) * 0.012);
          cy = s.y0 + frac * s.len;
        } else {
          cx = s.dir * frac * s.len;
          cy += (s.dy / steps) + (Math.sin(k * 4.3 + s.y0 * 20) * 0.032);
        }
        pts.push({ x: cx, y: cy });
      }
      paths.push({ pts, isSpine: Boolean(s.isSpine) });
    }
    return paths;
  }

  /**
   * Renders the full 4-Act Stone Monolith cinematic into unified room space (`ctx`, `w × h`).
   */
  render(ctx, w, h, dt, t, audio) {
    this.actTime += dt;

    // Auto-story progression (can be paused/overridden anytime by clicking an Act button!)
    if (this.autoStory) {
      const curIdx = MONOLITH_ACTS.findIndex(a => a.id === this.act);
      const curDef = MONOLITH_ACTS[curIdx] || MONOLITH_ACTS[0];
      if (this.actTime >= curDef.durationSec) {
        const nextDef = MONOLITH_ACTS[(curIdx + 1) % MONOLITH_ACTS.length];
        this.act = nextDef.id;
        this.actTime = 0;
      }
    }

    const bass = audio.bass;
    const mid = audio.mid;
    const high = audio.high;
    const beat = audio.beatPulse;
    const drop = audio.dropFlash;

    // Compute seismic shake offset during Reentry turbulence & Ground Impact!
    let shakeX = 0;
    let shakeY = 0;
    if (this.act === 'reentry') {
      const mag = (1.5 + bass * 4.5);
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    } else if (this.act === 'impact') {
      const decay = Math.exp(-this.actTime * 1.45);
      const mag = decay * 18 + beat * 3;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    } else if (this.act === 'cracked' && beat > 0.35) {
      shakeX = (Math.random() - 0.5) * beat * 2.5;
      shakeY = (Math.random() - 0.5) * beat * 2.5;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // =========================================================================
    // LAYER A: OUTER CUBE WALLS (DEEP SPACE / ATMOSPHERE / IMPACT SHOCKWAVE)
    // =========================================================================
    this._drawOuterEnvironment(ctx, w, h, t, bass, mid, high, beat);

    // =========================================================================
    // LAYER B: INNER PROTRUDING CUBE (CHISELED STONE MONOLITH + REENTRY HEAT + CRACKS)
    // =========================================================================
    const cx = w * this.cornerX;
    const topY = h * this.cubeTopY;
    const leftX = cx - w * this.cubeSpanX;
    const rightX = cx + w * this.cubeSpanX;
    const roofDrop = h * 0.11; // perspective roof slope on the two cube faces

    // Clip polygon matching the two protruding faces of the cube-in-a-cube
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(leftX, topY + roofDrop);
    ctx.lineTo(cx, topY);
    ctx.lineTo(rightX, topY + roofDrop);
    ctx.lineTo(rightX, h + 10);
    ctx.lineTo(leftX, h + 10);
    ctx.closePath();
    ctx.clip();

    // Draw chiseled stone masonry texture across both cube faces
    ctx.drawImage(this.stoneCanvas, leftX, topY - 4, rightX - leftX, h - topY + 14);

    // Enhance 3D corner crease lighting (subtle shadow on left face, rim light on right face)
    const cornerGrad = ctx.createLinearGradient(leftX, 0, rightX, 0);
    cornerGrad.addColorStop(0, 'rgba(0,0,0,0.42)');
    cornerGrad.addColorStop(0.49, 'rgba(0,0,0,0.16)');
    cornerGrad.addColorStop(0.50, 'rgba(255,255,255,0.22)');
    cornerGrad.addColorStop(0.54, 'rgba(255,255,255,0.04)');
    cornerGrad.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = cornerGrad;
    ctx.fillRect(leftX, topY, rightX - leftX, h - topY + 10);

    // Act-specific overlays ON the stone cube itself
    if (this.act === 'space') {
      // Cool starlight/nebula grazing light + subtle floating energy hum on kicks
      const rim = ctx.createLinearGradient(0, topY, 0, h);
      rim.addColorStop(0, `rgba(140, 210, 255, ${0.22 + beat * 0.16})`);
      rim.addColorStop(0.3, 'rgba(20, 45, 95, 0.12)');
      rim.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
      ctx.fillStyle = rim;
      ctx.fillRect(leftX, topY, rightX - leftX, h - topY);
    } else if (this.act === 'reentry') {
      // Blazing molten orange/white atmospheric heating along bottom leading edge & central corner!
      const heatProg = Math.min(1, this.actTime / 6.0);
      const plasmaH = h * (0.45 + heatProg * 0.3 + bass * 0.12);
      const heatGrad = ctx.createLinearGradient(0, h, 0, h - plasmaH);
      heatGrad.addColorStop(0, `rgba(255, 245, 200, ${0.95})`);
      heatGrad.addColorStop(0.22, `rgba(255, 115, 15, ${0.88})`);
      heatGrad.addColorStop(0.55, `rgba(220, 35, 10, ${0.48 + beat * 0.25})`);
      heatGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = heatGrad;
      ctx.fillRect(leftX, h - plasmaH, rightX - leftX, plasmaH);

      // White-hot glowing vertical stone corner edge taking the brunt of Mach reentry!
      const spineGrad = ctx.createLinearGradient(cx - 26, 0, cx + 26, 0);
      spineGrad.addColorStop(0, 'rgba(255, 60, 0, 0)');
      spineGrad.addColorStop(0.5, `rgba(255, 215, 130, ${0.55 + beat * 0.4 + heatProg * 0.3})`);
      spineGrad.addColorStop(1, 'rgba(255, 60, 0, 0)');
      ctx.fillStyle = spineGrad;
      ctx.fillRect(cx - 26, topY, 52, h - topY);
      ctx.globalCompositeOperation = 'source-over';
    } else if (this.act === 'impact') {
      // Intense white impact flash + glowing stress cracks beginning to form!
      const flash = Math.exp(-this.actTime * 2.8);
      if (flash > 0.02) {
        ctx.fillStyle = `rgba(255, 250, 235, ${Math.min(1, flash * 1.15)})`;
        ctx.fillRect(leftX, topY, rightX - leftX, h - topY);
      }
      const earlyCrack = Math.min(0.45, this.actTime / 3.5);
      this._drawCracksAndLight(ctx, cx, topY, rightX - leftX, h - topY, earlyCrack, beat, bass, false);
    } else if (this.act === 'cracked') {
      // Full jagged fractures opening slowly wider with blinding pure WHITE light pouring out!
      const openRamp = Math.min(1, 0.35 + this.actTime * 0.14) * this.crackOpenness;
      this._drawCracksAndLight(ctx, cx, topY, rightX - leftX, h - topY, openRamp, beat, bass, true);
    }

    ctx.restore(); // end inner cube clip

    // =========================================================================
    // LAYER C: VOLUMETRIC OVERLAYS SPILLING OUT OF THE CUBE INTO THE ROOM
    // =========================================================================
    if (this.act === 'reentry') {
      this._drawReentrySparks(ctx, w, h, cx, topY, t, bass, beat);
    } else if (this.act === 'impact') {
      this._drawImpactShockwave(ctx, w, h, cx, bass);
    } else if (this.act === 'cracked') {
      // Pure white volumetric god-rays bleeding OUT of the cracked cube onto the outer cinderblock walls!
      const openRamp = Math.min(1, 0.35 + this.actTime * 0.14) * this.crackOpenness;
      this._drawVolumetricLightSpill(ctx, w, h, cx, topY, openRamp, t, beat, bass, drop);
    }

    // Crisp rim outline along the cube's top roofline & central corner so the 3D geometry reads cleanly
    ctx.strokeStyle = this.act === 'reentry'
      ? `rgba(255, 190, 90, ${0.75 + beat * 0.25})`
      : this.act === 'cracked'
      ? `rgba(255, 255, 255, ${0.85 + beat * 0.15})`
      : `rgba(170, 220, 255, ${0.42 + beat * 0.35})`;
    ctx.lineWidth = this.act === 'cracked' ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(leftX, topY + roofDrop);
    ctx.lineTo(cx, topY);
    ctx.lineTo(rightX, topY + roofDrop);
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, h);
    ctx.stroke();

    ctx.restore();
  }

  _drawOuterEnvironment(ctx, w, h, t, bass, mid, high, beat) {
    if (this.act === 'space') {
      // Deep space indigo-black sky + drifting distant nebula + curving blue Earth limb at bottom/top
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#01030A');
      bg.addColorStop(0.65, '#040B1D');
      bg.addColorStop(1, '#081834');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle glowing Earth atmosphere curve on the upper horizon
      const earthGrad = ctx.createRadialGradient(w * 0.5, h * 1.45, h * 0.8, w * 0.5, h * 1.45, h * 1.38);
      earthGrad.addColorStop(0, 'rgba(30, 140, 255, 0.35)');
      earthGrad.addColorStop(0.5, 'rgba(0, 210, 255, 0.16)');
      earthGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = earthGrad;
      ctx.fillRect(0, 0, w, h);

      // Slow parallax starfield drifting upward/diagonally so the cube feels like it's gliding through space
      for (const s of this.stars) {
        const sx = ((s.x + t * 0.012 * s.z) % 1) * w;
        const sy = ((s.y - t * 0.025 * s.z + 10) % 1) * h;
        const tw = 0.55 + Math.sin(t * 2.5 + s.twinkle) * 0.45;
        ctx.fillStyle = `rgba(225, 240, 255, ${tw * (0.6 + high * 0.4)})`;
        ctx.fillRect(sx, sy, s.size, s.size);
      }
    } else if (this.act === 'reentry') {
      // Transitioning from upper atmosphere blue -> fiery Mach reentry sky rushing UPWARD fast!
      const prog = Math.min(1, this.actTime / 9.0);
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, prog < 0.45 ? '#061538' : '#260A04');
      bg.addColorStop(0.5, prog < 0.45 ? '#1B3A70' : '#7A2008');
      bg.addColorStop(1, '#FF6A14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Fast vertical atmospheric streaks rushing UPWARD (gives visceral sensation of falling DOWN!)
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.stars) {
        const sx = s.x * w;
        const sy = ((s.y - t * (1.8 + prog * 1.4) * s.z + 100) % 1) * h;
        const streakLen = (14 + prog * 36 + bass * 20) * s.z;
        ctx.strokeStyle = prog > 0.35
          ? `rgba(255, ${140 + Math.floor(s.z * 90)}, 70, ${0.4 + beat * 0.35})`
          : `rgba(180, 225, 255, ${0.45 + high * 0.35})`;
        ctx.lineWidth = s.size * 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy + streakLen);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else if (this.act === 'impact') {
      // Dusty dark crater ground environment illuminated by impact flash
      const flash = Math.exp(-this.actTime * 2.2);
      ctx.fillStyle = `rgb(${Math.floor(14 + flash * 235)}, ${Math.floor(12 + flash * 225)}, ${Math.floor(14 + flash * 210)})`;
      ctx.fillRect(0, 0, w, h);
    } else {
      // Act 4 (`cracked`): Dark dramatic void/crater walls so the pure WHITE light bleeding from the cube dominates!
      const bg = ctx.createRadialGradient(w * this.cornerX, h * 0.62, 12, w * this.cornerX, h * 0.62, w * 0.72);
      bg.addColorStop(0, `rgba(255, 255, 255, ${0.22 + beat * 0.25})`);
      bg.addColorStop(0.4, `rgba(180, 200, 220, ${0.08 + mid * 0.1})`);
      bg.addColorStop(1, '#020306');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _drawCracksAndLight(ctx, cx, topY, spanW, spanH, openness, beat, bass, fullGlow) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const pulse = fullGlow ? (0.8 + beat * 0.45 + bass * 0.3) : 0.75;

    for (const crack of this.cracks) {
      const pts = crack.pts;
      // Draw jagged fracture path scaled to cube dimensions
      const tracePath = () => {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const px = cx + pts[i].x * spanW;
          const py = topY + pts[i].y * spanH;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      };

      // 1. Dark recessed stone shadow lip along the fracture
      tracePath();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.lineWidth = (crack.isSpine ? 7 : 4.5) * openness + 2;
      ctx.stroke();

      // 2. Wide soft white bloom bleeding out across the stone surface
      ctx.globalCompositeOperation = 'lighter';
      tracePath();
      ctx.strokeStyle = `rgba(235, 248, 255, ${Math.min(0.85, 0.35 * openness * pulse)})`;
      ctx.lineWidth = (crack.isSpine ? 22 : 14) * openness * pulse;
      ctx.stroke();

      // 3. Blinding pure #FFFFFF core fissure opening slightly on every kick!
      tracePath();
      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, 0.95 * pulse)})`;
      ctx.lineWidth = (crack.isSpine ? 4.8 : 2.8) * openness * (0.85 + beat * 0.45);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  _drawReentrySparks(ctx, w, h, cx, topY, t, bass, beat) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sp of this.sparks) {
      const life = ((sp.y - t * sp.speed + 100) % 1);
      const sx = cx + sp.x * w + Math.sin(t * 6 + sp.drift * 20) * 14 * (1 - life);
      const sy = topY + life * (h - topY);
      const alpha = (1 - life) * (0.7 + beat * 0.3);
      ctx.fillStyle = `rgba(255, ${160 + Math.floor((1 - life) * 95)}, 60, ${alpha})`;
      ctx.fillRect(sx, sy, sp.size, sp.size * (2.5 + bass * 3));
    }
    ctx.restore();
  }

  _drawImpactShockwave(ctx, w, h, cx, bass) {
    const p = Math.min(1, this.actTime / 2.4);
    const radius = p * w * 0.85;
    const alpha = (1 - p) * 0.9;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 240, 215, ${alpha})`;
    ctx.lineWidth = (1 - p) * (24 + bass * 18);
    ctx.beginPath();
    ctx.arc(cx, h * 0.82, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Billowing dust ring
    ctx.strokeStyle = `rgba(210, 190, 170, ${alpha * 0.55})`;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(cx, h * 0.88, radius * 0.72, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawVolumetricLightSpill(ctx, w, h, cx, topY, openness, t, beat, bass, drop) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rays = 12;
    const originY = topY + (h - topY) * 0.45;
    const intensity = openness * (0.55 + beat * 0.45 + bass * 0.35 + drop * 0.5);

    for (let i = 0; i < rays; i++) {
      const ang = (i / rays) * Math.PI * 2 + Math.sin(t * 0.35 + i) * 0.08;
      const spread = 0.08 + beat * 0.04;
      const dist = w * (0.65 + beat * 0.25);
      const grad = ctx.createRadialGradient(cx, originY, 4, cx, originY, dist);
      grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.65, 0.34 * intensity)})`);
      grad.addColorStop(0.45, `rgba(235, 245, 255, ${Math.min(0.32, 0.14 * intensity)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, originY);
      ctx.lineTo(cx + Math.cos(ang - spread) * dist, originY + Math.sin(ang - spread) * dist);
      ctx.lineTo(cx + Math.cos(ang + spread) * dist, originY + Math.sin(ang + spread) * dist);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

// Fast deterministic 2D value noise for basalt stone rock texture
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
