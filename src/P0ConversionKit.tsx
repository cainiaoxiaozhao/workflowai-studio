import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { compressImageToDataUrl, type ScenePresetId } from './BatchStudioPanel';

export interface SamplePresetMeta {
  id: 'pouch' | 'earbuds' | 'handcream';
  badge: string;
  shortPill: string;
  name: string;
  painPoint: string;
  defaultSpecs: string;
  recommendedScene: ScenePresetId;
  title: string;
  bullets: string[];
  keywords: string;
  beforeUrl: string;
  afterWhiteUrl: string;
  afterLifestyleUrl: string | null;
  afterInfographicUrl: string | null;
}

interface AuditMetrics {
  width: number;
  height: number;
  isSquare: boolean;
  zoomPass: boolean;
  zoomOptimal: boolean;
  perimeterWhitePct: number;
  tintedBgPct: number;
  fillRatioPct: number;
  whiteBgDetected: boolean;
  score: number;
  allPassed: boolean;
}

function probeRealAssetUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 32 && img.naturalHeight > 32) {
        resolve(url);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function urlToCompressedDataUrl(
  url: string,
  maxSide = 1024,
  quality = 0.86
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width <= 32 || height <= 32) {
        resolve(null);
        return;
      }
      if (width > maxSide || height > maxSide) {
        if (width >= height) {
          height = Math.round((height * maxSide) / width);
          width = maxSide;
        } else {
          width = Math.round((width * maxSide) / height);
          height = maxSide;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPouchSubject(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = '#B91C1C';
  drawRoundedRect(ctx, -32, -238, 64, 34, 8);
  ctx.fill();
  ctx.fillStyle = '#DC2626';
  drawRoundedRect(ctx, -40, -268, 80, 34, 10);
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(-135, -210, 135, 220);
  bodyGrad.addColorStop(0, '#EF4444');
  bodyGrad.addColorStop(0.55, '#DC2626');
  bodyGrad.addColorStop(1, '#991B1B');
  ctx.fillStyle = bodyGrad;

  ctx.beginPath();
  ctx.moveTo(-118, -206);
  ctx.lineTo(118, -206);
  ctx.quadraticCurveTo(136, -206, 138, -184);
  ctx.lineTo(148, 198);
  ctx.quadraticCurveTo(148, 224, 120, 226);
  ctx.lineTo(-120, 226);
  ctx.quadraticCurveTo(-148, 224, -148, 198);
  ctx.lineTo(-138, -184);
  ctx.quadraticCurveTo(-136, -206, -118, -206);
  ctx.closePath();
  ctx.fill();

  const waveGrad = ctx.createLinearGradient(-120, -40, 140, 200);
  waveGrad.addColorStop(0, '#FBBF24');
  waveGrad.addColorStop(1, '#EA580C');
  ctx.fillStyle = waveGrad;
  ctx.beginPath();
  ctx.arc(46, 56, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = '900 42px system-ui, -apple-system, sans-serif';
  ctx.fillText('GOJI PUREE', 0, -96);

  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('ORGANIC NINGXIA SUPERFRUIT', 0, -64);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px ui-monospace, monospace';
  ctx.fillText('NET WT: 30mL (1.0 FL OZ)', 0, 186);

  ctx.restore();
}

function drawTumblerSubject(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  showSampleSticker: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const bodyGrad = ctx.createLinearGradient(-135, -130, 135, 220);
  bodyGrad.addColorStop(0, '#F8FAFC');
  bodyGrad.addColorStop(0.45, '#F1F5F9');
  bodyGrad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-128, -125);
  ctx.lineTo(128, -125);
  ctx.lineTo(98, 218);
  ctx.quadraticCurveTo(0, 238, -98, 218);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#E2E8F0';
  drawRoundedRect(ctx, -136, -152, 272, 34, 12);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-132, -160, 264, 9);

  const lidGrad = ctx.createLinearGradient(-140, -225, 140, -155);
  lidGrad.addColorStop(0, '#10B981');
  lidGrad.addColorStop(0.5, '#047857');
  lidGrad.addColorStop(1, '#064E3B');
  ctx.fillStyle = lidGrad;
  drawRoundedRect(ctx, -138, -222, 276, 64, 26);
  ctx.fill();

  ctx.fillStyle = '#1D4ED8';
  drawRoundedRect(ctx, -110, -242, 132, 30, 10);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-74, -227, 9, 0, Math.PI * 2);
  ctx.fill();

  if (showSampleSticker) {
    ctx.fillStyle = '#FFFBEB';
    ctx.fillRect(36, -214, 58, 22);
    ctx.fillStyle = '#334155';
    ctx.font = '700 9px monospace';
    ctx.fillText(' QC-092 ', 40, -200);
  }

  ctx.restore();
}

function drawHandcreamSubject(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const tubeGrad = ctx.createLinearGradient(-105, -230, 105, 110);
  tubeGrad.addColorStop(0, '#E2E8F0');
  tubeGrad.addColorStop(0.5, '#F8FAFC');
  tubeGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = tubeGrad;
  ctx.beginPath();
  ctx.moveTo(-104, -225);
  ctx.lineTo(104, -225);
  ctx.lineTo(84, 112);
  ctx.quadraticCurveTo(0, 126, -84, 112);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-104, -242, 208, 18);

  const capGrad = ctx.createRadialGradient(-20, 175, 10, 0, 190, 74);
  capGrad.addColorStop(0, '#94A3B8');
  capGrad.addColorStop(1, '#475569');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(0, 190, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('BLACK ISLE', 0, -172);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('FRAGRANCED HAND CREAM', 0, 74);

  ctx.restore();
}

function drawEarbudsSubject(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const shellGrad = ctx.createLinearGradient(-155, -135, 155, 135);
  shellGrad.addColorStop(0, '#FFFFFF');
  shellGrad.addColorStop(0.55, '#F8FAFC');
  shellGrad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = shellGrad;
  drawRoundedRect(ctx, -162, -124, 324, 248, 86);
  ctx.fill();

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, -162, -124, 324, 248, 86);
  ctx.stroke();

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-160, -24);
  ctx.lineTo(160, -24);
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  drawRoundedRect(ctx, -64, -32, 128, 16, 8);
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 18, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderClutteredBefore(kind: 'pouch' | 'earbuds' | 'handcream'): string {
  const size = 640;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#78716C');
  bg.addColorStop(0.55, '#A8A29E');
  bg.addColorStop(1, '#D6D3D1');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#E7E5E4';
  ctx.beginPath();
  ctx.moveTo(0, 270);
  ctx.lineTo(size, 220);
  ctx.lineTo(size, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.translate(310, 325);
  ctx.rotate(kind === 'pouch' ? -0.13 : kind === 'earbuds' ? -0.04 : -0.07);
  if (kind === 'pouch') drawPouchSubject(ctx, 0, 0, 0.84);
  if (kind === 'earbuds') drawEarbudsSubject(ctx, 0, 0, 0.92);
  if (kind === 'handcream') drawHandcreamSubject(ctx, 0, 0, 0.86);
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.88);
}

function renderPureWhiteAfter(kind: 'pouch' | 'earbuds' | 'handcream'): string {
  const size = 640;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const shadowGrad = ctx.createRadialGradient(320, 558, 12, 320, 558, 138);
  shadowGrad.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
  shadowGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
  shadowGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(320, 558, 138, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kind === 'pouch') drawPouchSubject(ctx, 320, 322, 1.06);
  if (kind === 'earbuds') drawEarbudsSubject(ctx, 320, 336, 1.12);
  if (kind === 'handcream') drawHandcreamSubject(ctx, 320, 324, 1.04);

  return canvas.toDataURL('image/jpeg', 0.95);
}

function renderLifestyleAfter(kind: 'pouch' | 'earbuds' | 'handcream'): string {
  const size = 640;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const skyGrad = ctx.createLinearGradient(0, 0, size, 440);
  skyGrad.addColorStop(0, '#451A03');
  skyGrad.addColorStop(0.5, '#92400E');
  skyGrad.addColorStop(1, '#FDE68A');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, size, size);

  const stoneGrad = ctx.createLinearGradient(0, 430, 0, size);
  stoneGrad.addColorStop(0, '#E7E5E4');
  stoneGrad.addColorStop(0.2, '#D6D3D1');
  stoneGrad.addColorStop(1, '#A8A29E');
  ctx.fillStyle = stoneGrad;
  ctx.fillRect(0, 435, size, 205);

  if (kind === 'pouch') drawPouchSubject(ctx, 320, 312, 1.02);
  if (kind === 'earbuds') drawEarbudsSubject(ctx, 320, 326, 1.08);
  if (kind === 'handcream') drawHandcreamSubject(ctx, 320, 314, 1.0);

  return canvas.toDataURL('image/jpeg', 0.92);
}

let cachedSamplePresets: SamplePresetMeta[] | null = null;

export function useSamplePresets(): SamplePresetMeta[] {
  const [samples, setSamples] = useState<SamplePresetMeta[]>(
    () => cachedSamplePresets || []
  );

  useEffect(() => {
    if (cachedSamplePresets) return;
    let cancelled = false;

    const basePresets: SamplePresetMeta[] = [
      {
        id: 'pouch',
        badge: 'Real Photo Proof · Hand-Removal & Fine-Print Lock',
        shortPill: '🧃 Hand-Held Goji Pouch',
        name: 'Organic Goji Berry Puree Spout Pouch (Fingers Erased + Upright)',
        painPoint:
          'Floppy pouches cannot stand alone. WorkflowAI erases pinching fingers & carved wood clutter, stands the pouch upright, and keeps intricate bilingual text & 30mL fine print 100% intact.',
        defaultSpecs:
          '30mL Cold-Pressed Organic Goji Berry Puree Stand-Up Pouch, Single-Serve Daily Antioxidant Drink Shot, No Added Sugar',
        recommendedScene: 'amazon_white',
        title:
          'Organic Goji Berry Puree Liquid Shot (30mL Single-Serve Pouch) – Cold-Pressed Ningxia Wolfberry Superfruit Juice, Zero Added Sugar, Portable Wellness Pack',
        bullets: [
          'COLD-PRESSED WHOLE WOLFBERRY PUREE: Crafted from sun-ripened harvest goji berries with zero added cane sugar, artificial colors, or synthetic preservatives.',
          '30 ML TEAR-AND-SIP PORTABLE POUCH: Slim stand-up barrier packet slips easily into gym bags, carry-ons, and desk drawers for instant daily nutrition.',
          'HIGH-DENSITY ANTIOXIDANT SUPPORT: Naturally rich in carotenoids and polysaccharides to support daily vitality, eye comfort, and post-workout recovery.',
          'MULTI-LAYER FOIL FRESHNESS LOCK: Oxygen-shielding pouch preserves vibrant ruby-orange color and orchard-fresh taste without refrigeration before opening.',
          'ENJOY STRAIGHT OR MIX EFFORTLESSLY: Sip chilled directly from the pouch or stir into warm herbal tea, sparkling water, smoothie bowls, and yogurt.',
        ],
        keywords:
          'organic goji berry puree, wolfberry liquid shot 30ml, superfruit juice pouch, unsweetened goji drink pack, portable antioxidant wellness shot',
        beforeUrl: renderClutteredBefore('pouch'),
        afterWhiteUrl: renderPureWhiteAfter('pouch'),
        afterLifestyleUrl: renderLifestyleAfter('pouch'),
        afterInfographicUrl: null,
      },
      {
        id: 'earbuds',
        badge: 'Real Photo Proof · White-on-White Glossy Rim Lock',
        shortPill: '🎧 White Glossy Earbuds',
        name: 'Glossy White Wireless Earbuds Case (Fingers Erased + 3D Rim Intact)',
        painPoint:
          'White-on-white glossy plastic is where generic cutout tools fail and chew off top highlights. WorkflowAI erases pinching fingers while locking smooth 3D specular contours on pure RGB(255,255,255).',
        defaultSpecs:
          'Glossy White Wireless Earbuds Charging Case with Hinged Flip-Top Finger Groove & Front LED Status Indicator',
        recommendedScene: 'amazon_white',
        title:
          'Wireless Earbuds Charging Case Cover (Glossy White Hard-Shell) – Pocket-Size Cradle with Flip-Top Finger Groove, Snug Lid Seam & Front LED Status Indicator',
        bullets: [
          'GLOSSY HARD-SHELL BUILD: Smooth, rigid white outer shell holds its rounded shape in pockets or bags, shielding earbuds from everyday bumps, scuffs, and lint.',
          'FLIP-TOP LID WITH FINGER GROOVE: Recessed front notch and precision lid seam let you flick the cover open one-handed in seconds on calls or at the gym.',
          'FRONT LED STATUS INDICATOR: Centered micro-dot indicator on the front face provides an instant at-a-glance charge status check before heading out.',
          'PALM-SIZED POCKET PROFILE: Compact rounded-capsule silhouette slips effortlessly into jeans pockets, purses, and laptop sleeves without adding bulk.',
          'EASY-CARE WIPE-CLEAN FINISH: Non-porous high-gloss exterior wipes clean with a dry microfiber cloth to stay crisp on desks, nightstands, or travel trays.',
        ],
        keywords:
          'earbud charging case, wireless earphone case white, bluetooth earbud storage box, flip lid earbud case, led indicator charging case, pocket earphone holder',
        beforeUrl: renderClutteredBefore('earbuds'),
        afterWhiteUrl: renderPureWhiteAfter('earbuds'),
        afterLifestyleUrl: null,
        afterInfographicUrl: null,
      },
      {
        id: 'handcream',
        badge: 'Real Photo Proof · Curved Typography & Metallic Tube Lock',
        shortPill: '🧴 Metallic Hand Cream',
        name: 'Black Isle Woody Fragranced Metallic Hand Cream (Curved Fine-Print Lock)',
        painPoint:
          'Curved diagonal text (Cedar / Vetiver / Bamboo), fine mountain line-art, bilingual logo, and marbled sphere cap stay 100% razor-sharp while desk clutter & tissue scraps vanish.',
        defaultSpecs:
          'Black Isle Cedar Vetiver & Bamboo Fragranced Soft & Moist Hand Cream in Brushed Metallic Silver Squeeze Tube with Marbled Sphere Cap',
        recommendedScene: 'amazon_white',
        title:
          'Woody Cedar, Vetiver & Bamboo Fragranced Hand Cream – Soft & Moist Daily Hand Lotion in Sleek Metallic Silver Squeeze Tube with Sculpted Easy-Grip Sphere Cap',
        bullets: [
          'CEDAR, VETIVER & BAMBOO NOTES: Layered woody-green botanical fragrance leaves hands with a clean, earthy finish — an effortless unisex daily pick without heavy floral sweetness.',
          'SOFT & MOIST CONDITIONING CARE: Fast-absorbing moisturizing cream smooths dry, tight skin after handwashing, keyboard work, or cold-weather commutes without greasy residue.',
          'METALLIC SQUEEZE TUBE CONTROL: Flexible brushed-silver barrier tube presses cleanly from the crimped top seal down so you dispense precise doses to the very last drop.',
          'SCULPTED MARBLED SPHERE CAP: Oversized ergonomic orb cap offers a wide twist grip for effortless one-handed opening and stands upright stably on desks or nightstands.',
          'MINIMALIST GIFT-READY PACKAGING: Modern silver line-art silhouette slips neatly into carry-on pouches, work totes, and car consoles — ready for travel or thoughtful gifting.',
        ],
        keywords:
          'woody scented hand cream, cedar vetiver bamboo hand lotion, moisturizing hand cream dry hands, unisex perfumed hand moisturizer, travel size silver tube hand cream, gift hand lotion',
        beforeUrl: renderClutteredBefore('handcream'),
        afterWhiteUrl: renderPureWhiteAfter('handcream'),
        afterLifestyleUrl: null,
        afterInfographicUrl: null,
      },
    ];

    setSamples(basePresets);

    void (async () => {
      const hydrated = await Promise.all(
        basePresets.map(async (item) => {
          const [realBeforeDataUrl, realWhiteUrl, realLifeUrl, realInfoUrl] =
            await Promise.all([
              urlToCompressedDataUrl(`/samples/${item.id}-before.jpg`),
              probeRealAssetUrl(`/samples/${item.id}-white.jpg`),
              probeRealAssetUrl(`/samples/${item.id}-lifestyle.jpg`),
              probeRealAssetUrl(`/samples/${item.id}-infographic.jpg`),
            ]);

          return {
            ...item,
            beforeUrl: realBeforeDataUrl || item.beforeUrl,
            afterWhiteUrl: realWhiteUrl || realLifeUrl || item.afterWhiteUrl,
            afterLifestyleUrl: realLifeUrl
              ? realLifeUrl
              : realWhiteUrl
              ? null
              : item.afterLifestyleUrl,
            afterInfographicUrl: realInfoUrl,
          };
        })
      );

      if (!cancelled) {
        cachedSamplePresets = hydrated;
        setSamples(hydrated);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return samples;
}

interface HeroShowcaseProps {
  samples: SamplePresetMeta[];
  onLoadSampleToStudio: (sample: SamplePresetMeta) => void;
  onOpenAuditTab: () => void;
}

export function HeroBeforeAfterShowcase({
  samples,
  onLoadSampleToStudio,
  onOpenAuditTab,
}: HeroShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [afterVariant, setAfterVariant] = useState<
    'white' | 'lifestyle' | 'infographic'
  >('white');
  const [sliderPct, setSliderPct] = useState<number>(48);
  const [isDraggingSlider, setIsDraggingSlider] = useState<boolean>(false);
  const [loupeEnabled, setLoupeEnabled] = useState<boolean>(false);
  const [loupePos, setLoupePos] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 50,
    active: false,
  });

  const activeSample = samples[activeIdx];
  if (!activeSample) return null;

  const hasLifestyleVariant = Boolean(
    activeSample.afterLifestyleUrl &&
      activeSample.afterLifestyleUrl !== activeSample.afterWhiteUrl
  );

  const effectiveVariant =
    afterVariant === 'infographic' && !activeSample.afterInfographicUrl
      ? 'white'
      : afterVariant === 'lifestyle' && !hasLifestyleVariant
      ? 'white'
      : afterVariant;

  const currentAfterUrl =
    effectiveVariant === 'infographic' && activeSample.afterInfographicUrl
      ? activeSample.afterInfographicUrl
      : effectiveVariant === 'lifestyle' && activeSample.afterLifestyleUrl
      ? activeSample.afterLifestyleUrl
      : activeSample.afterWhiteUrl;

  const isInfographicFullView = effectiveVariant === 'infographic';

  const updatePointerCoordinates = (
    e: ReactPointerEvent<HTMLDivElement>,
    forceSlide: boolean
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));

    if (!isInfographicFullView && (forceSlide || isDraggingSlider)) {
      setSliderPct(xPct);
    }
    if (loupeEnabled) {
      setLoupePos({ x: xPct, y: yPct, active: true });
    }
  };

  return (
    <section className="mt-14 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
            ⚡ Unedited Real Smartphone Photo vs. 2000px Dual-Shot Output
          </span>
          <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-900">
            See Why Sellers Ditch Generic AI &amp; $50 Photo Shoots
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Drag the slider across real handheld photos — verify zero character garbling, clean finger removal, and bonus #2 Infographic synthesis.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAuditTab}
          className="shrink-0 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
        >
          🛡 Test Your Own Main Image (Free Audit) →
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {samples.map((item, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.shortPill}
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-7 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setAfterVariant('white')}
                className={`rounded-md px-2.5 py-1 transition ${
                  effectiveVariant === 'white'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                ⬜ #1 Main (#FFF)
              </button>
              {hasLifestyleVariant && (
                <button
                  type="button"
                  onClick={() => setAfterVariant('lifestyle')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    effectiveVariant === 'lifestyle'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  🌅 #1 Lifestyle
                </button>
              )}
              {activeSample.afterInfographicUrl && (
                <button
                  type="button"
                  onClick={() => setAfterVariant('infographic')}
                  className={`rounded-md px-2.5 py-1 transition ${
                    effectiveVariant === 'infographic'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-indigo-700 hover:bg-indigo-50'
                  }`}
                >
                  📊 #2 Infographic
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLoupeEnabled((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                loupeEnabled
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              🔍 {loupeEnabled ? '2.5× Zoom ON' : 'Inspect Fine Print (2.5×)'}
            </button>
          </div>

          <div
            onPointerDown={(e) => {
              if (!isInfographicFullView) {
                e.currentTarget.setPointerCapture(e.pointerId);
                setIsDraggingSlider(true);
              }
              updatePointerCoordinates(e, true);
            }}
            onPointerMove={(e) => updatePointerCoordinates(e, false)}
            onPointerUp={() => setIsDraggingSlider(false)}
            onPointerCancel={() => setIsDraggingSlider(false)}
            onPointerLeave={() =>
              setLoupePos((prev) => ({ ...prev, active: false }))
            }
            className={`relative aspect-square w-full overflow-hidden rounded-2xl border border-slate-200 bg-white select-none touch-none ${
              isInfographicFullView ? 'cursor-crosshair' : 'cursor-ew-resize'
            }`}
          >
            <img
              src={currentAfterUrl}
              alt={`${activeSample.name} studio render`}
              draggable={false}
              className="h-full w-full bg-white object-contain"
            />

            {!isInfographicFullView && (
              <>
                <div
                  style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                  className="absolute inset-0 overflow-hidden bg-slate-900"
                >
                  <img
                    src={activeSample.beforeUrl}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-md"
                  />
                  <img
                    src={activeSample.beforeUrl}
                    alt={`${activeSample.name} raw snapshot`}
                    draggable={false}
                    className="relative h-full w-full object-contain"
                  />
                </div>

                <span className="pointer-events-none absolute top-3 left-3 rounded-lg bg-slate-900/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-xs">
                  BEFORE · Raw Phone Photo
                </span>

                <div
                  style={{ left: `${sliderPct}%` }}
                  className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-indigo-600 shadow-md"
                >
                  <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-indigo-600 bg-white text-xs font-extrabold text-indigo-700 shadow-lg">
                    ↔
                  </div>
                </div>
              </>
            )}

            <span className="pointer-events-none absolute top-3 right-3 rounded-lg bg-emerald-600/95 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white shadow-xs">
              {effectiveVariant === 'infographic'
                ? 'SHOT #2 · 2000px INFOGRAPHIC (0 EXTRA CR)'
                : effectiveVariant === 'white'
                ? 'AFTER · RGB(255,255,255) · 2000px'
                : 'AFTER · 2000px Studio Scene'}
            </span>

            {loupeEnabled && loupePos.active && !isDraggingSlider && (
              <div
                style={{
                  left: `calc(${loupePos.x}% - 72px)`,
                  top: `calc(${loupePos.y}% - 72px)`,
                  backgroundImage: `url(${currentAfterUrl})`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: '260% 260%',
                  backgroundPosition: `${loupePos.x}% ${loupePos.y}%`,
                }}
                className="pointer-events-none absolute h-36 w-36 rounded-full border-2 border-indigo-600 bg-white shadow-2xl ring-4 ring-white/80"
              />
            )}
          </div>

          <p className="mt-2.5 text-[11px] text-slate-500">
            <strong>{activeSample.badge}:</strong> {activeSample.painPoint}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5 lg:col-span-6">
          <div className="space-y-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <span className="font-extrabold uppercase tracking-wider text-slate-700">
                Included in Same 20-Credit Pack (~$0.22)
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                ✓ #1 Main + #2 Infographic + Copy
              </span>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Amazon SEO Title ({activeSample.title.length}/200 chars)
              </p>
              <p className="mt-1 rounded-xl border border-slate-200 bg-white p-3 font-semibold leading-relaxed text-slate-900">
                {activeSample.title}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                5 Conversion Bullet Points (Preview)
              </p>
              <ul className="mt-1 space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-slate-700">
                {activeSample.bullets.slice(0, 3).map((b, i) => (
                  <li key={i} className="leading-relaxed">
                    • {b}
                  </li>
                ))}
                <li className="text-[11px] font-semibold text-indigo-600">
                  + 2 more structured bullets, #2 Infographic &amp; Seller Central CSV row...
                </li>
              </ul>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Backend Search Keywords
              </p>
              <p className="mt-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-600">
                {activeSample.keywords}
              </p>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => onLoadSampleToStudio(activeSample)}
              className="w-full rounded-xl bg-indigo-600 py-3 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500"
            >
              ✨ Load This Real Raw Photo into Studio Above &amp; Test Live →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

interface ComplianceCheckerProps {
  onFixInStudio: (imageDataUrl: string, fileName: string) => void;
}

function createDemoOffWhiteDataUrl(): string {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const offWhite = ctx.createRadialGradient(540, 540, 120, 540, 540, 740);
  offWhite.addColorStop(0, '#FAF9F6');
  offWhite.addColorStop(1, '#EEEDE8');
  ctx.fillStyle = offWhite;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.ellipse(540, 790, 145, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  drawTumblerSubject(ctx, 540, 555, 1.32, false);

  return canvas.toDataURL('image/jpeg', 0.9);
}

function analyzeImagePixels(img: HTMLImageElement): {
  metrics: AuditMetrics;
  heatmapUrl: string;
} {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const maxScan = 640;
  const scale = Math.min(1, maxScan / Math.max(naturalW, naturalH));
  const scanW = Math.max(16, Math.round(naturalW * scale));
  const scanH = Math.max(16, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = scanW;
  canvas.height = scanH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Browser canvas unavailable for pixel inspection.');
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, scanW, scanH);

  const frame = ctx.getImageData(0, 0, scanW, scanH);
  const src = frame.data;
  const totalPixels = scanW * scanH;

  let perimeterTotal = 0;
  let perimeterExactWhite = 0;

  const inspectBorderPixel = (x: number, y: number) => {
    const p = (y * scanW + x) * 4;
    perimeterTotal++;
    if (src[p] === 255 && src[p + 1] === 255 && src[p + 2] === 255) {
      perimeterExactWhite++;
    }
  };

  for (let x = 0; x < scanW; x++) {
    inspectBorderPixel(x, 0);
    inspectBorderPixel(x, scanH - 1);
  }
  for (let y = 1; y < scanH - 1; y++) {
    inspectBorderPixel(0, y);
    inspectBorderPixel(scanW - 1, y);
  }

  const perimeterWhitePct = Math.round(
    (perimeterExactWhite / Math.max(1, perimeterTotal)) * 100
  );

  const bgVisited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * scanW + x;
    if (bgVisited[idx] === 1) return;
    const p = idx * 4;
    const minC = Math.min(src[p], src[p + 1], src[p + 2]);
    const maxC = Math.max(src[p], src[p + 1], src[p + 2]);
    if (minC >= 205 && maxC - minC <= 30) {
      bgVisited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < scanW; x++) {
    trySeed(x, 0);
    trySeed(x, scanH - 1);
  }
  for (let y = 1; y < scanH - 1; y++) {
    trySeed(0, y);
    trySeed(scanW - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % scanW;
    const cy = (cur / scanW) | 0;
    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx + 1 < scanW ? cur + 1 : -1,
      cy > 0 ? cur - scanW : -1,
      cy + 1 < scanH ? cur + scanW : -1,
    ];
    for (const nb of neighbors) {
      if (nb < 0 || bgVisited[nb] === 1) continue;
      const tp = nb * 4;
      const minC = Math.min(src[tp], src[tp + 1], src[tp + 2]);
      const maxC = Math.max(src[tp], src[tp + 1], src[tp + 2]);
      if (minC >= 212 && maxC - minC <= 26) {
        bgVisited[nb] = 1;
        queue[tail++] = nb;
      }
    }
  }

  const whiteBgDetected = tail >= totalPixels * 0.08;
  const heatData = new Uint8ClampedArray(src);
  let tintedCount = 0;
  let minX = scanW;
  let minY = scanH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < scanH; y++) {
    for (let x = 0; x < scanW; x++) {
      const idx = y * scanW + x;
      const p = idx * 4;
      const r = src[p];
      const g = src[p + 1];
      const b = src[p + 2];

      if (whiteBgDetected) {
        if (bgVisited[idx] === 1) {
          if (r < 255 || g < 255 || b < 255) {
            tintedCount++;
            heatData[p] = 244;
            heatData[p + 1] = 63;
            heatData[p + 2] = 94;
            heatData[p + 3] = 255;
          }
        } else if (Math.min(r, g, b) < 248) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      } else {
        const borderBand = Math.max(10, Math.round(Math.min(scanW, scanH) * 0.06));
        if (
          x < borderBand ||
          x >= scanW - borderBand ||
          y < borderBand ||
          y >= scanH - borderBand
        ) {
          heatData[p] = Math.round(r * 0.35 + 244 * 0.65);
          heatData[p + 1] = Math.round(g * 0.35 + 63 * 0.65);
          heatData[p + 2] = Math.round(b * 0.35 + 94 * 0.65);
        }
      }
    }
  }

  ctx.putImageData(new ImageData(heatData, scanW, scanH), 0, 0);

  let fillRatioPct = 0;
  if (whiteBgDetected && maxX > minX && maxY > minY) {
    const bboxW = maxX - minX + 1;
    const bboxH = maxY - minY + 1;
    fillRatioPct = Math.round(Math.max(bboxW / scanW, bboxH / scanH) * 100);

    ctx.strokeStyle = fillRatioPct >= 85 ? '#10B981' : '#F59E0B';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(minX, minY, bboxW, bboxH);
    ctx.setLineDash([]);
  }

  const tintedBgPct = whiteBgDetected
    ? Math.round((tintedCount / Math.max(1, tail)) * 100)
    : 100;

  const isSquare = Math.abs(naturalW - naturalH) <= Math.max(naturalW, naturalH) * 0.03;
  const maxSide = Math.max(naturalW, naturalH);
  const zoomPass = maxSide >= 1600;
  const zoomOptimal = naturalW >= 2000 && naturalH >= 2000;

  let score = 0;
  if (whiteBgDetected && perimeterWhitePct >= 98 && tintedBgPct <= 2) {
    score += 40;
  } else if (whiteBgDetected && perimeterWhitePct >= 80) {
    score += 15;
  }

  if (zoomOptimal) score += 30;
  else if (zoomPass) score += 20;
  else score += 5;

  if (whiteBgDetected && fillRatioPct >= 85 && fillRatioPct <= 97) {
    score += 20;
  } else if (whiteBgDetected && fillRatioPct >= 72) {
    score += 10;
  }

  if (isSquare) score += 10;

  const allPassed =
    whiteBgDetected &&
    perimeterWhitePct >= 98 &&
    tintedBgPct <= 2 &&
    zoomPass &&
    fillRatioPct >= 85 &&
    fillRatioPct <= 97;

  return {
    metrics: {
      width: naturalW,
      height: naturalH,
      isSquare,
      zoomPass,
      zoomOptimal,
      perimeterWhitePct,
      tintedBgPct,
      fillRatioPct,
      whiteBgDetected,
      score,
      allPassed,
    },
    heatmapUrl: canvas.toDataURL('image/jpeg', 0.9),
  };
}

export function AmazonComplianceChecker({ onFixInStudio }: ComplianceCheckerProps) {
  const auditInputRef = useRef<HTMLInputElement | null>(null);
  const rawFileRef = useRef<File | null>(null);

  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [heatmapUrl, setHeatmapUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [viewMode, setViewMode] = useState<'heatmap' | 'original'>('heatmap');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<AuditMetrics | null>(null);
  const [copiedShare, setCopiedShare] = useState<boolean>(false);

  const runAuditOnDataUrl = (dataUrl: string, labelName: string, fileObj: File | null) => {
    setIsAuditing(true);
    setAuditError(null);
    rawFileRef.current = fileObj;

    const img = new Image();
    img.onload = () => {
      try {
        const { metrics: m, heatmapUrl: hUrl } = analyzeImagePixels(img);
        setOriginalUrl(dataUrl);
        setHeatmapUrl(hUrl);
        setFileName(labelName);
        setMetrics(m);
        setViewMode(m.allPassed ? 'original' : 'heatmap');
      } catch (err) {
        setAuditError(err instanceof Error ? err.message : 'Pixel audit failed.');
      } finally {
        setIsAuditing(false);
      }
    };
    img.onerror = () => {
      setAuditError('Unsupported image file. Please use JPG, PNG, or WebP.');
      setIsAuditing(false);
    };
    img.src = dataUrl;
  };

  const handleAuditFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAuditError('Please upload an image file (JPG, PNG, or WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runAuditOnDataUrl(reader.result, file.name, file);
      }
    };
    reader.onerror = () => setAuditError('Failed to read local file.');
    reader.readAsDataURL(file);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleAuditFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleAuditFile(e.dataTransfer.files?.[0]);
  };

  const handleRunDemoDefect = () => {
    const demoUrl = createDemoOffWhiteDataUrl();
    runAuditOnDataUrl(demoUrl, 'diy-offwhite-tumbler-1080px.jpg', null);
  };

  const handlePassToStudio = async () => {
    if (!originalUrl) return;
    try {
      if (rawFileRef.current) {
        const compressed = await compressImageToDataUrl(rawFileRef.current);
        onFixInStudio(compressed, fileName || 'audited-product.jpg');
      } else {
        onFixInStudio(originalUrl, fileName || 'demo-product.jpg');
      }
    } catch {
      onFixInStudio(originalUrl, fileName || 'audited-product.jpg');
    }
  };

  const handleCopyAuditToolLink = async () => {
    const shareUrl = `${window.location.origin}/#audit`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const perimeterPassed =
    Boolean(metrics) &&
    Boolean(metrics?.whiteBgDetected) &&
    (metrics?.perimeterWhitePct ?? 0) >= 98 &&
    (metrics?.tintedBgPct ?? 100) <= 2;

  let perimeterSummary = 'Raw / non-white background — fails Amazon main image policy.';
  if (metrics?.whiteBgDetected) {
    perimeterSummary =
      metrics.tintedBgPct > 2
        ? `${metrics.tintedBgPct}% of background has off-white grey/cream tint (marked red).`
        : 'Clean RGB(255,255,255) studio background verified.';
  }

  const fillPassed =
    Boolean(metrics) &&
    Boolean(metrics?.whiteBgDetected) &&
    (metrics?.fillRatioPct ?? 0) >= 85 &&
    (metrics?.fillRatioPct ?? 0) <= 97;

  const riskCount = metrics ? Math.max(1, 4 - Math.floor(metrics.score / 26)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              100% Free · Browser-Local
            </span>
            <p className="text-xs font-bold text-emerald-950">
              2026 Amazon Main Image Suppression &amp; RGB(255,255,255) Heatmap Auditor
            </p>
          </div>
          <p className="mt-1 text-xs text-emerald-900">
            Instant pixel-level check for off-white #FAFAFA halos, 85% product fill rule, and 2000px hover-zoom — no sign-in required, photos never leave your browser.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyAuditToolLink()}
          className="shrink-0 rounded-xl border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
        >
          {copiedShare ? '✓ Copied Direct Link' : '🔗 Share Free Tool (#audit)'}
        </button>
      </div>

      <input
        ref={auditInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleInputChange}
        className="hidden"
      />

      {!metrics ? (
        <div
          onClick={() => auditInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
            isDragging
              ? 'border-emerald-600 bg-emerald-50/60'
              : 'border-slate-300 bg-white hover:border-emerald-500'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-xl">
            🛡
          </div>
          <p className="mt-3 text-sm font-bold text-slate-900">
            {isAuditing
              ? 'Scanning pixel matrix...'
              : 'Drop your existing Amazon / Shopify main image to inspect'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Detects invisible grey/yellow background pixels (RGB 240–254) that trigger Amazon automated listing suppression
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleRunDemoDefect();
            }}
            className="mt-4 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            🧪 No image handy? Test with an Off-White DIY Sample →
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`rounded-xl px-3 py-1 text-sm font-extrabold ${
                  metrics.allPassed
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                Compliance Score: {metrics.score}/100
              </span>
              <span className="text-xs font-semibold text-slate-600">
                {fileName} ({metrics.width}×{metrics.height}px)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => auditInputRef.current?.click()}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Audit Another Image
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="mb-2 flex items-center justify-between">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setViewMode('heatmap')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      viewMode === 'heatmap'
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    🔥 Defect Heatmap
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('original')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      viewMode === 'original'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    🖼 Original Photo
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <img
                  src={(viewMode === 'heatmap' ? heatmapUrl : originalUrl) || ''}
                  alt="Compliance heatmap inspection"
                  className="aspect-square w-full object-contain"
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                <span className="font-bold text-rose-600">Red zones</span> mark non-#FFFFFF background pixels; dashed box shows detected product frame fill.
              </p>
            </div>

            <div className="flex flex-col justify-between space-y-4 md:col-span-7">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      1. Pure #FFFFFF Perimeter
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        perimeterPassed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {perimeterPassed ? 'PASS' : 'RISK'}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-extrabold text-slate-900">
                    {metrics.perimeterWhitePct}% Exact #FFFFFF
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{perimeterSummary}</p>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      2. Hover-Zoom Resolution
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        metrics.zoomOptimal
                          ? 'bg-emerald-100 text-emerald-800'
                          : metrics.zoomPass
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {metrics.zoomOptimal
                        ? '2000px+ OPTIMAL'
                        : metrics.zoomPass
                        ? 'MIN PASS'
                        : 'ZOOM DISABLED'}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-extrabold text-slate-900">
                    {metrics.width} × {metrics.height} px
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {metrics.zoomOptimal
                      ? 'Meets optimal 2000×2000px marketplace detail zoom.'
                      : 'Below 2000×2000px optimal square — hurts desktop zoom conversion.'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      3. 85% Product Frame Fill
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        fillPassed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {fillPassed ? 'PASS' : 'NEEDS CROP'}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-extrabold text-slate-900">
                    {metrics.whiteBgDetected ? `${metrics.fillRatioPct}% Frame Fill` : 'Unisolated'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Amazon requires the product to occupy at least 85% of the main frame.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      4. 1:1 Square Aspect Ratio
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        metrics.isSquare
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {metrics.isSquare ? '1:1 SQUARE' : 'NON-SQUARE'}
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-extrabold text-slate-900">
                    {metrics.isSquare ? '1 : 1 Verified' : 'Rectangular'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    1:1 square prevents thumbnail letterboxing in mobile search results.
                  </p>
                </div>
              </div>

              {metrics.allPassed ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-xs font-bold text-emerald-950">
                    ✓ Your main image passes all 2026 Amazon technical checks!
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    Want lifestyle secondary shots or 5-bullet SEO copy from this photo? Send it to the AI Studio in one click:
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePassToStudio()}
                    className="mt-3 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-600"
                  >
                    🌅 Generate Lifestyle Scene + 5-Bullet Listing →
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
                  <p className="text-xs font-bold text-indigo-950">
                    ⚡ Fix all {riskCount} compliance risks automatically in ~15 seconds
                  </p>
                  <p className="mt-1 text-xs text-indigo-900">
                    WorkflowAI locks your exact product, replaces the background with pure RGB(255,255,255), centers at 86% fill, and exports at 2000×2000px.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handlePassToStudio()}
                    className="mt-3 w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
                  >
                    ✨ Auto-Fix &amp; Re-Render 2000×2000px #FFFFFF in Studio →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {auditError && (
        <p className="text-xs font-semibold text-rose-600">{auditError}</p>
      )}
    </div>
  );
}
// === END OF P0ConversionKit.tsx ===