/**
 * LumaMap — 3D Rave Stage Projector + Off-Axis GoPro Simulator
 * Renders a realistic multi-depth rave room (angled side walls, main backdrop,
 * DJ booth, left/right speaker stacks, and overhead geometric arch) from an
 * off-axis camera viewpoint, illuminated by whatever canvas is on the projector.
 */

export class RoomSimulator {
  constructor(width = 320, height = 180) {
    this.width = width;
    this.height = height;

    // Precomputed per-camera-pixel scene buffers
    const len = width * height;
    this.projU = new Float32Array(len); // projector U (0..1), -1 if shadowed/outside
    this.projV = new Float32Array(len); // projector V (0..1)
    this.albedo = new Float32Array(len); // base surface reflectance (0..1)
    this.ambient = new Float32Array(len); // room ambient brightness
    this.surfaceTag = new Uint8Array(len); // ground-truth geometry piece ID

    // Scratch canvas for reading projector pixels
    this.projReadCanvas = document.createElement('canvas');
    this.projReadCanvas.width = 320;
    this.projReadCanvas.height = 180;
    this.projReadCtx = this.projReadCanvas.getContext('2d', { willReadFrequently: true });

    this.outCanvas = document.createElement('canvas');
    this.outCanvas.width = width;
    this.outCanvas.height = height;
    this.outCtx = this.outCanvas.getContext('2d', { willReadFrequently: true });

    this._buildScene();
  }

  _buildScene() {
    // Define 3D stage geometry in meters:
    // Room center at (0, 0, 0), back wall at z = 5.0
    // Projector mounted at (0.0, 1.45, 0.0), aiming toward (0, 1.15, 5.0)
    // Off-axis GoPro mounted at (0.95, 1.65, 0.25), aiming toward (-0.05, 1.15, 4.6)
    const camPos = { x: 0.92, y: 1.55, z: 0.22 };
    const camTarget = { x: -0.04, y: 1.18, z: 4.7 };

    const projPos = { x: -0.05, y: 1.42, z: 0.0 };
    const projTarget = { x: 0.0, y: 1.18, z: 4.8 };

    const camBasis = makeCameraBasis(camPos, camTarget);
    const projBasis = makeCameraBasis(projPos, projTarget);

    // 3D geometric surfaces (axis-aligned boxes & angled planes)
    const boxes = [
      // Main DJ Booth (center foreground)
      { id: 1, min: [-0.95, 0.0, 3.15], max: [0.95, 1.05, 3.85], albedo: 0.92 },
      // Booth Top Deck Riser
      { id: 2, min: [-0.62, 1.05, 3.25], max: [0.62, 1.32, 3.72], albedo: 0.78 },
      // Left Subwoofer & Speaker Stack
      { id: 3, min: [-2.15, 0.0, 3.35], max: [-1.32, 1.68, 4.05], albedo: 0.84 },
      // Right Subwoofer & Speaker Stack
      { id: 4, min: [1.32, 0.0, 3.35], max: [2.15, 1.68, 4.05], albedo: 0.84 },
      // Overhead Geometric Stage Header / Truss Fascia
      { id: 5, min: [-2.25, 2.22, 3.55], max: [2.25, 2.68, 4.05], albedo: 0.95 },
      // Center Diamond / Geometric Backdrop Panel
      { id: 6, min: [-1.05, 1.38, 4.62], max: [1.05, 2.15, 4.85], albedo: 0.96 }
    ];

    // Room planes: Back wall (z=5.0), Left angled wall, Right angled wall, Floor (y=0)
    const planes = [
      { id: 7, p: [0, 0, 5.0], n: [0, 0, -1], albedo: 0.72 }, // Back wall
      { id: 8, p: [-2.75, 0, 4.0], n: [0.92, 0, -0.39], albedo: 0.66 }, // Left angled wall
      { id: 9, p: [2.75, 0, 4.0], n: [-0.92, 0, -0.39], albedo: 0.66 }, // Right angled wall
      { id: 10, p: [0, 0, 0], n: [0, 1, 0], albedo: 0.25 } // Floor
    ];

    const camFovX = 1.18; // GoPro linear wide
    const camFovY = camFovX * (this.height / this.width);
    const projFovX = 0.96; // Standard throw projector
    const projFovY = projFovX * (9 / 16);

    const trace = (origin, dir) => {
      let bestT = 1e9;
      let hitId = 0;
      let hitAlbedo = 0;
      let hitNormal = [0, 0, -1];

      for (const b of boxes) {
        const res = intersectBox(origin, dir, b.min, b.max);
        if (res && res.t > 0.01 && res.t < bestT) {
          bestT = res.t;
          hitId = b.id;
          hitAlbedo = b.albedo;
          hitNormal = res.normal;
        }
      }
      for (const pl of planes) {
        const denom = dot(dir, pl.n);
        if (denom < -1e-5) {
          const t = dot(sub(pl.p, origin), pl.n) / denom;
          if (t > 0.01 && t < bestT) {
            bestT = t;
            hitId = pl.id;
            hitAlbedo = pl.albedo;
            hitNormal = pl.n;
          }
        }
      }
      if (hitId === 0) return null;
      return {
        t: bestT,
        id: hitId,
        albedo: hitAlbedo,
        normal: hitNormal,
        point: [
          origin[0] + dir[0] * bestT,
          origin[1] + dir[1] * bestT,
          origin[2] + dir[2] * bestT
        ]
      };
    };

    const camOrigin = [camPos.x, camPos.y, camPos.z];
    const projOrigin = [projPos.x, projPos.y, projPos.z];

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const ndcX = (x + 0.5) / this.width * 2 - 1;
        const ndcY = 1 - (y + 0.5) / this.height * 2;

        // Slight GoPro barrel distortion for realism
        const r2 = ndcX * ndcX + ndcY * ndcY;
        const distScale = 1 + 0.045 * r2;
        const sx = ndcX * distScale * Math.tan(camFovX * 0.5);
        const sy = ndcY * distScale * Math.tan(camFovY * 0.5);

        const rayDir = normalize([
          camBasis.forward[0] + camBasis.right[0] * sx + camBasis.up[0] * sy,
          camBasis.forward[1] + camBasis.right[1] * sx + camBasis.up[1] * sy,
          camBasis.forward[2] + camBasis.right[2] * sx + camBasis.up[2] * sy
        ]);

        const hit = trace(camOrigin, rayDir);
        if (!hit) {
          this.projU[idx] = -1;
          this.projV[idx] = -1;
          continue;
        }

        this.surfaceTag[idx] = hit.id;
        // Subtle directional room ambient lighting so room structure is visible in camera view
        const lightDir = normalize([-0.3, 0.85, -0.45]);
        const nDotL = Math.max(0.15, dot(hit.normal, lightDir));
        this.ambient[idx] = hit.albedo * nDotL * 26;

        // Check visibility from projector (shadow test + projector UV coordinates)
        const toHit = sub(hit.point, projOrigin);
        const distToProj = Math.sqrt(dot(toHit, toHit));
        const projRayDir = [toHit[0] / distToProj, toHit[1] / distToProj, toHit[2] / distToProj];

        const zLocal = dot(toHit, projBasis.forward);
        if (zLocal <= 0.1) {
          this.projU[idx] = -1;
          continue;
        }
        const xLocal = dot(toHit, projBasis.right);
        const yLocal = dot(toHit, projBasis.up);
        const u = 0.5 + (xLocal / (zLocal * Math.tan(projFovX * 0.5))) * 0.5;
        const v = 0.5 - (yLocal / (zLocal * Math.tan(projFovY * 0.5))) * 0.5;

        if (u < 0 || u >= 1 || v < 0 || v >= 1) {
          this.projU[idx] = -1;
          continue;
        }

        // Shadow ray from projector to surface point
        const shadowHit = trace(projOrigin, projRayDir);
        if (!shadowHit || shadowHit.t < distToProj - 0.04) {
          // Occluded by foreground booth/speakers -> realistic projector shadow!
          this.projU[idx] = -1;
          continue;
        }

        const incidence = Math.max(0.08, dot(hit.normal, [-projRayDir[0], -projRayDir[1], -projRayDir[2]]));
        const falloff = Math.min(1.0, 14.0 / (distToProj * distToProj));
        this.projU[idx] = u;
        this.projV[idx] = v;
        this.albedo[idx] = Math.min(1.0, hit.albedo * incidence * falloff * 1.15);
      }
    }
  }

  /**
   * Renders what the off-axis GoPro sees when `projectorCanvas` is illuminating the 3D rave room.
   */
  renderCameraView(projectorCanvas, addNoise = true) {
    const pw = this.projReadCanvas.width;
    const ph = this.projReadCanvas.height;
    this.projReadCtx.drawImage(projectorCanvas, 0, 0, pw, ph);
    const pData = this.projReadCtx.getImageData(0, 0, pw, ph).data;

    const outImg = this.outCtx.createImageData(this.width, this.height);
    const out = outImg.data;
    const len = this.width * this.height;

    for (let i = 0, p = 0; i < len; i++, p += 4) {
      const amb = this.ambient[i];
      let r = amb;
      let g = amb * 1.02;
      let b = amb * 1.08;

      const u = this.projU[i];
      if (u >= 0) {
        const v = this.projV[i];
        const px = Math.min(pw - 1, (u * pw) | 0);
        const py = Math.min(ph - 1, (v * ph) | 0);
        const pi = (py * pw + px) * 4;
        const gain = this.albedo[i];

        r += pData[pi] * gain;
        g += pData[pi + 1] * gain;
        b += pData[pi + 2] * gain;
      }

      if (addNoise) {
        const n = (Math.random() - 0.5) * 4;
        r += n;
        g += n;
        b += n;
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

// --- Minimal 3D vector math helpers ---
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}
function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function makeCameraBasis(pos, target) {
  const forward = normalize([target.x - pos.x, target.y - pos.y, target.z - pos.z]);
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  return { forward, right, up };
}
function intersectBox(ro, rd, bmin, bmax) {
  let tmin = -1e9, tmax = 1e9;
  let hitAxis = 0, hitSign = 1;

  for (let a = 0; a < 3; a++) {
    if (Math.abs(rd[a]) < 1e-8) {
      if (ro[a] < bmin[a] || ro[a] > bmax[a]) return null;
    } else {
      const inv = 1 / rd[a];
      let t1 = (bmin[a] - ro[a]) * inv;
      let t2 = (bmax[a] - ro[a]) * inv;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1; t1 = t2; t2 = tmp;
        sign = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        hitAxis = a;
        hitSign = sign;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  if (tmin < 0) return null;
  const normal = [0, 0, 0];
  normal[hitAxis] = hitSign;
  return { t: tmin, normal };
}
