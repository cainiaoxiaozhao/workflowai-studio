import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  processStudioCompliance,
  triggerStudioDownload,
  type ScenePresetId,
  type StudioComplianceReport,
} from './studioCompliance';
import {
  buildInfographicDraft,
  INFOGRAPHIC_LAYOUTS,
  INFOGRAPHIC_THEMES,
  prepareProductCutout,
  renderInfographic2000,
  type InfographicDraft,
  type InfographicLayoutId,
  type InfographicThemeId,
} from './InfographicStudio';
import {
  exportAmazonSellerCsv,
  exportShopifyProductCsv,
  uploadStudioAssetToR2,
  type MarketplaceCsvRowInput,
} from './cloudAssets';

export type { ScenePresetId };

export interface StructuredListing {
  title: string;
  mobileTitle: string;
  bullets: string[];
  searchKeywords: string;
  secondaryShot: string;
}

export const SCENE_OPTIONS: {
  id: ScenePresetId;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    id: 'amazon_white',
    label: '⬜ Amazon Pure White',
    shortLabel: '⬜ Pure White',
    desc: 'RGB(255,255,255) · 86% fill · 2000px Zoom',
  },
  {
    id: 'lifestyle_warm',
    label: '🌅 Lifestyle Scene',
    shortLabel: '🌅 Lifestyle',
    desc: 'Golden-hour context · 2000px HD Square',
  },
  {
    id: 'studio_minimal',
    label: '🏛️ Minimalist Studio',
    shortLabel: '🏛️ Minimalist',
    desc: 'Clean stone slab · 2000px HD Square',
  },
  {
    id: 'luxury_dark',
    label: '🖤 Luxury Dark Podium',
    shortLabel: '🖤 Dark Podium',
    desc: 'Rim-lit slate stage · 2000px HD Square',
  },
];

export function compressImageToDataUrl(
  file: File,
  maxSide = 1024,
  quality = 0.86
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error('Unsupported image format. Please use JPG, PNG, or WebP.'));
      img.onload = () => {
        let { width, height } = img;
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
          reject(new Error('Browser canvas unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

interface BatchItem {
  id: string;
  sku: string;
  notes: string;
  imageBase64: string | null;
  fileName: string;
  scenePreset: ScenePresetId;
  status: 'idle' | 'queued' | 'running' | 'done' | 'error';
  error?: string;
  historyId?: string | null;
  cloudImageUrl?: string | null;
  r2MainUrl?: string | null;
  r2InfographicUrl?: string | null;
  resultImageUrl?: string | null;
  infographicUrl?: string | null;
  infographicDraft?: InfographicDraft | null;
  compliance?: StudioComplianceReport | null;
  resultMarkdown?: string | null;
  structured?: StructuredListing | null;
  complianceNotes?: string[];
}

interface BatchStudioPanelProps {
  authToken: string | null;
  userEmail: string | null;
  userPlan: string;
  creditsBalance: number;
  onRequireSignIn: () => void;
  onScrollToPricing: () => void;
  onCreditsChange: (newCredits: number) => void;
  onRefreshQuota: () => Promise<void>;
  onBatchCompleted?: () => void;
}

const MAX_BATCH_ITEMS = 10;
const BATCH_CONCURRENCY = 2;

function makeEmptyRow(index: number, scene: ScenePresetId = 'amazon_white'): BatchItem {
  const num = String(index + 1).padStart(3, '0');
  return {
    id: crypto.randomUUID(),
    sku: `SKU-${num}`,
    notes: '',
    imageBase64: null,
    fileName: '',
    scenePreset: scene,
    status: 'idle',
  };
}

function skuFromFileName(name: string, fallbackIndex: number): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (base.length >= 3) {
    return base.slice(0, 24).toUpperCase();
  }
  return `SKU-${String(fallbackIndex + 1).padStart(3, '0')}`;
}

export default function BatchStudioPanel({
  authToken,
  userEmail,
  userPlan,
  creditsBalance,
  onRequireSignIn,
  onScrollToPricing,
  onCreditsChange,
  onRefreshQuota,
  onBatchCompleted,
}: BatchStudioPanelProps) {
  const bulkFileInputRef = useRef<HTMLInputElement | null>(null);
  const [globalScene, setGlobalScene] = useState<ScenePresetId>('amazon_white');
  const [items, setItems] = useState<BatchItem[]>(() => [
    makeEmptyRow(0, 'amazon_white'),
    makeEmptyRow(1, 'amazon_white'),
    makeEmptyRow(2, 'amazon_white'),
  ]);
  const [isDraggingBulk, setIsDraggingBulk] = useState<boolean>(false);
  const [bulkPasteOpen, setBulkPasteOpen] = useState<boolean>(false);
  const [bulkPasteText, setBulkPasteText] = useState<string>('');
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  const normalizedPlan = (userPlan || 'guest').toLowerCase();
  const isProUnlocked = normalizedPlan === 'pro' || normalizedPlan === 'scale';

  const runnableItems = items.filter(
    (it) =>
      (Boolean(it.imageBase64) || it.notes.trim().length > 0) &&
      it.status !== 'done'
  );
  const completedItems = items.filter((it) => it.status === 'done');
  const completedImageItems = completedItems.filter((it) => Boolean(it.resultImageUrl));

  const estimatedCredits = runnableItems.reduce(
    (sum, it) => sum + (it.imageBase64 ? 20 : 10),
    0
  );

  const applyGlobalSceneToAll = (scene: ScenePresetId) => {
    setGlobalScene(scene);
    setItems((prev) =>
      prev.map((row) =>
        row.status === 'done' ? row : { ...row, scenePreset: scene }
      )
    );
  };

  const handleRegenerateRowInfographic = async (
    rowId: string,
    nextLayout?: InfographicLayoutId,
    nextTheme?: InfographicThemeId
  ) => {
    const target = items.find((r) => r.id === rowId);
    if (!target || !target.resultImageUrl || !target.infographicDraft) return;

    const updatedDraft: InfographicDraft = {
      ...target.infographicDraft,
      layout: nextLayout || target.infographicDraft.layout,
      theme: nextTheme || target.infographicDraft.theme,
    };

    try {
      const prepared = await prepareProductCutout(target.resultImageUrl);
      const nextUrl = await renderInfographic2000(prepared, updatedDraft);
      setItems((prev) =>
        prev.map((r) => {
          if (r.id !== rowId) return r;
          if (r.infographicUrl && r.infographicUrl.startsWith('blob:')) {
            URL.revokeObjectURL(r.infographicUrl);
          }
          return {
            ...r,
            infographicDraft: updatedDraft,
            infographicUrl: nextUrl,
          };
        })
      );

      if (authToken && target.historyId) {
        const syncedUrl = await uploadStudioAssetToR2({
          authToken,
          historyId: target.historyId,
          slot: 'infographic',
          source: nextUrl,
          sku: target.sku,
        });
        if (syncedUrl) {
          setItems((prev) =>
            prev.map((r) =>
              r.id === rowId ? { ...r, r2InfographicUrl: syncedUrl } : r
            )
          );
          onBatchCompleted?.();
        }
      }
    } catch {
      // Ignore canvas re-render errors
    }
  };

  const handleBulkFiles = async (fileList: FileList | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setBatchNotice(null);

    const imageFiles = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/')
    );
    if (imageFiles.length === 0) {
      setBatchNotice('Please select JPG, PNG, or WebP image files.');
      return;
    }

    const compressedList: { dataUrl: string; name: string }[] = [];
    for (const file of imageFiles.slice(0, MAX_BATCH_ITEMS)) {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        compressedList.push({ dataUrl, name: file.name });
      } catch {
        // Skip unreadable file
      }
    }

    setItems((prev) => {
      const next = [...prev];
      let fileCursor = 0;

      for (let i = 0; i < next.length && fileCursor < compressedList.length; i++) {
        if (!next[i].imageBase64 && next[i].status !== 'done') {
          const picked = compressedList[fileCursor++];
          const isDefaultSku = /^SKU-\d{3}$/.test(next[i].sku);
          next[i] = {
            ...next[i],
            imageBase64: picked.dataUrl,
            fileName: picked.name,
            sku: isDefaultSku ? skuFromFileName(picked.name, i) : next[i].sku,
            status: 'idle',
            error: undefined,
          };
        }
      }

      while (fileCursor < compressedList.length && next.length < MAX_BATCH_ITEMS) {
        const picked = compressedList[fileCursor++];
        const idx = next.length;
        next.push({
          id: crypto.randomUUID(),
          sku: skuFromFileName(picked.name, idx),
          notes: '',
          imageBase64: picked.dataUrl,
          fileName: picked.name,
          scenePreset: globalScene,
          status: 'idle',
        });
      }

      return next;
    });
  };

  const handleBulkFilesChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleBulkFiles(e.target.files);
    e.target.value = '';
  };

  const handleBulkDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingBulk(false);
    void handleBulkFiles(e.dataTransfer.files);
  };

  const handleRowFileChange = async (
    rowId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setItems((prev) =>
        prev.map((row, idx) =>
          row.id === rowId
            ? {
                ...row,
                imageBase64: dataUrl,
                fileName: file.name,
                sku: /^SKU-\d{3}$/.test(row.sku)
                  ? skuFromFileName(file.name, idx)
                  : row.sku,
                status: 'idle',
                error: undefined,
              }
            : row
        )
      );
    } catch (err) {
      setBatchNotice(
        err instanceof Error ? err.message : 'Failed to compress image.'
      );
    }
  };

  const handleImportLines = () => {
    const lines = bulkPasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, MAX_BATCH_ITEMS);

    if (lines.length === 0) return;

    setItems((prev) => {
      const next = [...prev];
      let cursor = 0;

      for (let i = 0; i < next.length && cursor < lines.length; i++) {
        if (!next[i].notes.trim() && next[i].status !== 'done') {
          const raw = lines[cursor++];
          const parts = raw.includes('|') ? raw.split('|') : null;
          next[i] = {
            ...next[i],
            sku: parts && parts[0].trim() ? parts[0].trim().slice(0, 24) : next[i].sku,
            notes: parts ? parts.slice(1).join('|').trim() : raw,
            status: 'idle',
            error: undefined,
          };
        }
      }

      while (cursor < lines.length && next.length < MAX_BATCH_ITEMS) {
        const raw = lines[cursor++];
        const parts = raw.includes('|') ? raw.split('|') : null;
        const idx = next.length;
        next.push({
          id: crypto.randomUUID(),
          sku:
            parts && parts[0].trim()
              ? parts[0].trim().slice(0, 24)
              : `SKU-${String(idx + 1).padStart(3, '0')}`,
          notes: parts ? parts.slice(1).join('|').trim() : raw,
          imageBase64: null,
          fileName: '',
          scenePreset: globalScene,
          status: 'idle',
        });
      }

      return next;
    });

    setBulkPasteText('');
    setBulkPasteOpen(false);
  };

  const addEmptyRow = () => {
    if (items.length >= MAX_BATCH_ITEMS) return;
    setItems((prev) => [...prev, makeEmptyRow(prev.length, globalScene)]);
  };

  const removeRow = (rowId: string) => {
    setItems((prev) => {
      const filtered = prev.filter((r) => r.id !== rowId);
      return filtered.length > 0 ? filtered : [makeEmptyRow(0, globalScene)];
    });
    if (expandedRowId === rowId) {
      setExpandedRowId(null);
    }
  };

  const resetAllRows = () => {
    setItems([
      makeEmptyRow(0, globalScene),
      makeEmptyRow(1, globalScene),
      makeEmptyRow(2, globalScene),
    ]);
    setExpandedRowId(null);
    setBatchNotice(null);
  };

  const handleRunBatch = async () => {
    setBatchNotice(null);

    if (!authToken || !userEmail) {
      onRequireSignIn();
      return;
    }

    if (!isProUnlocked) {
      setBatchNotice(
        '10× Batch Studio Mode & Marketplace CSV Export are exclusive to Pro Studio ($32/mo) and Scale plans.'
      );
      onScrollToPricing();
      return;
    }

    if (runnableItems.length === 0) {
      setBatchNotice(
        'Add at least one product photo or product spec row before starting the batch.'
      );
      return;
    }

    if (creditsBalance < estimatedCredits) {
      setBatchNotice(
        `This batch requires ${estimatedCredits} Credits, but your account has ${creditsBalance} Credits remaining.`
      );
      onScrollToPricing();
      return;
    }

    const queueSnapshot = runnableItems.map((it) => ({
      id: it.id,
      sku: it.sku,
      notes: it.notes,
      imageBase64: it.imageBase64,
      scenePreset: it.scenePreset,
    }));
    const queuedIds = new Set(queueSnapshot.map((q) => q.id));

    setIsBatchRunning(true);
    setItems((prev) =>
      prev.map((row) =>
        queuedIds.has(row.id)
          ? { ...row, status: 'queued', error: undefined }
          : row
      )
    );

    let cursor = 0;
    let proBlocked = false;

    const runWorker = async (workerIdx: number) => {
      if (workerIdx > 0) {
        await new Promise((r) => window.setTimeout(r, workerIdx * 1600));
      }

      while (cursor < queueSnapshot.length && !proBlocked) {
        const task = queueSnapshot[cursor++];
        setItems((prev) =>
          prev.map((r) =>
            r.id === task.id ? { ...r, status: 'running', error: undefined } : r
          )
        );

        try {
          const res = await fetch('/api/generate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              sku: task.sku,
              input: task.notes,
              imageBase64: task.imageBase64 || undefined,
              scenePreset: task.scenePreset,
              isBatch: true,
            }),
          });

          const data = await res.json();

          if (res.status === 403 && data.code === 'PRO_REQUIRED') {
            proBlocked = true;
            setBatchNotice(data.error || 'Pro Studio plan required.');
            setItems((prev) =>
              prev.map((r) =>
                r.status === 'queued' || r.id === task.id
                  ? { ...r, status: 'idle', error: 'Pro Plan Required' }
                  : r
              )
            );
            return;
          }

          if (!res.ok || !data.ok) {
            if (typeof data.totalCredits === 'number') {
              onCreditsChange(data.totalCredits);
            }
            setItems((prev) =>
              prev.map((r) =>
                r.id === task.id
                  ? {
                      ...r,
                      status: 'error',
                      error: data.error || 'Studio busy (Credits refunded)',
                    }
                  : r
              )
            );
          } else {
            if (typeof data.totalCredits === 'number') {
              onCreditsChange(data.totalCredits);
            }

            let finalDisplayUrl: string | null = data.imageUrl || null;
            let complianceReport: StudioComplianceReport | null = null;
            let shot2Url: string | null = null;
            let shot2Draft: InfographicDraft | null = null;
            let r2MainUrl: string | null =
              data.imageUrl && data.imageUrl.startsWith('http')
                ? data.imageUrl
                : null;
            let r2InfographicUrl: string | null = null;

            if (data.imageUrl) {
              try {
                complianceReport = await processStudioCompliance(
                  data.imageUrl,
                  task.scenePreset
                );
                finalDisplayUrl = complianceReport.objectUrl;
              } catch {
                complianceReport = null;
              }

              // P1: Zero-API-Cost synthesis of Shot #2 Feature Callout Infographic
              if (finalDisplayUrl) {
                try {
                  shot2Draft = buildInfographicDraft(
                    data.structured,
                    data.output,
                    task.notes
                  );
                  const prepared = await prepareProductCutout(finalDisplayUrl);
                  shot2Url = await renderInfographic2000(prepared, shot2Draft);
                } catch {
                  shot2Url = null;
                }
              }

              // P2: Upload calibrated 2000x2000px #1 Main & #2 Infographic to R2 permanent CDN
              if (data.historyId && authToken) {
                const [uploadedMain, uploadedInfo] = await Promise.all([
                  complianceReport
                    ? uploadStudioAssetToR2({
                        authToken,
                        historyId: data.historyId,
                        slot: 'main',
                        source: complianceReport.blob,
                        sku: task.sku,
                        spec: complianceReport.specLabel,
                      })
                    : finalDisplayUrl
                    ? uploadStudioAssetToR2({
                        authToken,
                        historyId: data.historyId,
                        slot: 'main',
                        source: finalDisplayUrl,
                        sku: task.sku,
                      })
                    : Promise.resolve(null),
                  shot2Url
                    ? uploadStudioAssetToR2({
                        authToken,
                        historyId: data.historyId,
                        slot: 'infographic',
                        source: shot2Url,
                        sku: task.sku,
                      })
                    : Promise.resolve(null),
                ]);
                if (uploadedMain) r2MainUrl = uploadedMain;
                if (uploadedInfo) r2InfographicUrl = uploadedInfo;
              }
            }

            setItems((prev) =>
              prev.map((r) =>
                r.id === task.id
                  ? {
                      ...r,
                      status: 'done',
                      error: undefined,
                      historyId: data.historyId || null,
                      cloudImageUrl: data.imageUrl || null,
                      r2MainUrl,
                      r2InfographicUrl,
                      resultImageUrl: finalDisplayUrl,
                      infographicUrl: shot2Url,
                      infographicDraft: shot2Draft,
                      compliance: complianceReport,
                      resultMarkdown: data.output || '',
                      structured: data.structured || null,
                      complianceNotes: Array.isArray(data.complianceNotes)
                        ? data.complianceNotes
                        : [],
                    }
                  : r
              )
            );
          }
        } catch {
          setItems((prev) =>
            prev.map((r) =>
              r.id === task.id
                ? { ...r, status: 'error', error: 'Network connection interrupted' }
                : r
            )
          );
        }

        if (cursor < queueSnapshot.length && !proBlocked) {
          await new Promise((r) => window.setTimeout(r, 800));
        }
      }
    };

    const workerCount = Math.min(BATCH_CONCURRENCY, queueSnapshot.length);
    await Promise.all(
      Array.from({ length: workerCount }, (_, idx) => runWorker(idx))
    );
    await onRefreshQuota();
    onBatchCompleted?.();
    setIsBatchRunning(false);
  };

  const buildCompletedCsvRows = (): MarketplaceCsvRowInput[] =>
    completedItems.map((item) => ({
      sku: item.sku,
      notes: item.notes,
      structured: item.structured,
      mainImageUrl: item.r2MainUrl || item.cloudImageUrl || null,
      otherImageUrl1: item.r2InfographicUrl || null,
      complianceSpec: item.compliance
        ? item.compliance.specLabel
        : item.resultImageUrl
        ? '2000x2000px Studio Render'
        : 'Copy-Only',
      scenePreset: item.scenePreset,
      policyStatus:
        item.complianceNotes && item.complianceNotes.length > 0
          ? `Auto-Sanitized (${item.complianceNotes.join('; ')})`
          : 'Compliant (Checked)',
    }));

  const handleDownloadAllPacks = async (includeInfographic: boolean) => {
    for (const item of completedImageItems) {
      if (item.resultImageUrl) {
        const mainBase = `${item.sku}-01-main-${item.scenePreset}-2000x2000`;
        triggerStudioDownload(item.resultImageUrl, mainBase);
        await new Promise((resolve) => window.setTimeout(resolve, 360));
      }
      if (includeInfographic && item.infographicUrl) {
        const infoBase = `${item.sku}-02-infographic-2000x2000`;
        triggerStudioDownload(item.infographicUrl, infoBase);
        await new Promise((resolve) => window.setTimeout(resolve, 360));
      }
    }
  };

  return (
    <div className="space-y-5">
      {!isProUnlocked ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-amber-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                Pro Studio Preview
              </span>
              <p className="text-xs font-bold text-amber-950">
                Configure up to 10 SKUs — auto-builds #1 Pure White + #2 Feature Infographic per SKU
              </p>
            </div>
            <p className="mt-1 text-xs text-amber-900">
              Parallel 2-shot 2000px gallery packs, RGB(255,255,255) lock &amp; Seller Central CSV export unlock on <strong>Pro Studio ($32/mo)</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onScrollToPricing}
            className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
          >
            Unlock Pro Batch →
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs">
          <span className="font-semibold text-indigo-950">
            ⚡ <strong>Pro 10× Dual-Shot Batch Active</strong> — Every photo SKU outputs Shot #1 Main + Shot #2 Feature Infographic (2000×2000px).
          </span>
          <span className="font-mono font-semibold text-indigo-700">
            {items.length} / {MAX_BATCH_ITEMS} SKU Slots
          </span>
        </div>
      )}

      <input
        ref={bulkFileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        onChange={handleBulkFilesChange}
        className="hidden"
      />

      <div
        onClick={() => bulkFileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingBulk(true);
        }}
        onDragLeave={() => setIsDraggingBulk(false)}
        onDrop={handleBulkDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-6 text-center transition ${
          isDraggingBulk
            ? 'border-indigo-600 bg-indigo-50/70'
            : 'border-slate-300 bg-white hover:border-indigo-400'
        }`}
      >
        <p className="text-sm font-bold text-slate-800">
          📸 Drop up to 10 Raw Product Photos at once (or click to multi-select)
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Auto-synthesizes Shot #1 Main + Shot #2 Infographic (0 extra credits) + 5-bullet CSV row per SKU
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-600">
            Apply Scene to All:
          </span>
          {SCENE_OPTIONS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => applyGlobalSceneToAll(sc.id)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                globalScene === sc.id
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {sc.shortLabel}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkPasteOpen((v) => !v)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            📋 Bulk Paste SKU Notes
          </button>
          <button
            type="button"
            disabled={items.length >= MAX_BATCH_ITEMS || isBatchRunning}
            onClick={addEmptyRow}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            + Add SKU Row ({items.length}/{MAX_BATCH_ITEMS})
          </button>
          <button
            type="button"
            disabled={isBatchRunning}
            onClick={resetAllRows}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            Clear All
          </button>
        </div>
      </div>

      {bulkPasteOpen && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-800">
            Paste 1–10 product lines (one product per line, optional{' '}
            <code className="rounded bg-slate-100 px-1">SKU-101 | Product Name &amp; Specs</code>{' '}
            format):
          </p>
          <textarea
            rows={4}
            value={bulkPasteText}
            onChange={(e) => setBulkPasteText(e.target.value)}
            placeholder={`SKU-101 | 500ml Insulated Stainless Travel Mug with Leakproof Flip Lid\nSKU-102 | Foldable Silicone Pour-Over Coffee Dripper for Camping`}
            className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkPasteOpen(false)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportLines}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Import to Batch Table →
            </button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2.5">SKU</th>
                <th className="px-3 py-2.5">Raw Photo</th>
                <th className="px-3 py-2.5">Product Name / Key Specs</th>
                <th className="px-3 py-2.5">Studio Scene</th>
                <th className="px-3 py-2.5">Cost</th>
                <th className="px-3 py-2.5">Status / 2-Shot Pack</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((row) => {
                const isExpanded = expandedRowId === row.id;
                const rowCost = row.imageBase64 ? 20 : row.notes.trim() ? 10 : 0;

                return (
                  <tr key={row.id} className="align-middle hover:bg-slate-50/60">
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={row.sku}
                        disabled={isBatchRunning}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, sku: e.target.value } : r
                            )
                          )
                        }
                        className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-xs font-semibold text-slate-800 focus:border-indigo-600 focus:outline-none"
                      />
                    </td>

                    <td className="px-3 py-2.5">
                      {row.imageBase64 ? (
                        <div className="flex items-center gap-2">
                          <img
                            src={row.imageBase64}
                            alt={row.sku}
                            className="h-11 w-11 rounded-lg border border-slate-200 object-cover"
                          />
                          {!isBatchRunning && (
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? {
                                          ...r,
                                          imageBase64: null,
                                          fileName: '',
                                          status: r.status === 'done' ? 'done' : 'idle',
                                        }
                                      : r
                                  )
                                )
                              }
                              className="text-[11px] font-medium text-rose-600 hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      ) : (
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-indigo-500 hover:text-indigo-600">
                          + Photo
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={isBatchRunning}
                            onChange={(e) => void handleRowFileChange(row.id, e)}
                            className="hidden"
                          />
                        </label>
                      )}
                    </td>

                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={row.notes}
                        disabled={isBatchRunning}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? {
                                    ...r,
                                    notes: e.target.value,
                                    status: r.status === 'error' ? 'idle' : r.status,
                                  }
                                : r
                            )
                          )
                        }
                        placeholder={
                          row.imageBase64
                            ? 'Optional specs (auto-inspected from photo)...'
                            : 'Enter product title or raw specs...'
                        }
                        className="w-full min-w-[190px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                    </td>

                    <td className="px-3 py-2.5">
                      <select
                        value={row.scenePreset}
                        disabled={!row.imageBase64 || isBatchRunning}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? { ...r, scenePreset: e.target.value as ScenePresetId }
                                : r
                            )
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 disabled:opacity-40"
                      >
                        {SCENE_OPTIONS.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.shortLabel}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-600">
                      {rowCost > 0 ? `${rowCost} Cr` : '—'}
                    </td>

                    <td className="px-3 py-2.5">
                      {row.status === 'idle' && (
                        <span className="text-slate-400">
                          {rowCost > 0 ? 'Ready' : 'Empty'}
                        </span>
                      )}
                      {row.status === 'queued' && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                          Queued...
                        </span>
                      )}
                      {row.status === 'running' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                          ⏳ Building 2-Shot...
                        </span>
                      )}
                      {row.status === 'done' && (
                        <div className="flex items-center gap-2">
                          {row.resultImageUrl && (
                            <img
                              src={row.resultImageUrl}
                              alt={`${row.sku} #1 main`}
                              className="h-10 w-10 rounded-lg border border-emerald-300 bg-white object-contain"
                            />
                          )}
                          {row.infographicUrl && (
                            <img
                              src={row.infographicUrl}
                              alt={`${row.sku} #2 infographic`}
                              className="h-10 w-10 rounded-lg border border-indigo-300 bg-white object-contain"
                            />
                          )}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                ✓ {row.infographicUrl ? '2× 2000px' : 'Copy Done'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRowId(isExpanded ? null : row.id)
                                }
                                className="text-[11px] font-semibold text-indigo-600 hover:underline"
                              >
                                {isExpanded ? 'Hide' : 'Preview'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                      {row.status === 'error' && (
                        <span
                          title={row.error}
                          className="inline-block max-w-[175px] truncate rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                        >
                          ✕ {row.error || 'Queue Busy (Refunded)'}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={isBatchRunning}
                        onClick={() => removeRow(row.id)}
                        className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-30"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {expandedRowId &&
        (() => {
          const previewItem = items.find((r) => r.id === expandedRowId);
          if (!previewItem || previewItem.status !== 'done') return null;
          return (
            <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-600 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {previewItem.sku}
                  </span>
                  {previewItem.compliance && (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      ✓ {previewItem.compliance.specLabel}
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    ✓ Shot #2 Infographic Included
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedRowId(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Close Preview ✕
                </button>
              </div>

              {previewItem.resultImageUrl && (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-600">
                      Shot #1: 2000×2000px Main Image
                    </span>
                    <img
                      src={previewItem.resultImageUrl}
                      alt={`${previewItem.sku} main`}
                      className="aspect-square w-full rounded-xl border border-slate-200 bg-white object-contain"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        previewItem.resultImageUrl &&
                        triggerStudioDownload(
                          previewItem.resultImageUrl,
                          `${previewItem.sku}-01-main-2000x2000`
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      ⬇ Save #1 Main JPG
                    </button>
                  </div>

                  {previewItem.infographicUrl && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-bold text-indigo-700">
                          Shot #2: 2000×2000px Feature Infographic
                        </span>
                        <div className="flex items-center gap-1">
                          {INFOGRAPHIC_LAYOUTS.map((ly) => (
                            <button
                              key={ly.id}
                              type="button"
                              onClick={() =>
                                void handleRegenerateRowInfographic(
                                  previewItem.id,
                                  ly.id,
                                  undefined
                                )
                              }
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                previewItem.infographicDraft?.layout === ly.id
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {ly.id === 'split_cards'
                                ? 'Split'
                                : ly.id === 'bento_pointers'
                                ? 'Bento'
                                : 'Loupe'}
                            </button>
                          ))}
                          {INFOGRAPHIC_THEMES.slice(0, 4).map((th) => (
                            <button
                              key={th.id}
                              type="button"
                              title={th.label}
                              onClick={() =>
                                void handleRegenerateRowInfographic(
                                  previewItem.id,
                                  undefined,
                                  th.id
                                )
                              }
                              style={{ backgroundColor: th.swatch }}
                              className="h-4 w-4 rounded-full border border-white shadow-2xs"
                            />
                          ))}
                        </div>
                      </div>
                      <img
                        src={previewItem.infographicUrl}
                        alt={`${previewItem.sku} infographic`}
                        className="aspect-square w-full rounded-xl border border-indigo-200 bg-slate-50 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          previewItem.infographicUrl &&
                          triggerStudioDownload(
                            previewItem.infographicUrl,
                            `${previewItem.sku}-02-infographic-2000x2000`
                          )
                        }
                        className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        ⬇ Save #2 Infographic JPG
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                <p className="font-semibold text-slate-900">
                  {previewItem.structured?.title || '—'}
                </p>
                <ul className="list-disc space-y-1 pl-4 text-slate-700">
                  {(previewItem.structured?.bullets || []).map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })()}

      {batchNotice && (
        <p className="text-xs font-semibold text-rose-600">{batchNotice}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <div className="flex flex-wrap items-center gap-2.5">
          {completedItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => exportAmazonSellerCsv(buildCompletedCsvRows())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-500"
              >
                📊 Export Amazon CSV ({completedItems.length} SKUs)
              </button>
              <button
                type="button"
                onClick={() => exportShopifyProductCsv(buildCompletedCsvRows())}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                🛍 Export Shopify CSV
              </button>
            </>
          )}
          {completedImageItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadAllPacks(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
              >
                📦 Download All #1 + #2 Packs ({completedImageItems.length * 2} JPGs)
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadAllPacks(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ⬇ #1 Main Only
              </button>
            </>
          )}
          <span className="text-xs text-slate-500">
            {runnableItems.length > 0
              ? `Pending: ${runnableItems.length} SKUs · Est. ${estimatedCredits} Credits`
              : completedItems.length > 0
              ? `All ${completedItems.length} SKUs ready (#1 Main + #2 Infographic)`
              : 'Add photos or SKU specs above'}
          </span>
        </div>

        <button
          type="button"
          disabled={isBatchRunning}
          onClick={() => void handleRunBatch()}
          className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
        >
          {isBatchRunning
            ? 'Building 2-Shot Studio Batch...'
            : !userEmail
            ? 'Sign In to Run Batch →'
            : !isProUnlocked
            ? 'Unlock 10× Batch w/ Pro ($32/mo) →'
            : runnableItems.length > 0
            ? `⚡ Run Batch (${runnableItems.length} SKUs · ${estimatedCredits} Credits) →`
            : 'All Queued SKUs Completed ✓'}
        </button>
      </div>
    </div>
  );
}
// === END OF BatchStudioPanel.tsx ===