import type { ScenePresetId } from './studioCompliance';

export interface StructuredListingData {
  title?: string;
  mobileTitle?: string;
  bullets?: string[];
  searchKeywords?: string;
  secondaryShot?: string;
}

export interface StudioHistoryItem {
  id: string;
  sku: string;
  scenePreset: ScenePresetId;
  taskInput: string;
  output: string;
  structured: StructuredListingData | null;
  complianceSpec: string;
  mainImageUrl: string | null;
  infographicImageUrl: string | null;
  isPermanentMain: boolean;
  isPermanentInfographic: boolean;
  creditsCost: number;
  createdAt: number;
  expiresAt: number;
  daysLeft: number;
}

export interface MarketplaceCsvRowInput {
  sku: string;
  notes?: string;
  structured?: StructuredListingData | null;
  mainImageUrl?: string | null;
  otherImageUrl1?: string | null;
  complianceSpec?: string;
  scenePreset?: string;
  policyStatus?: string;
}

async function resolveToBlob(source: Blob | string): Promise<Blob> {
  if (source instanceof Blob) {
    return source;
  }
  const res = await fetch(source);
  if (!res.ok) {
    throw new Error('Failed to read local studio image buffer.');
  }
  return res.blob();
}

export async function uploadStudioAssetToR2(params: {
  authToken: string;
  historyId: string;
  slot: 'main' | 'infographic';
  source: Blob | string;
  sku?: string;
  spec?: string;
}): Promise<string | null> {
  const { authToken, historyId, slot, source, sku = '', spec = '' } = params;
  if (!authToken || !historyId) return null;

  let blob: Blob;
  try {
    blob = await resolveToBlob(source);
  } catch {
    return null;
  }

  const qs = new URLSearchParams({
    historyId,
    slot,
  });
  if (sku) qs.set('sku', sku.slice(0, 40));
  if (spec) qs.set('spec', spec.slice(0, 96));

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => window.setTimeout(r, 900));
    }
    try {
      const res = await fetch(`/api/assets/upload?${qs.toString()}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': blob.type || 'image/jpeg',
        },
        body: blob,
      });

      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; imageUrl?: string };
        if (data.ok && data.imageUrl) {
          return data.imageUrl;
        }
      }

      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 503) {
        return null;
      }
    } catch {
      // Retry once on transient network hiccup
    }
  }

  return null;
}

export async function fetchCloudHistory(authToken: string): Promise<{
  ok: boolean;
  r2Ready: boolean;
  items: StudioHistoryItem[];
  authExpired?: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/history', {
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });
    const data = await res.json();
    if (res.status === 401 || data.code === 'AUTH_REQUIRED') {
      return { ok: false, r2Ready: false, items: [], authExpired: true };
    }
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        r2Ready: false,
        items: [],
        error: data.error || 'Failed to load cloud history.',
      };
    }
    return {
      ok: true,
      r2Ready: Boolean(data.r2Ready),
      items: Array.isArray(data.items) ? (data.items as StudioHistoryItem[]) : [],
    };
  } catch {
    return {
      ok: false,
      r2Ready: false,
      items: [],
      error: 'Network error while syncing cloud history.',
    };
  }
}

export async function deleteCloudHistoryItem(
  authToken: string,
  id: string
): Promise<boolean> {
  try {
    const res = await fetch(`/api/history?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });
    const data = await res.json();
    return Boolean(res.ok && data.ok);
  } catch {
    return false;
  }
}

function escapeCsvCell(val: string | undefined | null): string {
  const cleaned = (val ?? '').replace(/\r?\n/g, ' ').trim();
  if (/[",\n;]/.test(cleaned)) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toPublicHttpUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('https://') || url.startsWith('http://')) {
    return url;
  }
  if (url.startsWith('/cdn/')) {
    return `${window.location.origin}${url}`;
  }
  return '';
}

function downloadUtf8Csv(csvContent: string, filenameBase: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.href = blobUrl;
  link.download = `${filenameBase}-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(blobUrl);
}

export function exportAmazonSellerCsv(
  rows: MarketplaceCsvRowInput[],
  filenamePrefix = 'workflowai-amazon-listings'
): void {
  if (rows.length === 0) return;

  const headers = [
    'item_sku',
    'item_name',
    'mobile_ad_headline',
    'bullet_point1',
    'bullet_point2',
    'bullet_point3',
    'bullet_point4',
    'bullet_point5',
    'generic_keywords',
    'main_image_url',
    'other_image_url1',
    'image_compliance_spec',
    'studio_scene',
    'amazon_policy_status',
  ];

  const lines = rows.map((item, idx) => {
    const s = item.structured;
    const bullets = s?.bullets || [];
    const sku = item.sku || `SKU-${String(idx + 1).padStart(3, '0')}`;
    const mainUrl = toPublicHttpUrl(item.mainImageUrl);
    const shot2Url = toPublicHttpUrl(item.otherImageUrl1);

    return [
      escapeCsvCell(sku),
      escapeCsvCell(s?.title || item.notes || sku),
      escapeCsvCell(s?.mobileTitle || ''),
      escapeCsvCell(bullets[0] || ''),
      escapeCsvCell(bullets[1] || ''),
      escapeCsvCell(bullets[2] || ''),
      escapeCsvCell(bullets[3] || ''),
      escapeCsvCell(bullets[4] || ''),
      escapeCsvCell(s?.searchKeywords || ''),
      escapeCsvCell(mainUrl),
      escapeCsvCell(shot2Url),
      escapeCsvCell(item.complianceSpec || (mainUrl ? '2000x2000px Studio Render' : 'Copy-Only')),
      escapeCsvCell(item.scenePreset || 'amazon_white'),
      escapeCsvCell(item.policyStatus || 'Compliant (Checked)'),
    ].join(',');
  });

  downloadUtf8Csv([headers.join(','), ...lines].join('\r\n'), filenamePrefix);
}

export function exportShopifyProductCsv(
  rows: MarketplaceCsvRowInput[],
  filenamePrefix = 'workflowai-shopify-products'
): void {
  if (rows.length === 0) return;

  const headers = [
    'Handle',
    'Title',
    'Body (HTML)',
    'Vendor',
    'Type',
    'Tags',
    'Published',
    'Variant SKU',
    'Variant Inventory Policy',
    'Variant Fulfillment Service',
    'Variant Price',
    'Image Src',
    'Image Position',
    'Image Alt Text',
    'Status',
  ];

  const csvLines: string[] = [];

  rows.forEach((item, idx) => {
    const s = item.structured;
    const sku = item.sku || `SKU-${String(idx + 1).padStart(3, '0')}`;
    const title = s?.title || item.notes || sku;
    const handleBase = `${sku}-${title}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72);
    const handle = handleBase || `product-${idx + 1}`;

    const bullets = s?.bullets || [];
    const htmlBody =
      bullets.length > 0
        ? `<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        : `<p>${escapeHtml(title)}</p>`;

    const mainUrl = toPublicHttpUrl(item.mainImageUrl);
    const shot2Url = toPublicHttpUrl(item.otherImageUrl1);
    const primaryImg = mainUrl || shot2Url;

    csvLines.push(
      [
        escapeCsvCell(handle),
        escapeCsvCell(title),
        escapeCsvCell(htmlBody),
        escapeCsvCell('WorkflowAI Studio'),
        escapeCsvCell('General'),
        escapeCsvCell(s?.searchKeywords || ''),
        escapeCsvCell('TRUE'),
        escapeCsvCell(sku),
        escapeCsvCell('deny'),
        escapeCsvCell('manual'),
        escapeCsvCell('29.99'),
        escapeCsvCell(primaryImg),
        escapeCsvCell(primaryImg ? '1' : ''),
        escapeCsvCell(primaryImg ? title.slice(0, 120) : ''),
        escapeCsvCell('active'),
      ].join(',')
    );

    if (mainUrl && shot2Url) {
      csvLines.push(
        [
          escapeCsvCell(handle),
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          escapeCsvCell(shot2Url),
          escapeCsvCell('2'),
          escapeCsvCell(`${title.slice(0, 96)} - Key Features`),
          '',
        ].join(',')
      );
    }
  });

  downloadUtf8Csv([headers.join(','), ...csvLines].join('\r\n'), filenamePrefix);
}
