import { useCallback, useEffect, useState } from 'react';
import {
  deleteCloudHistoryItem,
  exportAmazonSellerCsv,
  exportShopifyProductCsv,
  fetchCloudHistory,
  uploadStudioAssetToR2,
  type MarketplaceCsvRowInput,
  type StudioHistoryItem,
} from './cloudAssets';
import { triggerStudioDownload } from './studioCompliance';
import {
  buildInfographicDraft,
  prepareProductCutout,
  renderInfographic2000,
} from './InfographicStudio';
import { stripMarkdown } from './ContentWidgets';

interface HistoryDrawerProps {
  open: boolean;
  authToken: string | null;
  userEmail: string | null;
  onClose: () => void;
  onRequireSignIn: () => void;
  onAuthExpired: () => void;
  onReopenInStudio?: (item: StudioHistoryItem) => void;
  onHistoryCountChange?: (count: number) => void;
  refreshSignal?: number;
}

type HistoryFilter = 'all' | 'packs' | 'copy';

const SCENE_BADGE_MAP: Record<string, string> = {
  amazon_white: '⬜ Pure White',
  lifestyle_warm: '🌅 Lifestyle',
  studio_minimal: '🏛️ Minimalist',
  luxury_dark: '🖤 Dark Podium',
};

function formatTimeAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function toCsvRow(item: StudioHistoryItem, index: number): MarketplaceCsvRowInput {
  return {
    sku: item.sku || `HIST-${String(index + 1).padStart(3, '0')}`,
    notes: item.taskInput,
    structured: item.structured,
    mainImageUrl: item.mainImageUrl,
    otherImageUrl1: item.infographicImageUrl,
    complianceSpec: item.complianceSpec,
    scenePreset: item.scenePreset,
    policyStatus: 'Compliant (Archived)',
  };
}

export default function HistoryDrawer({
  open,
  authToken,
  userEmail,
  onClose,
  onRequireSignIn,
  onAuthExpired,
  onReopenInStudio,
  onHistoryCountChange,
  refreshSignal = 0,
}: HistoryDrawerProps) {
  const [items, setItems] = useState<StudioHistoryItem[]>([]);
  const [r2Ready, setR2Ready] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [synthesizingId, setSynthesizingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!authToken) {
      setItems([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchCloudHistory(authToken);
    setLoading(false);

    if (res.authExpired) {
      onAuthExpired();
      return;
    }
    if (!res.ok) {
      setErrorMsg(res.error || 'Failed to sync cloud history.');
      return;
    }
    setR2Ready(res.r2Ready);
    setItems(res.items);
    onHistoryCountChange?.(res.items.length);
  }, [authToken, onAuthExpired, onHistoryCountChange]);

  useEffect(() => {
    if (open && authToken) {
      void loadHistory();
    }
  }, [open, authToken, refreshSignal, loadHistory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const copyTextWithFeedback = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSynthesizeMissingShot2 = async (item: StudioHistoryItem) => {
    if (!authToken || !item.mainImageUrl || synthesizingId) return;
    setSynthesizingId(item.id);
    try {
      const draft = buildInfographicDraft(
        item.structured,
        item.output,
        item.taskInput
      );
      const prepared = await prepareProductCutout(item.mainImageUrl);
      const localBlobUrl = await renderInfographic2000(prepared, draft);
      const uploadedUrl = await uploadStudioAssetToR2({
        authToken,
        historyId: item.id,
        slot: 'infographic',
        source: localBlobUrl,
        sku: item.sku,
      });
      const nextUrl = uploadedUrl || localBlobUrl;
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                infographicImageUrl: nextUrl,
                isPermanentInfographic: Boolean(uploadedUrl),
              }
            : row
        )
      );
    } catch {
      setErrorMsg('Could not synthesize #2 Infographic from archived main shot.');
    } finally {
      setSynthesizingId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!authToken || deletingId) return;
    setDeletingId(id);
    const ok = await deleteCloudHistoryItem(authToken, id);
    setDeletingId(null);
    if (ok) {
      setItems((prev) => {
        const next = prev.filter((it) => it.id !== id);
        onHistoryCountChange?.(next.length);
        return next;
      });
    }
  };
  if (!open) return null;

  const packCount = items.filter((it) => Boolean(it.mainImageUrl)).length;
  const copyOnlyCount = items.length - packCount;

  const q = searchQuery.trim().toLowerCase();
  const visibleItems = items.filter((it) => {
    if (filter === 'packs' && !it.mainImageUrl) return false;
    if (filter === 'copy' && it.mainImageUrl) return false;
    if (!q) return true;
    const hay = [
      it.sku,
      it.structured?.title || '',
      it.structured?.searchKeywords || '',
      it.taskInput,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="30-Day Cloud Asset History"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-slate-50 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                ☁ 30-Day Cloud Archive
              </span>
              {userEmail && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    r2Ready
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {r2Ready ? '✓ R2 Permanent CDN' : 'D1 Copy Archive'}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold text-slate-900">
              Studio Asset History
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Every 20-credit pack &amp; listing copy stays synced across browsers and devices for 30 days.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {userEmail && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadHistory()}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {loading ? 'Syncing...' : '↻ Sync'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close history drawer"
            >
              ✕
            </button>
          </div>
        </div>

        {!userEmail || !authToken ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl">
              ☁️
            </div>
            <h3 className="mt-4 text-base font-extrabold text-slate-900">
              Sign in to sync your 30-day Studio History
            </h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
              Access all your generated 2000×2000px #1 Main shots, #2 Infographics, permanent R2 image URLs, and 5-bullet listings from any computer.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireSignIn();
              }}
              className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
            >
              Sign In with Email (40 Free Credits) →
            </button>
          </div>
        ) : (
          <>
            {items.length > 0 && (
              <div className="space-y-2.5 border-b border-slate-200 bg-white px-5 py-3 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setFilter('all')}
                      className={`rounded-md px-2.5 py-1 ${
                        filter === 'all'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      All ({items.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilter('packs')}
                      className={`rounded-md px-2.5 py-1 ${
                        filter === 'packs'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      2-Shot Packs ({packCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilter('copy')}
                      className={`rounded-md px-2.5 py-1 ${
                        filter === 'copy'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Copy Only ({copyOnlyCount})
                    </button>
                  </div>

                  {visibleItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          exportAmazonSellerCsv(
                            visibleItems.map(toCsvRow),
                            'workflowai-history-amazon'
                          )
                        }
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                      >
                        📊 Amazon CSV ({visibleItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportShopifyProductCsv(
                            visibleItems.map(toCsvRow),
                            'workflowai-history-shopify'
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        🛍 Shopify CSV
                      </button>
                    </div>
                  )}
                </div>

                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search archived SKU, title, or keywords..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {errorMsg && (
              <div className="mx-5 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 sm:mx-6">
                {errorMsg}
              </div>
            )}

            <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              {loading && items.length === 0 ? (
                <div className="py-16 text-center text-xs font-semibold text-slate-400">
                  Loading your 30-day cloud archive...
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                  <p className="text-sm font-bold text-slate-800">
                    {items.length === 0
                      ? 'No archived studio packs yet'
                      : 'No history items match your filter'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {items.length === 0
                      ? 'Generate a 20-credit 2-Shot Pack or 10-credit Listing Copy — it will automatically save here for 30 days.'
                      : 'Try clearing the search box or switching filter tabs above.'}
                  </p>
                </div>
              ) : (
                visibleItems.map((item, idx) => {
                  const isExpanded = expandedId === item.id;
                  const titleText =
                    item.structured?.title ||
                    item.taskInput ||
                    stripMarkdown(item.output).split('\n')[0] ||
                    'Untitled Product Listing';
                  const bullets = item.structured?.bullets || [];
                  const baseDlPrefix =
                    item.sku || `workflowai-${String(idx + 1).padStart(2, '0')}`;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.sku && (
                            <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono font-bold text-white">
                              {item.sku}
                            </span>
                          )}
                          {item.mainImageUrl ? (
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                              {SCENE_BADGE_MAP[item.scenePreset] || 'Studio Shot'}
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                              ✍️ Copy Only
                            </span>
                          )}
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">
                            {item.creditsCost} Cr
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-slate-400">
                          <span>{formatTimeAgo(item.createdAt)}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            ⏳ {item.daysLeft}d left
                          </span>
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteItem(item.id)}
                            title="Delete archived asset"
                            className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                          >
                            🗑
                          </button>
                        </div>
                      </div>

                      {item.mainImageUrl && (
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2">
                            <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-slate-600">
                              <span>#1 Main (2000px)</span>
                              {item.isPermanentMain && (
                                <span className="text-emerald-700">☁ R2</span>
                              )}
                            </div>
                            <img
                              src={item.mainImageUrl}
                              alt="Archived Shot #1"
                              className="aspect-square w-full rounded-lg border border-slate-200 bg-white object-contain"
                            />
                            <div className="mt-2 flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  item.mainImageUrl &&
                                  triggerStudioDownload(
                                    item.mainImageUrl,
                                    `${baseDlPrefix}-01-main-2000x2000`
                                  )
                                }
                                className="flex-1 rounded-lg bg-slate-900 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                ⬇ #1 JPG
                              </button>
                              {item.mainImageUrl.startsWith('http') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyTextWithFeedback(
                                      `m-${item.id}`,
                                      item.mainImageUrl || ''
                                    )
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  {copiedKey === `m-${item.id}` ? '✓ URL' : '🔗 URL'}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-2">
                            <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-indigo-800">
                              <span>#2 Infographic</span>
                              {item.isPermanentInfographic && (
                                <span className="text-emerald-700">☁ R2</span>
                              )}
                            </div>
                            {item.infographicImageUrl ? (
                              <>
                                <img
                                  src={item.infographicImageUrl}
                                  alt="Archived Shot #2"
                                  className="aspect-square w-full rounded-lg border border-indigo-200 bg-white object-contain"
                                />
                                <div className="mt-2 flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      item.infographicImageUrl &&
                                      triggerStudioDownload(
                                        item.infographicImageUrl,
                                        `${baseDlPrefix}-02-infographic-2000x2000`
                                      )
                                    }
                                    className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                                  >
                                    ⬇ #2 JPG
                                  </button>
                                  {item.infographicImageUrl.startsWith('http') && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyTextWithFeedback(
                                          `i-${item.id}`,
                                          item.infographicImageUrl || ''
                                        )
                                      }
                                      className="rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                                    >
                                      {copiedKey === `i-${item.id}` ? '✓ URL' : '🔗 URL'}
                                    </button>
                                  )}
                                </div>
                              </>
                            ) : (
                              <div className="flex aspect-square flex-col items-center justify-center rounded-lg border border-dashed border-indigo-200 bg-white p-3 text-center">
                                <p className="text-[11px] font-semibold text-slate-600">
                                  Shot #2 not cached yet
                                </p>
                                <button
                                  type="button"
                                  disabled={synthesizingId === item.id}
                                  onClick={() => void handleSynthesizeMissingShot2(item)}
                                  className="mt-2 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                                >
                                  {synthesizingId === item.id
                                    ? 'Rendering...'
                                    : '✨ Build #2 (0 Cr)'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="mt-3">
                        <p className="line-clamp-2 text-xs font-bold leading-relaxed text-slate-900">
                          {titleText}
                        </p>

                        {isExpanded && (
                          <div className="mt-2.5 space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                            {bullets.length > 0 ? (
                              <ul className="list-disc space-y-1 pl-4">
                                {bullets.map((b, bi) => (
                                  <li key={bi}>{b}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="whitespace-pre-wrap text-xs">
                                {stripMarkdown(item.output)}
                              </p>
                            )}
                            {item.structured?.searchKeywords && (
                              <p className="border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-500">
                                Keywords: {item.structured.searchKeywords}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          className="font-semibold text-slate-600 hover:text-slate-900"
                        >
                          {isExpanded ? '▲ Hide Copy' : '▼ View 5 Bullets & Keywords'}
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void copyTextWithFeedback(
                                `c-${item.id}`,
                                stripMarkdown(item.output)
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {copiedKey === `c-${item.id}` ? '✓ Copied Copy' : '📋 Copy Text'}
                          </button>
                          {item.mainImageUrl && onReopenInStudio && (
                            <button
                              type="button"
                              onClick={() => onReopenInStudio(item)}
                              className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 hover:bg-indigo-100"
                            >
                              🎨 Edit in Studio
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
