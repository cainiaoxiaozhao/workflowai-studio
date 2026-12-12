import { useEffect, useRef, useState } from 'react';
import { triggerStudioDownload } from './studioCompliance';
import { uploadStudioAssetToR2 } from './cloudAssets';

export type InfographicLayoutId = 'split_cards' | 'bento_pointers' | 'detail_loupe';
export type InfographicThemeId =
  | 'slate_indigo'
  | 'warm_sand'
  | 'emerald_sage'
  | 'obsidian_gold'
  | 'rose_studio';
export type LoupeFocusZone = 'top' | 'center' | 'bottom';

export interface InfographicCallout {
  tag: string;
  desc: string;
}

export interface InfographicDraft {
  eyebrow: string;
  headline: string;
  callouts: [InfographicCallout, InfographicCallout, InfographicCallout];
  layout: InfographicLayoutId;
  theme: InfographicThemeId;
  loupeFocus: LoupeFocusZone;
}

export interface StructuredListingSource {
  title?: string;
  mobileTitle?: string;
  bullets?: string[];
  searchKeywords?: string;
  secondaryShot?: string;
}

export interface PreparedProductAsset {
  isCutout: boolean;
  cutoutCanvas: HTMLCanvasElement | null;
  sourceImg: HTMLImageElement;
  width: number;
  height: number;
}

interface ThemePalette {
  id: InfographicThemeId;
  label: string;
  swatch: string;
  bgStart: string;
  bgEnd: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  isDark: boolean;
}

export const INFOGRAPHIC_LAYOUTS: {
  id: InfographicLayoutId;
  label: string;
  desc: string;
}[] = [
  {
    id: 'split_cards',
    label: '📐 Split + 3 Cards',
    desc: 'Hero left + 3 conversion benefit cards',
  },
  {
    id: 'bento_pointers',
    label: '🎯 Pointer + Bento',
    desc: 'Feature callout lines + 3-col bottom grid',
  },
  {
    id: 'detail_loupe',
    label: '🔍 2.2× Detail Loupe',
    desc: 'Close-up texture/seal zoom + spec checklist',
  },
];

export const INFOGRAPHIC_THEMES: ThemePalette[] = [
  {
    id: 'slate_indigo',
    label: 'Tech Indigo',
    swatch: '#4F46E5',
    bgStart: '#F8FAFC',
    bgEnd: '#EEF2FF',
    cardBg: '#FFFFFF',
    cardBorder: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#4F46E5',
    accentSoft: '#E0E7FF',
    accentText: '#FFFFFF',
    isDark: false,
  },
  {
    id: 'warm_sand',
    label: 'Warm Sand',
    swatch: '#C2410C',
    bgStart: '#FDFBF7',
    bgEnd: '#F5EFE6',
    cardBg: '#FFFFFF',
    cardBorder: '#E7E0D6',
    textPrimary: '#1C1917',
    textSecondary: '#57534E',
    accent: '#C2410C',
    accentSoft: '#FFEDD5',
    accentText: '#FFFFFF',
    isDark: false,
  },
  {
    id: 'emerald_sage',
    label: 'Botanical Sage',
    swatch: '#059669',
    bgStart: '#F4FBF7',
    bgEnd: '#E6F4EC',
    cardBg: '#FFFFFF',
    cardBorder: '#D1FAE5',
    textPrimary: '#064E3B',
    textSecondary: '#374151',
    accent: '#059669',
    accentSoft: '#D1FAE5',
    accentText: '#FFFFFF',
    isDark: false,
  },
  {
    id: 'obsidian_gold',
    label: 'Obsidian Gold',
    swatch: '#0F172A',
    bgStart: '#0F172A',
    bgEnd: '#1E293B',
    cardBg: '#1E293B',
    cardBorder: '#334155',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    accent: '#F59E0B',
    accentSoft: '#332711',
    accentText: '#0F172A',
    isDark: true,
  },
  {
    id: 'rose_studio',
    label: 'Clinical Rose',
    swatch: '#E11D48',
    bgStart: '#FFF8F9',
    bgEnd: '#FCE7F3',
    cardBg: '#FFFFFF',
    cardBorder: '#FBCFE8',
    textPrimary: '#1E293B',
    textSecondary: '#475569',
    accent: '#E11D48',
    accentSoft: '#FFE4E6',
    accentText: '#FFFFFF',
    isDark: false,
  },
];

const CANVAS_SIZE = 2000;

function loadStudioImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load base shot for infographic.'));
    img.src = src;
  });
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          const lastIdx = lines.length - 1;
          let truncated = lines[lastIdx].replace(/[,;:\s—-]+$/, '');
          while (
            truncated.length > 3 &&
            ctx.measureText(`${truncated}…`).width > maxWidth
          ) {
            const sp = truncated.lastIndexOf(' ');
            truncated = sp > 4 ? truncated.slice(0, sp) : truncated.slice(0, -1);
          }
          lines[lastIdx] = `${truncated}…`;
          return lines;
        }
        current = word;
      } else {
        let sliced = word;
        while (sliced.length > 2 && ctx.measureText(`${sliced}…`).width > maxWidth) {
          sliced = sliced.slice(0, -1);
        }
        lines.push(`${sliced}…`);
        if (lines.length >= maxLines) return lines;
        current = '';
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

// Trim copy along complete clause or word boundaries to prevent mid-word truncation
function smartTrimCopy(raw: string, maxChars: number): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxChars) {
    return /[.!?]$/.test(clean) ? clean : `${clean}.`;
  }

  const sub = clean.slice(0, maxChars);
  const clauseBreak = Math.max(
    sub.lastIndexOf('. '),
    sub.lastIndexOf('; '),
    sub.lastIndexOf(' — '),
    sub.lastIndexOf(' - '),
    sub.lastIndexOf(', ')
  );

  if (clauseBreak >= 58) {
    const clause = sub
      .slice(0, clauseBreak)
      .replace(/[,;:\s—-]+$/, '')
      .trim();
    return /[.!?]$/.test(clause) ? clause : `${clause}.`;
  }

  const lastSpace = sub.lastIndexOf(' ');
  let wordSafe = (lastSpace > 24 ? sub.slice(0, lastSpace) : sub)
    .replace(/[,;:\s—-]+$/, '')
    .replace(
      /\s+(?:with|without|in|into|on|to|for|from|of|by|and|or|while|the|a|an|no|so)$/i,
      ''
    )
    .trim();

  if (!wordSafe) wordSafe = sub.trim();
  return /[.!?]$/.test(wordSafe) ? wordSafe : `${wordSafe}.`;
}

function smartTrimTag(rawTag: string, maxChars = 34): string {
  const clean = (rawTag || '')
    .replace(/^\[+|\]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (clean.length <= maxChars) return clean;
  const sub = clean.slice(0, maxChars);
  const commaIdx = sub.lastIndexOf(',');
  if (commaIdx >= 14) return sub.slice(0, commaIdx).trim();
  const spaceIdx = sub.lastIndexOf(' ');
  return (spaceIdx >= 12 ? sub.slice(0, spaceIdx) : sub)
    .replace(/[,;:\s—-]+$/, '')
    .trim();
}

function parseSingleBullet(raw: string, fallbackIndex: number): InfographicCallout {
  // Strip leading list markers (- / * / • / 1.) while preserving authentic product spec numbers (e.g. "30 ML", "20%")
  const clean = (raw || '')
    .replace(/\*\*/g, '')
    .replace(/^(?:[-*•]+|\d+[.)])\s*/, '')
    .trim();

  const defaults: InfographicCallout[] = [
    {
      tag: 'COMMERCIAL GRADE BUILD',
      desc: 'Engineered with durable daily-use materials for reliable long-term performance.',
    },
    {
      tag: 'PRECISION ERGONOMIC FIT',
      desc: 'Thoughtfully contoured silhouette designed for effortless handling and storage.',
    },
    {
      tag: 'READY FOR EVERYDAY USE',
      desc: 'Versatile multi-scenario design transitions seamlessly from home to travel.',
    },
  ];

  if (!clean) return defaults[fallbackIndex % 3];

  const colonIdx = clean.indexOf(':');
  const dashIdx = clean.indexOf(' — ');
  const splitAt =
    colonIdx > 2 && colonIdx < 52
      ? colonIdx
      : dashIdx > 2 && dashIdx < 52
      ? dashIdx
      : -1;

  if (splitAt > 0) {
    const rawTag = clean.slice(0, splitAt);
    const rawDesc = clean.slice(splitAt + (colonIdx === splitAt ? 1 : 3)).trim();
    return {
      tag: smartTrimTag(rawTag, 34),
      desc: smartTrimCopy(rawDesc || clean, 136),
    };
  }

  const words = clean.split(/\s+/);
  const shortTag = smartTrimTag(words.slice(0, 4).join(' '), 32);
  return {
    tag: shortTag || defaults[fallbackIndex % 3].tag,
    desc: smartTrimCopy(clean, 136),
  };
}

export function buildInfographicDraft(
  structured?: StructuredListingSource | null,
  rawMarkdown?: string | null,
  fallbackNotes?: string
): InfographicDraft {
  let bullets = structured?.bullets ? [...structured.bullets] : [];

  if (bullets.length === 0 && rawMarkdown) {
    bullets = rawMarkdown
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^(?:[-*•]+|\d+[.)])\s+/.test(l))
      .slice(0, 5);
  }

  let rawHeadline = (structured?.mobileTitle || '').trim();
  if (!rawHeadline && structured?.title) {
    const firstChunk = structured.title.split(/[–—|-]/)[0].trim();
    rawHeadline = firstChunk.split(/\s+/).slice(0, 7).join(' ');
  }
  if (!rawHeadline && fallbackNotes) {
    rawHeadline = fallbackNotes.split(/[–—|,-]/)[0].trim().slice(0, 52);
  }
  if (!rawHeadline) {
    rawHeadline = 'Engineered for Everyday Performance';
  }
  if (rawHeadline.length > 56) {
    const sp = rawHeadline.slice(0, 54).lastIndexOf(' ');
    rawHeadline = (sp > 20 ? rawHeadline.slice(0, sp) : rawHeadline.slice(0, 53)).trim();
  }

  const c0 = parseSingleBullet(bullets[0] || '', 0);
  const c1 = parseSingleBullet(bullets[1] || '', 1);
  const c2 = parseSingleBullet(bullets[2] || '', 2);

  return {
    eyebrow: 'WHY CUSTOMERS CHOOSE IT',
    headline: rawHeadline,
    callouts: [c0, c1, c2],
    layout: 'split_cards',
    theme: 'slate_indigo',
    loupeFocus: 'top',
  };
}

export async function prepareProductCutout(
  imageUrl: string
): Promise<PreparedProductAsset> {
  const img = await loadStudioImg(imageUrl);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const maxWork = 1100;
  const scale = Math.min(1, maxWork / Math.max(natW, natH));
  const w = Math.max(32, Math.round(natW * scale));
  const h = Math.max(32, Math.round(natH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { isCutout: false, cutoutCanvas: null, sourceImg: img, width: natW, height: natH };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const frame = ctx.getImageData(0, 0, w, h);
  const data = frame.data;
  const total = w * h;

  let borderCount = 0;
  let borderWhite = 0;
  const borderSamples: number[] = [];
  const checkBorder = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    borderCount++;
    const minC = Math.min(data[p], data[p + 1], data[p + 2]);
    const maxC = Math.max(data[p], data[p + 1], data[p + 2]);
    if (minC >= 235 && maxC - minC <= 20) {
      borderWhite++;
      borderSamples.push(minC);
    }
  };

  for (let x = 0; x < w; x += 2) {
    checkBorder(x, 0);
    checkBorder(x, h - 1);
  }
  for (let y = 0; y < h; y += 2) {
    checkBorder(0, y);
    checkBorder(w - 1, y);
  }

  if (borderWhite / Math.max(1, borderCount) < 0.82) {
    return { isCutout: false, cutoutCanvas: null, sourceImg: img, width: natW, height: natH };
  }

  borderSamples.sort((a, b) => a - b);
  const borderMedianMin =
    borderSamples.length > 0
      ? borderSamples[(borderSamples.length * 0.5) | 0]
      : 252;
  const adaptiveMinFloor = Math.max(236, borderMedianMin - 5);

  const lum = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    lum[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }

  const grad = new Uint16Array(total);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const tl = lum[idx - w - 1];
      const tc = lum[idx - w];
      const tr = lum[idx - w + 1];
      const ml = lum[idx - 1];
      const mr = lum[idx + 1];
      const bl = lum[idx + w - 1];
      const bc = lum[idx + w];
      const br = lum[idx + w + 1];
      const gx = -tl + tr - (ml << 1) + (mr << 1) - bl + br;
      const gy = -tl - (tc << 1) - tr + bl + (bc << 1) + br;
      grad[idx] = (Math.abs(gx) + Math.abs(gy)) >> 2;
    }
  }

  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seedFloor = Math.max(234, borderMedianMin - 8);
  const trySeed = (x: number, y: number) => {
    const idx = y * w + x;
    if (bgMask[idx] === 1) return;
    const p = idx * 4;
    const minC = Math.min(data[p], data[p + 1], data[p + 2]);
    const maxC = Math.max(data[p], data[p + 1], data[p + 2]);
    if (minC >= seedFloor && maxC - minC <= 20) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const visitNeighbor = (fromIdx: number, toIdx: number) => {
    if (bgMask[toIdx] === 1) return;
    const fp = fromIdx * 4;
    const tp = toIdx * 4;
    const r = data[tp];
    const g = data[tp + 1];
    const b = data[tp + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    if (minC < adaptiveMinFloor || maxC - minC > 14) return;

    const gMag = grad[toIdx];
    const isNearPureWhite = minC >= 253 && maxC - minC <= 4;
    if (!isNearPureWhite && gMag > 8) return;
    if (isNearPureWhite && gMag > 14) return;

    const diff = Math.max(
      Math.abs(r - data[fp]),
      Math.abs(g - data[fp + 1]),
      Math.abs(b - data[fp + 2])
    );
    if (diff <= 3) {
      bgMask[toIdx] = 1;
      queue[tail++] = toIdx;
    }
  };

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    if (cx > 0) visitNeighbor(cur, cur - 1);
    if (cx + 1 < w) visitNeighbor(cur, cur + 1);
    if (cy > 0) visitNeighbor(cur, cur - w);
    if (cy + 1 < h) visitNeighbor(cur, cur + w);
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;

      if (bgMask[idx] === 1) {
        data[p + 3] = 0;
        continue;
      }

      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);

      let bgNeighbors = 0;
      if (x > 0 && bgMask[idx - 1] === 1) bgNeighbors++;
      if (x + 1 < w && bgMask[idx + 1] === 1) bgNeighbors++;
      if (y > 0 && bgMask[idx - w] === 1) bgNeighbors++;
      if (y + 1 < h && bgMask[idx + w] === 1) bgNeighbors++;

      // Smooth anti-aliased alpha ramp on the 1px outer perimeter while keeping glossy white surfaces fully opaque
      if (bgNeighbors > 0 && minC >= 238 && maxC - minC <= 16) {
        const edgeRatio = Math.max(0.35, Math.min(0.92, (256 - minC) / 16));
        const cornerDamp = bgNeighbors >= 2 ? 0.78 : 1;
        data[p + 3] = Math.round(255 * edgeRatio * cornerDamp);
      }

      if (data[p + 3] > 25) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY || maxX - minX < w * 0.12) {
    return { isCutout: false, cutoutCanvas: null, sourceImg: img, width: natW, height: natH };
  }

  ctx.putImageData(frame, 0, 0);

  const trimW = maxX - minX + 1;
  const trimH = maxY - minY + 1;
  const trimmed = document.createElement('canvas');
  trimmed.width = trimW;
  trimmed.height = trimH;
  const trimCtx = trimmed.getContext('2d');
  if (!trimCtx) {
    return { isCutout: false, cutoutCanvas: null, sourceImg: img, width: natW, height: natH };
  }
  trimCtx.drawImage(workCanvas, minX, minY, trimW, trimH, 0, 0, trimW, trimH);

  return {
    isCutout: true,
    cutoutCanvas: trimmed,
    sourceImg: img,
    width: trimW,
    height: trimH,
  };
}

function drawProductHeroSlot(
  ctx: CanvasRenderingContext2D,
  asset: PreparedProductAsset,
  palette: ThemePalette,
  centerX: number,
  centerY: number,
  maxBoxW: number,
  maxBoxH: number
): { prodX: number; prodY: number; prodW: number; prodH: number } {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (asset.isCutout && asset.cutoutCanvas) {
    const auraR = Math.min(maxBoxW, maxBoxH) * 0.48;
    const auraGrad = ctx.createRadialGradient(
      centerX,
      centerY,
      auraR * 0.1,
      centerX,
      centerY,
      auraR
    );
    auraGrad.addColorStop(
      0,
      palette.isDark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.92)'
    );
    auraGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(centerX, centerY, auraR, 0, Math.PI * 2);
    ctx.fill();

    const fitScale = Math.min(maxBoxW / asset.width, maxBoxH / asset.height);
    const destW = Math.round(asset.width * fitScale);
    const destH = Math.round(asset.height * fitScale);
    const dx = Math.round(centerX - destW * 0.5);
    const dy = Math.round(centerY - destH * 0.5);

    const shadowY = dy + destH - 8;
    const shadowW = Math.max(120, Math.round(destW * 0.46));
    const shadowGrad = ctx.createRadialGradient(
      centerX,
      shadowY,
      10,
      centerX,
      shadowY,
      shadowW
    );
    shadowGrad.addColorStop(
      0,
      palette.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(15,23,42,0.24)'
    );
    shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(centerX, shadowY, shadowW, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(asset.cutoutCanvas, dx, dy, destW, destH);
    ctx.restore();
    return { prodX: dx, prodY: dy, prodW: destW, prodH: destH };
  }

  const frameW = Math.min(maxBoxW, 820);
  const frameH = Math.min(maxBoxH, 1080);
  const fx = Math.round(centerX - frameW * 0.5);
  const fy = Math.round(centerY - frameH * 0.5);

  ctx.save();
  ctx.shadowColor = palette.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.16)';
  ctx.shadowBlur = 52;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = palette.cardBg;
  drawRoundedBox(ctx, fx, fy, frameW, frameH, 48);
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedBox(ctx, fx + 12, fy + 12, frameW - 24, frameH - 24, 38);
  ctx.clip();

  const imgW = asset.sourceImg.naturalWidth || asset.sourceImg.width;
  const imgH = asset.sourceImg.naturalHeight || asset.sourceImg.height;
  const coverScale = Math.max((frameW - 24) / imgW, (frameH - 24) / imgH);
  const drawW = Math.round(imgW * coverScale);
  const drawH = Math.round(imgH * coverScale);
  const ox = Math.round(centerX - drawW * 0.5);
  const oy = Math.round(centerY - drawH * 0.5);
  ctx.drawImage(asset.sourceImg, ox, oy, drawW, drawH);
  ctx.restore();

  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 4;
  drawRoundedBox(ctx, fx, fy, frameW, frameH, 48);
  ctx.stroke();

  ctx.restore();
  return { prodX: fx, prodY: fy, prodW: frameW, prodH: frameH };
}

function drawEyebrowPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  centered: boolean,
  palette: ThemePalette
) {
  const label = (text || 'KEY PRODUCT ADVANTAGES').toUpperCase().slice(0, 40);
  ctx.save();
  ctx.font = '800 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const textW = ctx.measureText(label).width;
  const padX = 34;
  const pillW = textW + padX * 2;
  const pillH = 58;
  const drawX = centered ? Math.round(x - pillW * 0.5) : x;

  ctx.fillStyle = palette.accentSoft;
  drawRoundedBox(ctx, drawX, y, pillW, pillH, 29);
  ctx.fill();

  ctx.fillStyle = palette.accent;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, drawX + padX, y + pillH * 0.5 + 1);
  ctx.restore();
}

export async function renderInfographic2000(
  asset: PreparedProductAsset,
  draft: InfographicDraft
): Promise<string> {
  const palette =
    INFOGRAPHIC_THEMES.find((t) => t.id === draft.theme) || INFOGRAPHIC_THEMES[0];

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas unavailable for infographic.');
  }

  const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  const fontStack = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  if (draft.layout === 'split_cards') {
    drawProductHeroSlot(ctx, asset, palette, 505, 1030, 810, 1460);

    const rightX = 975;
    const rightMaxW = 925;

    drawEyebrowPill(ctx, draft.eyebrow, rightX, 175, false, palette);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 66px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, draft.headline, rightMaxW, 2);
    headLines.forEach((line, i) => {
      ctx.fillText(line, rightX, 268 + i * 80);
    });

    const barY = 268 + headLines.length * 80 + 24;
    ctx.fillStyle = palette.accent;
    drawRoundedBox(ctx, rightX, barY, 128, 12, 6);
    ctx.fill();

    const cardsStartY = 545;
    const cardH = 385;
    const cardGap = 42;

    draft.callouts.forEach((item, idx) => {
      const cy = cardsStartY + idx * (cardH + cardGap);

      ctx.save();
      ctx.shadowColor = palette.isDark
        ? 'rgba(0,0,0,0.38)'
        : 'rgba(15,23,42,0.06)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = palette.cardBg;
      drawRoundedBox(ctx, rightX, cy, rightMaxW, cardH, 36);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 3;
      drawRoundedBox(ctx, rightX, cy, rightMaxW, cardH, 36);
      ctx.stroke();

      const badgeCx = rightX + 84;
      const badgeCy = cy + cardH * 0.5;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.accentText;
      ctx.font = `900 34px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', badgeCx, badgeCy + 2);

      const copyX = rightX + 156;
      const copyMaxW = rightMaxW - 196;

      ctx.fillStyle = palette.accent;
      ctx.font = `800 32px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const tagLines = wrapTextLines(ctx, item.tag.toUpperCase(), copyMaxW, 1);
      ctx.fillText(tagLines[0] || `FEATURE 0${idx + 1}`, copyX, cy + 58);

      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 30px ${fontStack}`;
      const descLines = wrapTextLines(ctx, item.desc, copyMaxW, 4);
      descLines.forEach((dl, di) => {
        ctx.fillText(dl, copyX, cy + 116 + di * 44);
      });
    });
  }

  if (draft.layout === 'bento_pointers') {
    drawEyebrowPill(ctx, draft.eyebrow, 1000, 96, true, palette);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 70px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, draft.headline, 1680, 2);
    headLines.forEach((line, i) => {
      ctx.fillText(line, 1000, 182 + i * 82);
    });

    const heroBox = drawProductHeroSlot(ctx, asset, palette, 1000, 875, 760, 880);

    const drawPointerTag = (
      side: 'left' | 'right',
      label: string,
      boxY: number,
      targetY: number
    ) => {
      const pillW = 470;
      const pillH = 128;
      const pillX = side === 'left' ? 88 : CANVAS_SIZE - 88 - pillW;
      const anchorX =
        side === 'left'
          ? Math.max(pillX + pillW + 30, heroBox.prodX + heroBox.prodW * 0.22)
          : Math.min(pillX - 30, heroBox.prodX + heroBox.prodW * 0.78);
      const lineStartX = side === 'left' ? pillX + pillW : pillX;

      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(lineStartX, boxY + pillH * 0.5);
      ctx.lineTo(anchorX, targetY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(anchorX, targetY, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.shadowColor = palette.isDark
        ? 'rgba(0,0,0,0.45)'
        : 'rgba(15,23,42,0.1)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = palette.cardBg;
      drawRoundedBox(ctx, pillX, boxY, pillW, pillH, 28);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      drawRoundedBox(ctx, pillX, boxY, pillW, pillH, 28);
      ctx.stroke();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 28px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const pLines = wrapTextLines(ctx, label.toUpperCase(), pillW - 48, 2);
      if (pLines.length === 1) {
        ctx.fillText(pLines[0], pillX + pillW * 0.5, boxY + pillH * 0.5);
      } else {
        ctx.fillText(pLines[0] || '', pillX + pillW * 0.5, boxY + 46);
        ctx.fillText(pLines[1] || '', pillX + pillW * 0.5, boxY + 84);
      }
    };

    drawPointerTag(
      'left',
      draft.callouts[0].tag,
      540,
      heroBox.prodY + heroBox.prodH * 0.28
    );
    drawPointerTag(
      'right',
      draft.callouts[1].tag,
      860,
      heroBox.prodY + heroBox.prodH * 0.58
    );

    const bentoY = 1410;
    const bentoH = 495;
    const bentoW = 576;
    const bentoGap = 46;
    const startX = 90;

    draft.callouts.forEach((item, idx) => {
      const bx = startX + idx * (bentoW + bentoGap);

      ctx.save();
      ctx.shadowColor = palette.isDark
        ? 'rgba(0,0,0,0.38)'
        : 'rgba(15,23,42,0.07)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = palette.cardBg;
      drawRoundedBox(ctx, bx, bentoY, bentoW, bentoH, 36);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 3;
      drawRoundedBox(ctx, bx, bentoY, bentoW, bentoH, 36);
      ctx.stroke();

      ctx.fillStyle = palette.accent;
      drawRoundedBox(ctx, bx + 42, bentoY + 42, 92, 50, 25);
      ctx.fill();
      ctx.fillStyle = palette.accentText;
      ctx.font = `900 26px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1} ✓`, bx + 88, bentoY + 68);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 32px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const tLines = wrapTextLines(ctx, item.tag.toUpperCase(), bentoW - 84, 2);
      tLines.forEach((tl, ti) => {
        ctx.fillText(tl, bx + 42, bentoY + 118 + ti * 42);
      });

      const descStartY = bentoY + 126 + tLines.length * 42 + 12;
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 28px ${fontStack}`;
      const dLines = wrapTextLines(ctx, item.desc, bentoW - 84, 5);
      dLines.forEach((dl, di) => {
        ctx.fillText(dl, bx + 42, descStartY + di * 41);
      });
    });
  }

  if (draft.layout === 'detail_loupe') {
    const heroBox = drawProductHeroSlot(ctx, asset, palette, 1465, 1085, 810, 1420);

    const focusRatioY =
      draft.loupeFocus === 'top'
        ? 0.25
        : draft.loupeFocus === 'center'
        ? 0.5
        : 0.76;

    const targetHeroX = heroBox.prodX + heroBox.prodW * 0.48;
    const targetHeroY = heroBox.prodY + heroBox.prodH * focusRatioY;
    const loupeCx = 1045;
    const loupeCy = 465;
    const loupeR = 225;

    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(loupeCx + loupeR * 0.65, loupeCy + loupeR * 0.65);
    ctx.lineTo(targetHeroX, targetHeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(targetHeroX, targetHeroY, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.28)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(loupeCx, loupeCy, loupeR + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(loupeCx, loupeCy, loupeR, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(loupeCx - loupeR, loupeCy - loupeR, loupeR * 2, loupeR * 2);

    const srcEl = asset.isCutout && asset.cutoutCanvas ? asset.cutoutCanvas : asset.sourceImg;
    const srcW = srcEl.width;
    const srcH = srcEl.height;
    const cropSize = Math.round(Math.min(srcW, srcH) * 0.42);
    const cropX = Math.max(0, Math.min(srcW - cropSize, Math.round(srcW * 0.5 - cropSize * 0.5)));
    const cropY = Math.max(
      0,
      Math.min(srcH - cropSize, Math.round(srcH * focusRatioY - cropSize * 0.5))
    );

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      srcEl,
      cropX,
      cropY,
      cropSize,
      cropSize,
      loupeCx - loupeR,
      loupeCy - loupeR,
      loupeR * 2,
      loupeR * 2
    );
    ctx.restore();

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(loupeCx, loupeCy, loupeR + 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    drawRoundedBox(ctx, loupeCx - 145, loupeCy + loupeR - 26, 290, 54, 27);
    ctx.fill();
    ctx.fillStyle = palette.accentText;
    ctx.font = `900 24px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔍 2.2× DETAIL ZOOM', loupeCx, loupeCy + loupeR + 1);

    const leftX = 95;
    const leftMaxW = 735;

    drawEyebrowPill(ctx, draft.eyebrow, leftX, 165, false, palette);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 62px ${fontStack}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, draft.headline, leftMaxW, 3);
    headLines.forEach((line, i) => {
      ctx.fillText(line, leftX, 255 + i * 74);
    });

    const listStartY = 695;
    const boxW = 865;
    const boxH = 365;
    const boxGap = 38;

    draft.callouts.forEach((item, idx) => {
      const by = listStartY + idx * (boxH + boxGap);

      ctx.save();
      ctx.shadowColor = palette.isDark
        ? 'rgba(0,0,0,0.38)'
        : 'rgba(15,23,42,0.07)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = palette.cardBg;
      drawRoundedBox(ctx, leftX, by, boxW, boxH, 34);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 3;
      drawRoundedBox(ctx, leftX, by, boxW, boxH, 34);
      ctx.stroke();

      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(leftX + 74, by + 80, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.accentText;
      ctx.font = `900 28px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', leftX + 74, by + 81);

      ctx.fillStyle = palette.accent;
      ctx.font = `800 31px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const tLine = wrapTextLines(ctx, item.tag.toUpperCase(), boxW - 165, 1);
      ctx.fillText(tLine[0] || `SPEC 0${idx + 1}`, leftX + 126, by + 81);

      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 29px ${fontStack}`;
      ctx.textBaseline = 'top';
      const dLines = wrapTextLines(ctx, item.desc, boxW - 96, 4);
      dLines.forEach((dl, di) => {
        ctx.fillText(dl, leftX + 48, by + 136 + di * 43);
      });
    });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(URL.createObjectURL(blob));
        else reject(new Error('Failed to encode 2000px infographic JPG.'));
      },
      'image/jpeg',
      0.92
    );
  });
}

interface InfographicBuilderPanelProps {
  baseShotUrl: string;
  initialDraft: InfographicDraft;
  authToken?: string | null;
  historyId?: string | null;
  sku?: string;
  initialCloudUrl?: string | null;
  onCloudUrlSynced?: (cloudUrl: string) => void;
  onDownloadBothPack?: (infographicUrl: string) => void;
}

export function InfographicBuilderPanel({
  baseShotUrl,
  initialDraft,
  authToken,
  historyId,
  sku,
  initialCloudUrl,
  onCloudUrlSynced,
  onDownloadBothPack,
}: InfographicBuilderPanelProps) {
  const [draft, setDraft] = useState<InfographicDraft>(initialDraft);
  const [asset, setAsset] = useState<PreparedProductAsset | null>(null);
  const [renderedUrl, setRenderedUrl] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [editorExpanded, setEditorExpanded] = useState<boolean>(false);
  const [cloudUrl, setCloudUrl] = useState<string | null>(initialCloudUrl || null);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced'>(
    initialCloudUrl ? 'synced' : 'idle'
  );
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const latestBlobRef = useRef<string | null>(null);
  const syncedHistoryIdRef = useRef<string | null>(
    initialCloudUrl && historyId ? historyId : null
  );
  const onCloudSyncedRef = useRef(onCloudUrlSynced);
  onCloudSyncedRef.current = onCloudUrlSynced;

  useEffect(() => {
    setDraft(initialDraft);
  }, [initialDraft]);

  useEffect(() => {
    setCloudUrl(initialCloudUrl || null);
    setSyncState(initialCloudUrl ? 'synced' : 'idle');
    syncedHistoryIdRef.current = initialCloudUrl && historyId ? historyId : null;
  }, [historyId, initialCloudUrl]);

  useEffect(() => {
    let cancelled = false;
    setAsset(null);
    prepareProductCutout(baseShotUrl)
      .then((prepared) => {
        if (!cancelled) setAsset(prepared);
      })
      .catch(() => {
        // Ignore load error
      });
    return () => {
      cancelled = true;
    };
  }, [baseShotUrl]);

  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsRendering(true);
      renderInfographic2000(asset, draft)
        .then((url) => {
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          if (latestBlobRef.current) {
            URL.revokeObjectURL(latestBlobRef.current);
          }
          latestBlobRef.current = url;
          setRenderedUrl(url);
        })
        .catch(() => {
          // Ignore render error
        })
        .finally(() => {
          if (!cancelled) setIsRendering(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [asset, draft]);

  useEffect(() => {
    if (!renderedUrl || !authToken || !historyId) return;
    let cancelled = false;
    const isInitialSync = syncedHistoryIdRef.current !== historyId;
    const delayMs = isInitialSync ? 80 : 900;

    const timer = window.setTimeout(() => {
      setSyncState('syncing');
      uploadStudioAssetToR2({
        authToken,
        historyId,
        slot: 'infographic',
        source: renderedUrl,
        sku,
      })
        .then((uploaded) => {
          if (cancelled) return;
          if (uploaded) {
            syncedHistoryIdRef.current = historyId;
            setCloudUrl(uploaded);
            setSyncState('synced');
            onCloudSyncedRef.current?.(uploaded);
          } else {
            setSyncState('idle');
          }
        })
        .catch(() => {
          if (!cancelled) setSyncState('idle');
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [renderedUrl, authToken, historyId, sku]);

  useEffect(() => {
    return () => {
      if (latestBlobRef.current) {
        URL.revokeObjectURL(latestBlobRef.current);
        latestBlobRef.current = null;
      }
    };
  }, []);

  const handleCopyR2Url = async () => {
    if (!cloudUrl) return;
    try {
      await navigator.clipboard.writeText(cloudUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const updateCallout = (idx: 0 | 1 | 2, field: 'tag' | 'desc', value: string) => {
    setDraft((prev) => {
      const nextCallouts: [InfographicCallout, InfographicCallout, InfographicCallout] = [
        { ...prev.callouts[0] },
        { ...prev.callouts[1] },
        { ...prev.callouts[2] },
      ];
      nextCallouts[idx][field] = value;
      return { ...prev, callouts: nextCallouts };
    });
  };

  return (
    <div className="mt-6 rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
              Shot #2 · Bonus Asset
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
              2000×2000px Feature Callout Infographic
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              ✓ Auto-Synthesized · 0 Extra Credits
            </span>
            {syncState === 'syncing' && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                ☁ Syncing R2...
              </span>
            )}
            {syncState === 'synced' && cloudUrl && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                ☁ R2 Archived (30d)
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Switch templates, brand colors, or edit callout copy below — re-renders locally at 2000×2000px and auto-syncs to R2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudUrl && (
            <button
              type="button"
              onClick={() => void handleCopyR2Url()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedUrl ? '✓ Copied #2 URL' : '🔗 Copy #2 URL'}
            </button>
          )}
          {renderedUrl && onDownloadBothPack && (
            <button
              type="button"
              onClick={() => onDownloadBothPack(renderedUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-500"
            >
              📦 Download 2-Shot Pack (#1 + #2)
            </button>
          )}
          {renderedUrl && (
            <button
              type="button"
              onClick={() =>
                triggerStudioDownload(
                  renderedUrl,
                  `workflowai-shot2-infographic-${draft.layout}-2000x2000`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              ⬇ Download #2 Infographic
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
            {renderedUrl ? (
              <img
                src={renderedUrl}
                alt="2000x2000px Feature Callout Infographic"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-400">
                Synthesizing 2000×2000px Infographic...
              </div>
            )}
            {isRendering && (
              <span className="absolute top-3 right-3 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                Updating 2000px Canvas...
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-4 lg:col-span-6">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold text-slate-800">
                1. Choose Infographic Layout (0 Credits):
              </p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {INFOGRAPHIC_LAYOUTS.map((ly) => {
                  const active = draft.layout === ly.id;
                  return (
                    <button
                      key={ly.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, layout: ly.id }))}
                      className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                          : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-900">
                        {ly.label}
                      </span>
                      <span className="mt-0.5 text-[10px] text-slate-500">
                        {ly.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {draft.layout === 'detail_loupe' && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-xs">
                <span className="font-bold text-indigo-950">🔍 Loupe Zoom Target:</span>
                {(['top', 'center', 'bottom'] as LoupeFocusZone[]).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, loupeFocus: z }))}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize transition ${
                      draft.loupeFocus === z
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {z === 'top'
                      ? 'Top Cap / Seal'
                      : z === 'center'
                      ? 'Center Body'
                      : 'Bottom Fine Print'}
                  </button>
                ))}
              </div>
            )}

            <div>
              <p className="text-xs font-bold text-slate-800">
                2. Brand Color Palette:
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {INFOGRAPHIC_THEMES.map((th) => {
                  const active = draft.theme === th.id;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, theme: th.id }))}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: th.swatch }}
                        className="h-3 w-3 rounded-full border border-white/40"
                      />
                      {th.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  3. Live Copy Editor (Instant Re-Render)
                </span>
                <button
                  type="button"
                  onClick={() => setEditorExpanded((v) => !v)}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  {editorExpanded ? 'Collapse Callouts ▲' : 'Edit All 3 Callouts ▼'}
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500">
                  Infographic Headline
                </label>
                <input
                  type="text"
                  value={draft.headline}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, headline: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              {editorExpanded && (
                <div className="space-y-2.5 pt-1">
                  {([0, 1, 2] as const).map((idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-white p-2.5"
                    >
                      <input
                        type="text"
                        value={draft.callouts[idx].tag}
                        onChange={(e) => updateCallout(idx, 'tag', e.target.value)}
                        placeholder={`Callout #${idx + 1} Bold Hook`}
                        className="w-full border-b border-slate-100 pb-1 text-xs font-extrabold uppercase text-indigo-700 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={draft.callouts[idx].desc}
                        onChange={(e) => updateCallout(idx, 'desc', e.target.value)}
                        placeholder="Supporting benefit description..."
                        className="mt-1.5 w-full text-xs text-slate-600 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            ✓ Automatic Foreground Cutout: White-background shots seamlessly blend onto dark &amp; warm palettes without white-box borders.
          </p>
        </div>
      </div>
    </div>
  );
}
// === END OF InfographicStudio.tsx ===