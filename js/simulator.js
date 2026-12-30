/**
 * LumaMap — Multi-Projector (1–4) 3D Rave Stage + Single Off-Axis GoPro Simulator
 * Models a wide warehouse rave stage (angled left/right walls, wide backdrop,
 * DJ booth + deck riser, left/right subwoofer stacks, overhead truss header)
 * illuminated simultaneously by 1, 2, 3, or 4 differently positioned projectors
 * with realistic overlap zones and shadows!
 */

const PROJECTOR_RIG_CONFIGS = {
  1: [
    { id: 1, name: 'P1 Main Center', pos: { x: -0.05, y: 1.42, z: 0.0 }, target: { x: 0.0, y: 1.18, z: 4.8 }, fovX: 1.04 }
  ],
  2: [
    // Overlapping dual-projector panorama across the whole wide stage!
    { id: 1, name: 'P1 Left Wing + Center', pos: { x: -1.15, y: 1.52, z: 0.15 }, target: { x: -0.82, y: 1.15, z: 4.5 }, fovX: 0.92 },
    { id: 2, name: 'P2 Center + Right Wing', pos: { x: 1.15, y: 1.52, z: 0.15 }, target: { x: 0.82, y: 1.15, z: 4.5 }, fovX: 0.92 }
  ],
  3: [
    { id: 1, name: 'P1 Left Wall + Stack', pos: { x: -1.35, y: 1.48, z: 0.2 }, target: { x: -1.35, y: 1.08, z: 4.4 }, fovX: 0.82 },
    { id: 2, name: 'P2 Center Booth + Backdrop', pos: { x: 0.0, y: 1.55, z: 0.1 }, target: { x: 0.0, y: 1.18, z: 4.6 }, fovX: 0.82 },
    { id: 3, name: 'P3 Right Wall + Stack', pos: { x: 1.35, y: 1.48, z: 0.2 }, target: { x: 1.35, y: 1.08, z: 4.4 }, fovX: 0.82 }
  ],
  4: [
    { id: 1, name: 'P1 Left Wall + Stack', pos: { x: -1.45, y: 1.38, z: 0.2 }, target: { x: -1.42, y: 1.05, z: 4.4 }, fovX: 0.80 },
    { id: 2, name: 'P2 Center DJ Booth', pos: { x: 0.0, y: 1.32, z: 0.25 }, target: { x: 0.0, y: 0.92, z: 4.4 }, fovX: 0.78 },
    { id: 3, name: 'P3 Right Wall + Stack', pos: { x: 1.45, y: 1.38, z: 0.2 }, target: { x: 1.42, y: 1.05, z: 4.4 }, fovX: 0.80 },
    { id: 4, name: 'P4 Upper Arch & Canopy', pos: { x: 0.0, y: 1.85, z: 0.15 }, target: { x: 0.0, y: 2.18, z: 4.3 }, fovX: 1.05 }
  ]
};

export class RoomSimulator {
  constructor(width = 320, height = 180, projectorCount = 2) {
    this.width = width;
    this.height = height;
    this.projectorCount = projectorCount;

    const len = width * height;
    this.ambient = new Float32Array(len);
    this.surfaceTag = new Uint8Array(len);
    // Per-projector precomputed UV + albedo lookup arrays
    this.projMaps = [];

    this.projReadCanvas = document.createElement('canvas');
    this.projReadCanvas.width = 320;
    this.projReadCanvas.height = 180;
    this.projReadCtx = this.projReadCanvas.getContext('2d', { willReadFrequently: true });

    this.outCanvas = document.createElement('canvas');
    this.outCanvas.width = width;
    this.outCanvas.height = height;
    this.outCtx = this.outCanvas.getContext('2d', { willReadFrequently: true });

    this._buildScene(projectorCount);
  }

  setProjectorCount(count) {
    const clamped = Math.min(4, Math.max(1, count));
    if (clamped === this.projectorCount && this.projMaps.length === clamped) return;
    this.projectorCount = clamped;
    this._buildScene(clamped);
  }

  getProjectorConfigs() {
    return PROJECTOR_RIG_CONFIGS[this.projectorCount] || PROJECTOR_RIG_CONFIGS[1];
  }

  _buildScene(projectorCount) {
    const len = this.width * this.height;
    const configs = PROJECTOR_RIG_CONFIGS[projectorCount] || PROJECTOR_RIG_CONFIGS[1];

    // Single wide-angle GoPro seeing the entire warehouse stage from slightly off-axis
    const camPos = { x: 0.65, y: 1.62, z: -0.35 };
    const camTarget = { x: 0.0, y: 1.18, z: 4.6 };
    const camBasis = makeCameraBasis(camPos, camTarget);

    const boxes = [
      // Main DJ Booth (center foreground)
      { id: 1, min: [-0.95, 0.0, 3.15], max: [0.95, 1.05, 3.85], albedo: 0.92 },
      // Booth Top Deck Riser
      { id: 2, min: [-0.62, 1.05, 3.25], max: [0.62, 1.32, 3.72], albedo: 0.78 },
      // Left Subwoofer & Speaker Stack
      { id: 3, min: [-2.22, 0.0, 3.35], max: [-1.35, 1.72, 4.05], albedo: 0.84 },
      // Right Subwoofer & Speaker Stack
      { id: 4, min: [1.35, 0.0, 3.35], max: [2.22, 1.72, 4.05], albedo: 0.84 },
      // Overhead Wide Stage Header / Truss Fascia
      { id: 5, min: [-2.55, 2.22, 3.55], max: [2.55, 2.72, 4.05], albedo: 0.95 },
      // Center Geometric Backdrop Panel
      { id: 6, min: [-1.05, 1.38, 4.62], max: [1.05, 2.15, 4.85], albedo: 0.96 }
    ];

    const planes = [
      { id: 7, p: [0, 0, 5.0], n: [0, 0, -1], albedo: 0.72 },
      { id: 8, p: [-2.95, 0, 4.0], n: [0.92, 0, -0.39], albedo: 0.68 },
      { id: 9, p: [2.95, 0, 4.0], n: [-0.92, 0, -0.39], albedo: 0.68 },
      { id: 10, p: [0, 0, 0], n: [0, 1, 0], albedo: 0.24 }
    ];

    const trace = (origin, dir) => {
      let bestT = 1e9, hitId = 0, hitAlbedo = 0, hitNormal = [0, 0, -1];
      for (const b of boxes) {
        const res = intersectBox(origin, dir, b.min, b.max);
        if (res && res.t > 0.01 && res.t < bestT) {
          bestT = res.t; hitId = b.id; hitAlbedo = b.albedo; hitNormal = res.normal;
        }
      }
      for (const pl of planes) {
        const denom = dot(dir, pl.n);
        if (denom < -1e-5) {
          const t = dot(sub(pl.p, origin), pl.n) / denom;
          if (t > 0.01 && t < bestT) {
            bestT = t; hitId = pl.id; hitAlbedo = pl.albedo; hitNormal = pl.n;
          }
        }
      }
      if (!hitId) return null;
      return {
        t: bestT, id: hitId, albedo: hitAlbedo, normal: hitNormal,
        point: [origin[0] + dir[0] * bestT, origin[1] + dir[1] * bestT, origin[2] + dir[2] * bestT]
      };
    };

    const projPrecomp = configs.map(cfg => ({
      id: cfg.id,
      origin: [cfg.pos.x, cfg.pos.y, cfg.pos.z],
      basis: makeCameraBasis(cfg.pos, cfg.target),
      tanHalfX: Math.tan(cfg.fovX * 0.5),
      tanHalfY: Math.tan(cfg.fovX * (9 / 16) * 0.5),
      projU: new Float32Array(len).fill(-1),
      projV: new Float32Array(len).fill(-1),
      albedo: new Float32Array(len)
    }));

    const camFovX = 1.28; // GoPro Wide covering multi-projector stage
    const camFovY = camFovX * (this.height / this.width);
    const camOrigin = [camPos.x, camPos.y, camPos.z];
    const lightDir = normalize([-0.25, 0.85, -0.45]);

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const ndcX = (x + 0.5) / this.width * 2 - 1;
        const ndcY = 1 - (y + 0.5) / this.height * 2;
        const distScale = 1 + 0.045 * (ndcX * ndcX + ndcY * ndcY);
        const sx = ndcX * distScale * Math.tan(camFovX * 0.5);
        const sy = ndcY * distScale * Math.tan(camFovY * 0.5);

        const rayDir = normalize([
          camBasis.forward[0] + camBasis.right[0] * sx + camBasis.up[0] * sy,
          camBasis.forward[1] + camBasis.right[1] * sx + camBasis.up[1] * sy,
          camBasis.forward[2] + camBasis.right[2] * sx + camBasis.up[2] * sy
        ]);

        const hit = trace(camOrigin, rayDir);
        if (!hit) {
          this.ambient[idx] = 0;
          continue;
        }

        this.surfaceTag[idx] = hit.id;
        this.ambient[idx] = hit.albedo * Math.max(0.15, dot(hit.normal, lightDir)) * 24;

        // Project hit point into EVERY active projector (with per-projector shadow rays!)
        for (const p of projPrecomp) {
          const toHit = sub(hit.point, p.origin);
          const distToProj = Math.sqrt(dot(toHit, toHit));
          const pDir = [toHit[0] / distToProj, toHit[1] / distToProj, toHit[2] / distToProj];
          const zLocal = dot(toHit, p.basis.forward);
          if (zLocal <= 0.1) continue;

          const u = 0.5 + (dot(toHit, p.basis.right) / (zLocal * p.tanHalfX)) * 0.5;
          const v = 0.5 - (dot(toHit, p.basis.up) / (zLocal * p.tanHalfY)) * 0.5;
          if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;

          const shadowHit = trace(p.origin, pDir);
          if (!shadowHit || shadowHit.t < distToProj - 0.04) continue;

          const incidence = Math.max(0.08, dot(hit.normal, [-pDir[0], -pDir[1], -pDir[2]]));
          const falloff = Math.min(1.0, 14.5 / (distToProj * distToProj));
          p.projU[idx] = u;
          p.projV[idx] = v;
          p.albedo[idx] = Math.min(1.0, hit.albedo * incidence * falloff * 1.12);
        }
      }
    }

    this.projMaps = projPrecomp;
  }

  /**
   * Renders what the GoPro sees when an array of projector canvases `[canvasP1, canvasP2, ...]`
   * illuminate the 3D rave stage simultaneously (physical light adds across overlapping projectors!).
   */
  renderCameraView(projectorCanvases, addNoise = true) {
    const list = Array.isArray(projectorCanvases) ? projectorCanvases : [projectorCanvases];
    const pw = this.projReadCanvas.width;
    const ph = this.projReadCanvas.height;

    const pDataList = list.map((c) => {
      if (!c) return null;
      this.projReadCtx.drawImage(c, 0, 0, pw, ph);
      return this.projReadCtx.getImageData(0, 0, pw, ph).data;
    });

    const outImg = this.outCtx.createImageData(this.width, this.height);
    const out = outImg.data;
    const len = this.width * this.height;
    const count = Math.min(this.projMaps.length, pDataList.length);

    for (let i = 0, p = 0; i < len; i++, p += 4) {
      const amb = this.ambient[i];
      let r = amb;
      let g = amb * 1.02;
      let b = amb * 1.08;

      // Additive physical light contribution from each active projector
      for (let k = 0; k < count; k++) {
        const pd = pDataList[k];
        if (!pd) continue;
        const pm = this.projMaps[k];
        const u = pm.projU[i];
        if (u < 0) continue;

        const px = Math.min(pw - 1, (u * pw) | 0);
        const py = Math.min(ph - 1, (pm.projV[i] * ph) | 0);
        const pi = (py * pw + px) * 4;
        const gain = pm.albedo[i];

        r += pd[pi] * gain;
        g += pd[pi + 1] * gain;
        b += pd[pi + 2] * gain;
      }

      if (addNoise) {
        const n = (Math.random() - 0.5) * 4;
        r += n; g += n; b += n;
      }

      out[p]     = r < 0 ? 0 : r > 255 ? 255 : r;
      out[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      out[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      out[p + 3] = 255;
    }

    this.outCtx.putImageData(outImg, 0, 0);
    return { canvas: this.outCanvas, imageData: outImg };
  }
}

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function normalize(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
function makeCameraBasis(pos, target) {
  const forward = normalize([target.x - pos.x, target.y - pos.y, target.z - pos.z]);
  const right = normalize(cross(forward, [0, 1, 0]));
  return { forward, right, up: cross(right, forward) };
}
function intersectBox(ro, rd, bmin, bmax) {
  let tmin = -1e9, tmax = 1e9, hitAxis = 0, hitSign = 1;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(rd[a]) < 1e-8) {
      if (ro[a] < bmin[a] || ro[a] > bmax[a]) return null;
    } else {
      const inv = 1 / rd[a];
      let t1 = (bmin[a] - ro[a]) * inv, t2 = (bmax[a] - ro[a]) * inv, sign = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
      if (t1 > tmin) { tmin = t1; hitAxis = a; hitSign = sign; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  if (tmin < 0) return null;
  const normal = [0, 0, 0]; normal[hitAxis] = hitSign;
  return { t: tmin, normal };
}
