/**
 * LumaMap — Multi-Projector Complementary Gray-Code Structured Light Engine
 * Performs uncalibrated Camera <-> Multi-Projector correspondence mapping,
 * 3D geometry-discontinuity + Sobel edge extraction, automatic surface segmentation,
 * and gamma-corrected overlap edge-blending across 1–4 projectors using a single camera.
 */

export function binaryToGray(n) {
  return n ^ (n >> 1);
}

export function grayToBinary(g) {
  let b = g;
  for (let shift = 1; shift < 16; shift <<= 1) {
    b ^= (b >> shift);
  }
  return b;
}

/**
 * Generates the sequence of complementary (normal + inverse) Gray-code patterns.
 */
export function buildScanSequence(bitsX = 7, bitsY = 6) {
  const sequence = [
    { type: 'white', label: 'Reference White' },
    { type: 'black', label: 'Reference Black' }
  ];
  for (let bit = bitsX - 1; bit >= 0; bit--) {
    sequence.push({ type: 'x', bit, invert: false, label: `Horizontal Bit ${bit + 1}/${bitsX}` });
    sequence.push({ type: 'x', bit, invert: true, label: `Horizontal Bit ${bit + 1}/${bitsX} (Inv)` });
  }
  for (let bit = bitsY - 1; bit >= 0; bit--) {
    sequence.push({ type: 'y', bit, invert: false, label: `Vertical Bit ${bit + 1}/${bitsY}` });
    sequence.push({ type: 'y', bit, invert: true, label: `Vertical Bit ${bit + 1}/${bitsY} (Inv)` });
  }
  return sequence;
}

/**
 * Draws a single structured-light pattern onto a projector canvas.
 */
export function drawPattern(ctx, width, height, pattern, bitsX = 7, bitsY = 6) {
  if (pattern.type === 'white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (pattern.type === 'black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#FFFFFF';

  if (pattern.type === 'x') {
    const cols = 1 << bitsX;
    const colW = width / cols;
    for (let c = 0; c < cols; c++) {
      const g = binaryToGray(c);
      let isWhite = ((g >> pattern.bit) & 1) === 1;
      if (pattern.invert) isWhite = !isWhite;
      if (isWhite) {
        const x0 = Math.floor(c * colW);
        const x1 = Math.ceil((c + 1) * colW);
        ctx.fillRect(x0, 0, x1 - x0, height);
      }
    }
  } else if (pattern.type === 'y') {
    const rows = 1 << bitsY;
    const rowH = height / rows;
    for (let r = 0; r < rows; r++) {
      const g = binaryToGray(r);
      let isWhite = ((g >> pattern.bit) & 1) === 1;
      if (pattern.invert) isWhite = !isWhite;
      if (isWhite) {
        const y0 = Math.floor(r * rowH);
        const y1 = Math.ceil((r + 1) * rowH);
        ctx.fillRect(0, y0, width, y1 - y0);
      }
    }
  }
}

/**
 * Extracts Rec. 709 grayscale luminance array from an ImageData buffer.
 */
export function extractLuma(imageData) {
  const { data, width, height } = imageData;
  const luma = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = (data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722) | 0;
  }
  return luma;
}

/**
 * Decodes captured camera frames for ONE projector into camera-space and projector-space maps.
 */
export function decodeStructuredLight({
  frames,
  camW,
  camH,
  bitsX = 7,
  bitsY = 6,
  projMapW = 320,
  projMapH = 180,
  contrastThreshold = 22,
  projectorId = 1
}) {
  const gridX = 1 << bitsX;
  const gridY = 1 << bitsY;
  const camPixels = camW * camH;

  let whiteLuma = null;
  let blackLuma = null;
  const xPos = new Array(bitsX);
  const xNeg = new Array(bitsX);
  const yPos = new Array(bitsY);
  const yNeg = new Array(bitsY);

  for (const f of frames) {
    const p = f.pattern;
    if (p.type === 'white') whiteLuma = f.luma;
    else if (p.type === 'black') blackLuma = f.luma;
    else if (p.type === 'x') (p.invert ? xNeg : xPos)[p.bit] = f.luma;
    else if (p.type === 'y') (p.invert ? yNeg : yPos)[p.bit] = f.luma;
  }

  const camValid = new Uint8Array(camPixels);
  const camProjX = new Float32Array(camPixels);
  const camProjY = new Float32Array(camPixels);
  let validCount = 0;

  for (let i = 0; i < camPixels; i++) {
    const diff = whiteLuma[i] - blackLuma[i];
    if (diff < contrastThreshold) continue;

    let gx = 0;
    let gy = 0;
    let uncertain = 0;

    for (let b = 0; b < bitsX; b++) {
      const delta = xPos[b][i] - xNeg[b][i];
      if (Math.abs(delta) < 3) uncertain++;
      if (delta > 0) gx |= (1 << b);
    }
    for (let b = 0; b < bitsY; b++) {
      const delta = yPos[b][i] - yNeg[b][i];
      if (Math.abs(delta) < 3) uncertain++;
      if (delta > 0) gy |= (1 << b);
    }

    if (uncertain > 2) continue;

    camValid[i] = 1;
    camProjX[i] = (grayToBinary(gx) + 0.5) / gridX;
    camProjY[i] = (grayToBinary(gy) + 0.5) / gridY;
    validCount++;
  }

  // Compute 3D geometry discontinuities + visual luminance edges in camera space
  const camEdges = new Uint8Array(camPixels);
  const camBoundary = new Uint8Array(camPixels);
  const jumpThreshX = 2.6 / gridX;
  const jumpThreshY = 2.6 / gridY;

  for (let y = 1; y < camH - 1; y++) {
    for (let x = 1; x < camW - 1; x++) {
      const idx = y * camW + x;
      if (!camValid[idx]) continue;

      const px = camProjX[idx];
      const py = camProjY[idx];
      let maxJump = 0;
      let missingNeighbor = false;
      const nIdx = [idx - 1, idx + 1, idx - camW, idx + camW];
      for (let k = 0; k < 4; k++) {
        const ni = nIdx[k];
        if (!camValid[ni]) {
          missingNeighbor = true;
        } else {
          const dx = Math.abs(px - camProjX[ni]);
          const dy = Math.abs(py - camProjY[ni]);
          const jump = Math.max(dx / jumpThreshX, dy / jumpThreshY);
          if (jump > maxJump) maxJump = jump;
        }
      }

      const tl = whiteLuma[idx - camW - 1];
      const t  = whiteLuma[idx - camW];
      const tr = whiteLuma[idx - camW + 1];
      const l  = whiteLuma[idx - 1];
      const r  = whiteLuma[idx + 1];
      const bl = whiteLuma[idx + camW - 1];
      const b  = whiteLuma[idx + camW];
      const br = whiteLuma[idx + camW + 1];
      const gxL = -tl - 2 * l - bl + tr + 2 * r + br;
      const gyL = -tl - 2 * t - tr + bl + 2 * b + br;
      const lumaGrad = Math.sqrt(gxL * gxL + gyL * gyL) / 4;

      const geomStrength = missingNeighbor ? 255 : Math.min(255, maxJump * 130);
      const combined = Math.min(255, Math.max(geomStrength, lumaGrad * 2.1));
      camEdges[idx] = combined > 42 ? combined : 0;

      if (missingNeighbor || maxJump > 0.95 || lumaGrad > 28) {
        camBoundary[idx] = 1;
      }
    }
  }

  // Dilate boundary by 1px for crisp region splitting
  const splitMask = new Uint8Array(camPixels);
  for (let y = 1; y < camH - 1; y++) {
    for (let x = 1; x < camW - 1; x++) {
      const idx = y * camW + x;
      if (camBoundary[idx] || camBoundary[idx - 1] || camBoundary[idx + 1] || camBoundary[idx - camW] || camBoundary[idx + camW]) {
        splitMask[idx] = 1;
      }
    }
  }

  // Connected-component segmentation in camera space
  const camSurfaceRaw = new Int32Array(camPixels);
  const regions = [];
  const queue = new Int32Array(camPixels);
  let nextLabel = 1;
  const minRegionPixels = Math.max(35, Math.floor(validCount * 0.006));

  for (let i = 0; i < camPixels; i++) {
    if (!camValid[i] || splitMask[i] || camSurfaceRaw[i] !== 0) continue;

    let head = 0, tail = 0;
    queue[tail++] = i;
    camSurfaceRaw[i] = nextLabel;

    let count = 0;
    let sumCx = 0, sumCy = 0;
    let sumPx = 0, sumPy = 0;
    let minPx = 1, maxPx = 0, minPy = 1, maxPy = 0;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % camW;
      const cy = (cur / camW) | 0;
      const px = camProjX[cur];
      const py = camProjY[cur];

      count++;
      sumCx += cx; sumCy += cy;
      sumPx += px; sumPy += py;
      if (px < minPx) minPx = px; if (px > maxPx) maxPx = px;
      if (py < minPy) minPy = py; if (py > maxPy) maxPy = py;

      if (cx > 0 && camValid[cur - 1] && !splitMask[cur - 1] && camSurfaceRaw[cur - 1] === 0) { camSurfaceRaw[cur - 1] = nextLabel; queue[tail++] = cur - 1; }
      if (cx < camW - 1 && camValid[cur + 1] && !splitMask[cur + 1] && camSurfaceRaw[cur + 1] === 0) { camSurfaceRaw[cur + 1] = nextLabel; queue[tail++] = cur + 1; }
      if (cy > 0 && camValid[cur - camW] && !splitMask[cur - camW] && camSurfaceRaw[cur - camW] === 0) { camSurfaceRaw[cur - camW] = nextLabel; queue[tail++] = cur - camW; }
      if (cy < camH - 1 && camValid[cur + camW] && !splitMask[cur + camW] && camSurfaceRaw[cur + camW] === 0) { camSurfaceRaw[cur + camW] = nextLabel; queue[tail++] = cur + camW; }
    }

    if (count >= minRegionPixels) {
      regions.push({
        rawLabel: nextLabel,
        area: count,
        camCenter: { x: sumCx / count / camW, y: sumCy / count / camH },
        projCenter: { x: sumPx / count, y: sumPy / count },
        projBounds: { minX: minPx, maxX: maxPx, minY: minPy, maxY: maxPy }
      });
    }
    nextLabel++;
  }

  regions.sort((a, b) => b.area - a.area);
  const topRegions = regions.slice(0, 12);
  topRegions.sort((a, b) => (a.camCenter.x - b.camCenter.x) + (a.camCenter.y - b.camCenter.y) * 0.35);

  const rawToFinalId = new Map();
  const surfaces = topRegions.map((r, idx) => {
    const id = idx + 1;
    rawToFinalId.set(r.rawLabel, id);
    return {
      id,
      projectorId,
      name: guessSurfaceName(r, idx),
      enabled: true,
      role: assignSurfaceRole(r, idx),
      area: r.area,
      camCenter: r.camCenter,
      projCenter: r.projCenter,
      projBounds: r.projBounds
    };
  });

  // Splat Camera-Space Map -> Projector-Space Maps
  const projLen = projMapW * projMapH;
  const projSurface = new Uint8Array(projLen);
  const projEdge = new Uint8Array(projLen);
  const projValid = new Uint8Array(projLen);
  const projCamU = new Float32Array(projLen);
  const projCamV = new Float32Array(projLen);
  const projCount = new Uint16Array(projLen);
  const projBlend = new Uint8Array(projLen); // 255 = full brightness, <255 = edge-blended overlap
  projBlend.fill(255);
  const projMask = new Uint8Array(projLen);

  const splatR = Math.max(1, Math.ceil(Math.max(projMapW / gridX, projMapH / gridY) * 0.65));

  for (let cy = 0; cy < camH; cy++) {
    for (let cx = 0; cx < camW; cx++) {
      const ci = cy * camW + cx;
      if (!camValid[ci]) continue;

      const px = Math.min(projMapW - 1, Math.max(0, Math.floor(camProjX[ci] * projMapW)));
      const py = Math.min(projMapH - 1, Math.max(0, Math.floor(camProjY[ci] * projMapH)));
      const finalSurf = rawToFinalId.get(camSurfaceRaw[ci]) || 0;
      const edgeVal = camEdges[ci];
      const u = cx / camW;
      const v = cy / camH;

      for (let dy = -splatR; dy <= splatR; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= projMapH) continue;
        for (let dx = -splatR; dx <= splatR; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= projMapW) continue;
          const pi = ny * projMapW + nx;
          projValid[pi] = 1;
          if (finalSurf > 0 && (projSurface[pi] === 0 || (dx === 0 && dy === 0))) {
            projSurface[pi] = finalSurf;
          }
          if (edgeVal > projEdge[pi]) projEdge[pi] = edgeVal;
          projCamU[pi] += u;
          projCamV[pi] += v;
          projCount[pi]++;
        }
      }
    }
  }

  for (let i = 0; i < projLen; i++) {
    if (projCount[i] > 0) {
      projCamU[i] /= projCount[i];
      projCamV[i] /= projCount[i];
    }
  }

  // Hole-fill pass on projSurface (2 iterations)
  for (let pass = 0; pass < 2; pass++) {
    const copy = new Uint8Array(projSurface);
    for (let y = 1; y < projMapH - 1; y++) {
      for (let x = 1; x < projMapW - 1; x++) {
        const i = y * projMapW + x;
        if (!projValid[i] || copy[i] !== 0) continue;
        const n = copy[i - 1] || copy[i + 1] || copy[i - projMapW] || copy[i + projMapW];
        if (n) projSurface[i] = n;
      }
    }
  }

  // Enhance projector-space surface boundary edges
  for (let y = 1; y < projMapH - 1; y++) {
    for (let x = 1; x < projMapW - 1; x++) {
      const i = y * projMapW + x;
      const s = projSurface[i];
      if (s === 0) continue;
      if (
        projSurface[i - 1] !== s ||
        projSurface[i + 1] !== s ||
        projSurface[i - projMapW] !== s ||
        projSurface[i + projMapW] !== s
      ) {
        projEdge[i] = 255;
      }
    }
  }

  return {
    projectorId,
    camW,
    camH,
    projMapW,
    projMapH,
    bitsX,
    bitsY,
    coveragePct: Math.round((validCount / camPixels) * 100),
    validCamPixels: validCount,
    camValid,
    camProjX,
    camProjY,
    camEdges,
    camSurfaceRaw,
    rawToFinalId,
    whiteLuma,
    projValid,
    projSurface,
    projEdge,
    projCamU,
    projCamV,
    projBlend,
    projMask,
    surfaces
  };
}

/**
 * Multi-Projector Unified Room Merge & Automatic Edge-Blending
 * Given an array of decoded single-projector maps (all captured from the SAME camera),
 * computes:
 * 1. Exact overlap regions in shared camera space
 * 2. Smooth distance-from-frustum-border ramp weights per projector
 * 3. Gamma-corrected projector-space blend alpha (`projBlend`) so overlapping projectors
 *    feather seamlessly with zero double-bright seams!
 * 4. Unified room-space combined coverage & overlap stats.
 */
export function buildMultiProjectorRig(projectorMaps, { edgeBlendEnabled = true, blendGamma = 2.1 } = {}) {
  const validMaps = projectorMaps.filter(Boolean);
  if (validMaps.length === 0) return null;

  const camW = validMaps[0].camW;
  const camH = validMaps[0].camH;
  const camLen = camW * camH;

  // Count how many projectors hit each camera pixel
  const camOverlapCount = new Uint8Array(camLen);
  const camCombinedEdges = new Uint8Array(camLen);
  const camCombinedLuma = new Uint8Array(camLen);
  let totalCoveredPixels = 0;
  let overlapPixels = 0;

  for (const m of validMaps) {
    for (let i = 0; i < camLen; i++) {
      if (m.camValid[i]) camOverlapCount[i]++;
      if (m.camEdges[i] > camCombinedEdges[i]) camCombinedEdges[i] = m.camEdges[i];
      if (m.whiteLuma[i] > camCombinedLuma[i]) camCombinedLuma[i] = m.whiteLuma[i];
    }
  }

  for (let i = 0; i < camLen; i++) {
    if (camOverlapCount[i] > 0) totalCoveredPixels++;
    if (camOverlapCount[i] > 1) overlapPixels++;
  }

  // Compute each projector's smooth interior distance weight in camera space
  // Using projector-coordinate proximity to the projector's own [0,1] frustum border!
  // This naturally gives 0 at the projector's physical edge and ramps smoothly inward.
  const camWeights = validMaps.map((m) => {
    const wArr = new Float32Array(camLen);
    for (let i = 0; i < camLen; i++) {
      if (!m.camValid[i]) continue;
      const dx = Math.min(m.camProjX[i], 1 - m.camProjX[i]);
      const dy = Math.min(m.camProjY[i], 1 - m.camProjY[i]);
      // Smooth cosine feather across outer 18% of each projector's edge
      const dist = Math.min(dx, dy);
      const t = Math.min(1, Math.max(0.001, dist / 0.18));
      wArr[i] = 0.5 - 0.5 * Math.cos(Math.PI * t);
    }
    return wArr;
  });

  // Normalize weights at overlap pixels & splat gamma-corrected alpha into each projector's projBlend map
  for (let mi = 0; mi < validMaps.length; mi++) {
    const m = validMaps[mi];
    const projLen = m.projMapW * m.projMapH;
    const blendAccum = new Float32Array(projLen);
    const blendCnt = new Uint16Array(projLen);

    const splatR = Math.max(1, Math.ceil(Math.max(m.projMapW / (1 << m.bitsX), m.projMapH / (1 << m.bitsY)) * 0.7));

    for (let i = 0; i < camLen; i++) {
      if (!m.camValid[i]) continue;

      let alpha = 1.0;
      if (edgeBlendEnabled && camOverlapCount[i] > 1) {
        let sumW = 0;
        for (let k = 0; k < validMaps.length; k++) sumW += camWeights[k][i];
        const linearWeight = sumW > 0 ? camWeights[mi][i] / sumW : 1 / camOverlapCount[i];
        // Gamma-corrected blending prevents dark banding in the middle of the seam
        alpha = Math.pow(Math.max(0, Math.min(1, linearWeight)), 1 / blendGamma);
      }

      const px = Math.min(m.projMapW - 1, Math.max(0, Math.floor(m.camProjX[i] * m.projMapW)));
      const py = Math.min(m.projMapH - 1, Math.max(0, Math.floor(m.camProjY[i] * m.projMapH)));

      for (let dy = -splatR; dy <= splatR; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= m.projMapH) continue;
        for (let dx = -splatR; dx <= splatR; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= m.projMapW) continue;
          const pi = ny * m.projMapW + nx;
          blendAccum[pi] += alpha;
          blendCnt[pi]++;
        }
      }
    }

    for (let pi = 0; pi < projLen; pi++) {
      if (blendCnt[pi] > 0) {
        m.projBlend[pi] = Math.min(255, Math.max(0, Math.round((blendAccum[pi] / blendCnt[pi]) * 255)));
      } else {
        m.projBlend[pi] = 255;
      }
    }
  }

  // Merge surface list across projectors with clear projector tags
  const allSurfaces = [];
  for (const m of validMaps) {
    for (const s of m.surfaces) {
      allSurfaces.push(s);
    }
  }

  return {
    projectorCount: validMaps.length,
    projectors: validMaps,
    camW,
    camH,
    camOverlapCount,
    camCombinedEdges,
    camCombinedLuma,
    totalCoveragePct: Math.round((totalCoveredPixels / camLen) * 100),
    overlapPct: Math.round((overlapPixels / camLen) * 100),
    edgeBlendEnabled,
    surfaces: allSurfaces
  };
}

function guessSurfaceName(region, idx) {
  const { x, y } = region.camCenter;
  if (y < 0.28) return `Upper Arch / Header`;
  if (y > 0.56 && x > 0.34 && x < 0.66) return `Center DJ Booth`;
  if (x < 0.28) return y > 0.5 ? `Left Stack / Wing` : `Left Wall Plane`;
  if (x > 0.72) return y > 0.5 ? `Right Stack / Wing` : `Right Wall Plane`;
  return idx === 0 ? `Main Backdrop` : `Surface Zone ${idx + 1}`;
}

function assignSurfaceRole(region, idx) {
  const { x, y } = region.camCenter;
  if (y > 0.55 && x > 0.32 && x < 0.68) return 'bass';
  if (y < 0.28) return 'high';
  if (x < 0.28 || x > 0.72) return 'mid';
  return idx % 2 === 0 ? 'full' : 'mid';
}
