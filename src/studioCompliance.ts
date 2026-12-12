export type ScenePresetId =
  | 'amazon_white'
  | 'lifestyle_warm'
  | 'studio_minimal'
  | 'luxury_dark';

export interface StudioComplianceReport {
  objectUrl: string;
  blob: Blob;
  width: number;
  height: number;
  pureWhiteVerified: boolean;
  fillRatioPercent: number;
  specLabel: string;
}

const TARGET_SIZE = 2000;
const AMAZON_TARGET_FILL = 0.86;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load studio image for calibration.'));
    img.src = src;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode 2000px JPEG output.'));
      },
      'image/jpeg',
      quality
    );
  });
}

function drawProgressive(
  source: HTMLCanvasElement | HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  destCtx: CanvasRenderingContext2D,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  destCtx.imageSmoothingEnabled = true;
  destCtx.imageSmoothingQuality = 'high';

  if (dw > sw * 1.45 || dh > sh * 1.45) {
    const midW = Math.max(1, Math.round((sw + dw) * 0.5));
    const midH = Math.max(1, Math.round((sh + dh) * 0.5));
    const midCanvas = document.createElement('canvas');
    midCanvas.width = midW;
    midCanvas.height = midH;
    const midCtx = midCanvas.getContext('2d');
    if (midCtx) {
      midCtx.imageSmoothingEnabled = true;
      midCtx.imageSmoothingQuality = 'high';
      midCtx.drawImage(source, sx, sy, sw, sh, 0, 0, midW, midH);
      destCtx.drawImage(midCanvas, 0, 0, midW, midH, dx, dy, dw, dh);
      return;
    }
  }

  destCtx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
}

// Subtle unsharp-mask Laplacian pass: enhances 2000px zoom micro-details while skipping #FFFFFF background and damping glossy white highlights
function applySubtleSharpen(
  ctx: CanvasRenderingContext2D,
  size: number,
  protectPureWhite: boolean
): Uint8ClampedArray {
  const imgData = ctx.getImageData(0, 0, size, size);
  const src = imgData.data;
  const out = new Uint8ClampedArray(src);
  const stride = size * 4;

  for (let y = 1; y < size - 1; y++) {
    const rowOffset = y * stride;
    for (let x = 1; x < size - 1; x++) {
      const i = rowOffset + x * 4;
      const r = src[i];
      const g = src[i + 1];
      const b = src[i + 2];

      if (protectPureWhite && r === 255 && g === 255 && b === 255) {
        continue;
      }

      const minC = Math.min(r, g, b);
      if (protectPureWhite && minC >= 246) {
        continue;
      }

      const up = i - stride;
      const down = i + stride;
      const left = i - 4;
      const right = i + 4;

      if (
        protectPureWhite &&
        ((src[up] === 255 && src[up + 1] === 255 && src[up + 2] === 255) ||
          (src[down] === 255 && src[down + 1] === 255 && src[down + 2] === 255) ||
          (src[left] === 255 && src[left + 1] === 255 && src[left + 2] === 255) ||
          (src[right] === 255 && src[right + 1] === 255 && src[right + 2] === 255))
      ) {
        continue;
      }

      // Smoothly attenuate sharpening across high-luminance highlights to preserve silky gloss/ceramic surfaces
      const damp =
        protectPureWhite && minC > 228 ? (246 - minC) / 18 : 1;
      const strength = Math.round(44 * damp);
      if (strength <= 2) continue;

      const lapR = (r << 2) - src[up] - src[down] - src[left] - src[right];
      const lapG = (g << 2) - src[up + 1] - src[down + 1] - src[left + 1] - src[right + 1];
      const lapB = (b << 2) - src[up + 2] - src[down + 2] - src[left + 2] - src[right + 2];

      if (Math.abs(lapR) > 12) {
        const effR = lapR > 0 ? lapR - 12 : lapR + 12;
        out[i] = Math.min(255, Math.max(0, r + ((effR * strength) >> 8)));
      }
      if (Math.abs(lapG) > 12) {
        const effG = lapG > 0 ? lapG - 12 : lapG + 12;
        out[i + 1] = Math.min(255, Math.max(0, g + ((effG * strength) >> 8)));
      }
      if (Math.abs(lapB) > 12) {
        const effB = lapB > 0 ? lapB - 12 : lapB + 12;
        out[i + 2] = Math.min(255, Math.max(0, b + ((effB * strength) >> 8)));
      }
    }
  }

  ctx.putImageData(new ImageData(out, size, size), 0, 0);
  return out;
}

function verifyPerimeterPureWhite(data: Uint8ClampedArray, size: number): boolean {
  const checkPixel = (x: number, y: number): boolean => {
    const p = (y * size + x) * 4;
    return data[p] === 255 && data[p + 1] === 255 && data[p + 2] === 255;
  };

  for (let i = 0; i < size; i += 25) {
    if (
      !checkPixel(i, 0) ||
      !checkPixel(i, size - 1) ||
      !checkPixel(0, i) ||
      !checkPixel(size - 1, i)
    ) {
      return false;
    }
  }
  return checkPixel(size - 1, size - 1);
}

export async function processStudioCompliance(
  sourceUrl: string,
  scenePreset: ScenePresetId
): Promise<StudioComplianceReport> {
  const img = await loadImage(sourceUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = TARGET_SIZE;
  outCanvas.height = TARGET_SIZE;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Browser 2D canvas unavailable.');
  }

  // Branch A: Amazon Pure-White Compliance Pipeline (Sobel-guarded #FFFFFF background flood-fill + 86% centered framing + 2000x2000px export)
  if (scenePreset === 'amazon_white') {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = srcW;
    srcCanvas.height = srcH;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) {
      throw new Error('Source canvas unavailable.');
    }

    srcCtx.drawImage(img, 0, 0, srcW, srcH);
    const frame = srcCtx.getImageData(0, 0, srcW, srcH);
    const data = frame.data;
    const totalPixels = srcW * srcH;

    // 1. Sample outer border median luminance to establish an adaptive floor (prevents white-on-white bleed into glossy white products)
    const borderSamples: number[] = [];
    const sampleBorder = (x: number, y: number) => {
      const p = (y * srcW + x) * 4;
      const minC = Math.min(data[p], data[p + 1], data[p + 2]);
      const maxC = Math.max(data[p], data[p + 1], data[p + 2]);
      if (minC >= 226 && maxC - minC <= 22) {
        borderSamples.push(minC);
      }
    };
    for (let x = 0; x < srcW; x += 2) {
      sampleBorder(x, 0);
      sampleBorder(x, srcH - 1);
    }
    for (let y = 1; y < srcH - 1; y += 2) {
      sampleBorder(0, y);
      sampleBorder(srcW - 1, y);
    }
    borderSamples.sort((a, b) => a - b);
    const borderMedianMin =
      borderSamples.length > 0
        ? borderSamples[(borderSamples.length * 0.5) | 0]
        : 250;
    const adaptiveMinFloor = Math.max(232, borderMedianMin - 5);

    // 2. Precompute luminance & 3x3 Sobel gradient magnitude to halt flood-fill at subtle 3D product rim contours
    const lum = new Uint8Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      const p = i * 4;
      lum[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    }

    const grad = new Uint16Array(totalPixels);
    for (let y = 1; y < srcH - 1; y++) {
      const row = y * srcW;
      for (let x = 1; x < srcW - 1; x++) {
        const idx = row + x;
        const tl = lum[idx - srcW - 1];
        const tc = lum[idx - srcW];
        const tr = lum[idx - srcW + 1];
        const ml = lum[idx - 1];
        const mr = lum[idx + 1];
        const bl = lum[idx + srcW - 1];
        const bc = lum[idx + srcW];
        const br = lum[idx + srcW + 1];

        const gx = -tl + tr - (ml << 1) + (mr << 1) - bl + br;
        const gy = -tl - (tc << 1) - tr + bl + (bc << 1) + br;
        grad[idx] = (Math.abs(gx) + Math.abs(gy)) >> 2;
      }
    }

    const bgMask = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const seedFloor = Math.max(230, borderMedianMin - 8);
    const trySeed = (x: number, y: number) => {
      const idx = y * srcW + x;
      if (bgMask[idx] === 1) return;
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      if (minC >= seedFloor && maxC - minC <= 20) {
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < srcW; x++) {
      trySeed(x, 0);
      trySeed(x, srcH - 1);
    }
    for (let y = 1; y < srcH - 1; y++) {
      trySeed(0, y);
      trySeed(srcW - 1, y);
    }

    const tryVisit = (fromIdx: number, toIdx: number) => {
      if (bgMask[toIdx] === 1) return;
      const fp = fromIdx * 4;
      const tp = toIdx * 4;
      const tr = data[tp];
      const tg = data[tp + 1];
      const tb = data[tp + 2];
      const minC = Math.min(tr, tg, tb);
      const maxC = Math.max(tr, tg, tb);
      if (minC < adaptiveMinFloor || maxC - minC > 14) return;

      const gMag = grad[toIdx];
      const isNearPureWhite = minC >= 253 && maxC - minC <= 4;
      if (!isNearPureWhite && gMag > 8) return;
      if (isNearPureWhite && gMag > 14) return;

      const stepDiff = Math.max(
        Math.abs(tr - data[fp]),
        Math.abs(tg - data[fp + 1]),
        Math.abs(tb - data[fp + 2])
      );
      if (stepDiff <= 3) {
        bgMask[toIdx] = 1;
        queue[tail++] = toIdx;
      }
    };

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % srcW;
      const cy = (cur / srcW) | 0;
      if (cx > 0) tryVisit(cur, cur - 1);
      if (cx + 1 < srcW) tryVisit(cur, cur + 1);
      if (cy > 0) tryVisit(cur, cur - srcW);
      if (cy + 1 < srcH) tryVisit(cur, cur + srcW);
    }

    // 2B. Connected-component central island isolation: purge disconnected edge-clinging background remnants while keeping primary central product
    const compId = new Int32Array(totalPixels);
    const compAreas: number[] = [0];
    const compBorderTouches: number[] = [0];
    const compCenterDist2: number[] = [0];
    let numComps = 0;

    for (let startIdx = 0; startIdx < totalPixels; startIdx++) {
      if (bgMask[startIdx] === 1 || compId[startIdx] !== 0) continue;
      numComps++;
      const cid = numComps;
      let cHead = 0;
      let cTail = 0;
      queue[cTail++] = startIdx;
      compId[startIdx] = cid;

      let area = 0;
      let borderTouches = 0;
      let sumX = 0;
      let sumY = 0;

      while (cHead < cTail) {
        const cur = queue[cHead++];
        const cx = cur % srcW;
        const cy = (cur / srcW) | 0;
        area++;
        sumX += cx;
        sumY += cy;
        if (cx <= 2 || cx >= srcW - 3 || cy <= 2 || cy >= srcH - 3) {
          borderTouches++;
        }

        if (cx > 0 && bgMask[cur - 1] === 0 && compId[cur - 1] === 0) {
          compId[cur - 1] = cid;
          queue[cTail++] = cur - 1;
        }
        if (cx + 1 < srcW && bgMask[cur + 1] === 0 && compId[cur + 1] === 0) {
          compId[cur + 1] = cid;
          queue[cTail++] = cur + 1;
        }
        if (cy > 0 && bgMask[cur - srcW] === 0 && compId[cur - srcW] === 0) {
          compId[cur - srcW] = cid;
          queue[cTail++] = cur - srcW;
        }
        if (cy + 1 < srcH && bgMask[cur + srcW] === 0 && compId[cur + srcW] === 0) {
          compId[cur + srcW] = cid;
          queue[cTail++] = cur + srcW;
        }
      }

      const normDx = sumX / area / srcW - 0.5;
      const normDy = sumY / area / srcH - 0.5;
      compAreas.push(area);
      compBorderTouches.push(borderTouches);
      compCenterDist2.push(normDx * normDx + normDy * normDy);
    }

    if (numComps > 1) {
      const minSubstantialArea = Math.round(totalPixels * 0.02);
      let primaryCid = 0;
      let bestScore = -1;

      for (let cid = 1; cid <= numComps; cid++) {
        const area = compAreas[cid];
        if (area < minSubstantialArea) continue;
        const borderPenalty = compBorderTouches[cid] > 20 ? 0.18 : 1;
        const score = (area / (1 + 5 * compCenterDist2[cid])) * borderPenalty;
        if (score > bestScore) {
          bestScore = score;
          primaryCid = cid;
        }
      }

      if (primaryCid > 0 && compBorderTouches[primaryCid] <= 16) {
        const primaryArea = compAreas[primaryCid];
        const minKeepPieceArea = Math.max(24, Math.round(primaryArea * 0.005));

        for (let i = 0; i < totalPixels; i++) {
          const cid = compId[i];
          if (cid === 0 || cid === primaryCid) continue;
          if (compBorderTouches[cid] >= 16 || compAreas[cid] < minKeepPieceArea) {
            bgMask[i] = 1;
          }
        }
      }
    }

    // 3. Compute 4px BFS distance-transform ring for continuous edge feathering (eliminates binary stair-step artifacts)
    const FEATHER_RADIUS = 4;
    const distFromBg = new Uint8Array(totalPixels);
    distFromBg.fill(255);
    let fHead = 0;
    let fTail = 0;

    for (let y = 0; y < srcH; y++) {
      const row = y * srcW;
      for (let x = 0; x < srcW; x++) {
        const idx = row + x;
        if (bgMask[idx] !== 1) continue;
        distFromBg[idx] = 0;
        if (
          (x > 0 && bgMask[idx - 1] === 0) ||
          (x + 1 < srcW && bgMask[idx + 1] === 0) ||
          (y > 0 && bgMask[idx - srcW] === 0) ||
          (y + 1 < srcH && bgMask[idx + srcW] === 0)
        ) {
          queue[fTail++] = idx;
        }
      }
    }

    while (fHead < fTail) {
      const cur = queue[fHead++];
      const nextD = distFromBg[cur] + 1;
      if (nextD > FEATHER_RADIUS) continue;
      const cx = cur % srcW;
      const cy = (cur / srcW) | 0;

      if (cx > 0 && distFromBg[cur - 1] === 255) {
        distFromBg[cur - 1] = nextD;
        queue[fTail++] = cur - 1;
      }
      if (cx + 1 < srcW && distFromBg[cur + 1] === 255) {
        distFromBg[cur + 1] = nextD;
        queue[fTail++] = cur + 1;
      }
      if (cy > 0 && distFromBg[cur - srcW] === 255) {
        distFromBg[cur - srcW] = nextD;
        queue[fTail++] = cur - srcW;
      }
      if (cy + 1 < srcH && distFromBg[cur + srcW] === 255) {
        distFromBg[cur + srcW] = nextD;
        queue[fTail++] = cur + srcW;
      }
    }

    let minX = srcW;
    let minY = srcH;
    let maxX = -1;
    let maxY = -1;
    const edgeFadeBand = 12;
    const marginGuard = 4;

    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const idx = y * srcW + x;
        const p = idx * 4;

        if (bgMask[idx] === 1) {
          data[p] = 255;
          data[p + 1] = 255;
          data[p + 2] = 255;
          data[p + 3] = 255;
          continue;
        }

        let r = data[p];
        let g = data[p + 1];
        let b = data[p + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);

        // Smoothly fade faint near-border cast shadows on portrait/landscape inputs onto the 1:1 white canvas
        const distEdge = Math.min(x, srcW - 1 - x, y, srcH - 1 - y);
        if (distEdge < edgeFadeBand && minC >= 205 && maxC - minC <= 18) {
          const alpha = distEdge / edgeFadeBand;
          r = Math.round(255 - (255 - r) * alpha);
          g = Math.round(255 - (255 - g) * alpha);
          b = Math.round(255 - (255 - b) * alpha);
        }

        // 4px quadratic spatial-and-tonal feathering on neutral light contours without bleeding onto colored/dark edges
        const dBg = distFromBg[idx];
        if (dBg >= 1 && dBg <= FEATHER_RADIUS && minC >= 230 && maxC - minC <= 16) {
          const tDist = (FEATHER_RADIUS + 1 - dBg) / (FEATHER_RADIUS + 1);
          const spatialW = tDist * tDist * 0.72;
          const toneW = Math.min(1, (minC - 230) / 20);
          const blend = spatialW * toneW;
          r = Math.round(r + (255 - r) * blend);
          g = Math.round(g + (255 - g) * blend);
          b = Math.round(b + (255 - b) * blend);
        }

        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;

        // Bounding-box tracking: include interior glossy white dome highlights (RGB 248..254) to prevent top-edge clipping
        const inSafeInner =
          x >= marginGuard &&
          x < srcW - marginGuard &&
          y >= marginGuard &&
          y < srcH - marginGuard;

        if (inSafeInner) {
          const interiorFg =
            bgMask[idx - 1] === 0 &&
            bgMask[idx + 1] === 0 &&
            bgMask[idx - srcW] === 0 &&
            bgMask[idx + srcW] === 0;
          if (Math.min(r, g, b) < 252 || (interiorFg && Math.min(r, g, b) < 255)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }

    srcCtx.putImageData(frame, 0, 0);

    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE);

    const bboxW = maxX - minX + 1;
    const bboxH = maxY - minY + 1;
    let fillRatioPercent = 86;

    if (
      maxX > minX &&
      maxY > minY &&
      bboxW >= srcW * 0.12 &&
      bboxH >= srcH * 0.12
    ) {
      const targetMaxSide = Math.round(TARGET_SIZE * AMAZON_TARGET_FILL);
      const scale = targetMaxSide / Math.max(bboxW, bboxH);
      const destW = Math.round(bboxW * scale);
      const destH = Math.round(bboxH * scale);
      const dx = Math.round((TARGET_SIZE - destW) * 0.5);
      const dy = Math.round((TARGET_SIZE - destH) * 0.5);

      drawProgressive(srcCanvas, minX, minY, bboxW, bboxH, outCtx, dx, dy, destW, destH);
      fillRatioPercent = Math.round((Math.max(destW, destH) / TARGET_SIZE) * 100);
    } else {
      const fitScale = Math.round(TARGET_SIZE * AMAZON_TARGET_FILL) / Math.max(srcW, srcH);
      const destW = Math.round(srcW * fitScale);
      const destH = Math.round(srcH * fitScale);
      const dx = Math.round((TARGET_SIZE - destW) * 0.5);
      const dy = Math.round((TARGET_SIZE - destH) * 0.5);
      drawProgressive(srcCanvas, 0, 0, srcW, srcH, outCtx, dx, dy, destW, destH);
    }

    const finalPixels = applySubtleSharpen(outCtx, TARGET_SIZE, true);
    const pureWhiteVerified = verifyPerimeterPureWhite(finalPixels, TARGET_SIZE);
    const blob = await canvasToJpegBlob(outCanvas, 0.92);
    const objectUrl = URL.createObjectURL(blob);

    return {
      objectUrl,
      blob,
      width: TARGET_SIZE,
      height: TARGET_SIZE,
      pureWhiteVerified,
      fillRatioPercent,
      specLabel: `2000×2000px · RGB(255,255,255) · ${fillRatioPercent}% Fill`,
    };
  }

  // Branch B: Lifestyle / Minimalist Stone / Dark Podium (1:1 centered square crop + 2000x2000px progressive upscale)
  const cropSide = Math.min(srcW, srcH);
  const sx = Math.round((srcW - cropSide) * 0.5);
  const sy = Math.round((srcH - cropSide) * 0.5);

  drawProgressive(img, sx, sy, cropSide, cropSide, outCtx, 0, 0, TARGET_SIZE, TARGET_SIZE);
  applySubtleSharpen(outCtx, TARGET_SIZE, false);

  const blob = await canvasToJpegBlob(outCanvas, 0.92);
  const objectUrl = URL.createObjectURL(blob);

  return {
    objectUrl,
    blob,
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    pureWhiteVerified: false,
    fillRatioPercent: 100,
    specLabel: '2000×2000px Ultra-HD Zoom Ready',
  };
}

export function triggerStudioDownload(url: string, fileBaseName: string): void {
  const safeBase = fileBaseName
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  const finalBase = safeBase || 'workflowai-studio-2000px';

  let downloadHref = url;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/')) {
    if (url.includes('/cdn/studio/')) {
      const sep = url.includes('?') ? '&' : '?';
      downloadHref = `${url}${sep}download=1&filename=${encodeURIComponent(finalBase)}`;
    } else if (url.includes('/api/studio-image')) {
      downloadHref = `/api/download-image?url=${encodeURIComponent(url)}&name=${encodeURIComponent(finalBase)}`;
    }
  }

  const link = document.createElement('a');
  link.href = downloadHref;
  link.download = `${finalBase}.jpg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}