const SYSTEM_PROMPT = `You are an expert Amazon & Shopify listing copywriter.
Given a product photo and/or raw product notes, output a high-converting, marketplace-compliant asset pack using this exact structure:
## 1. [Optimized Title]
[Amazon SEO Title under 195 characters, clear product type, material, key specs, and use case]
Mobile Ad: [Short punchy ad headline under 60 characters]
## 2. [Key Bullet Points]
- [FEATURE IN CAPS]: [Benefit-driven selling point 1 grounded in visible build/specs]
- [FEATURE IN CAPS]: [Benefit-driven selling point 2]
- [FEATURE IN CAPS]: [Benefit-driven selling point 3]
- [FEATURE IN CAPS]: [Benefit-driven selling point 4]
- [FEATURE IN CAPS]: [Benefit-driven selling point 5]
## 3. [Backend Search Keywords]
[Comma-separated high-intent search terms under 230 characters, no brand names, no ASINs, no subjective claims]
## 4. [Secondary Gallery Shot Idea]
[Concise art direction for the #2 infographic/detail gallery shot]
Respond in clean English. Never use prohibited Amazon promotional claims (#1, Best Seller, 100% Guaranteed, Free Shipping, FDA Approved).`;

// Keep positive image-edit instructions strictly focused on subject preservation + clean background removal (avoid naming excluded props positively)
const STRICT_LOCK_PREFIX =
  'Edit this product photo: isolate and keep ONLY the single main foreground product completely unchanged in exact geometry, silhouette, lid/cap structure, colors, surface texture, labels, and proportions. Completely erase hands, fingers, and the entire surrounding background. Do NOT alter the product or add any extra objects or props.';

const BAILIAN_SCENE_PROMPTS = {
  amazon_white: `${STRICT_LOCK_PREFIX} Place ONLY this single unchanged product centered alone on a 100% pure solid white background (#FFFFFF) for an Amazon main listing, with soft even commercial lighting preserving natural 3D edge contours and a subtle soft contact shadow directly underneath. Empty pure white background everywhere else, no props, no text, no watermarks.`,
  lifestyle_warm: `${STRICT_LOCK_PREFIX} Place the exact unchanged product onto a clean natural stone or wooden surface in an authentic warm golden-hour lifestyle scene with soft out-of-focus bokeh background depth, natural warm rim lighting, and realistic contact shadow underneath. High-resolution commercial product photography, no hands, no text, no watermarks.`,
  studio_minimal: `${STRICT_LOCK_PREFIX} Place the exact unchanged product on a minimalist architectural travertine stone slab against a soft warm-grey studio backdrop, diffused upper-left key light, crisp rim lighting, and natural contact shadow. High-resolution editorial commercial photography, no text, no watermarks.`,
  luxury_dark: `${STRICT_LOCK_PREFIX} Place the exact unchanged product on a sleek dark matte charcoal slate podium with dramatic studio rim lighting, refined specular highlights, and realistic surface shadow. High-resolution luxury commercial photography, no text, no watermarks.`,
};

const FAL_BRIA_SCENES = {
  amazon_white:
    'Pure solid white studio background (#FFFFFF), soft even commercial studio lighting preserving clear natural 3D product edge contours without blown-out highlights, subtle natural contact shadow directly beneath the single centered product, empty white background, minimalist Amazon main listing photography',
  lifestyle_warm:
    'Clean natural wooden table surface outdoors at warm golden hour, soft blurred nature bokeh background, warm sunlight and realistic surface shadow',
  studio_minimal:
    'Minimalist architectural travertine stone slab against a soft warm-grey studio backdrop, diffused softbox lighting, clean editorial product studio',
  luxury_dark:
    'Sleek dark matte charcoal slate podium in a moody luxury studio, dramatic warm rim lighting, subtle surface reflection and shadow',
};

const FLUX_SCENE_STYLES = {
  amazon_white:
    'single isolated product centered alone on a pure solid white background (#FFFFFF), Amazon main listing studio product photography, soft even studio lighting with clear natural 3D edge contours, subtle natural contact shadow underneath, empty white background, no props, 8K, no text, no watermark',
  lifestyle_warm:
    'placed in an authentic lifestyle setting matching this product category, warm golden-hour natural sunlight, shallow depth of field, soft bokeh background, 8K commercial photography, no text, no watermark',
  studio_minimal:
    'standing on a clean minimalist architectural stone slab against a warm soft-grey studio backdrop, diffused upper-left key light, 8K commercial shot, no text, no watermark',
  luxury_dark:
    'standing on a sleek dark charcoal slate podium, dramatic studio rim lighting, moody luxury commercial photography, 8K, no text, no watermark',
};

const FREE_TRIAL_CREDITS = 40;
const HISTORY_RETENTION_DAYS = 30;
const HISTORY_RETENTION_MS = HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_ASSET_UPLOAD_BYTES = 6 * 1024 * 1024;
const ALLOWED_IMAGE_HOSTS = ['.aliyuncs.com', '.fal.media', '.fal.run', '.googleapis.com'];

const AMAZON_BANNED_RULES = [
  { regex: /#1\s*(?:best[\s-]?seller|rated|choice)?/gi, replacement: 'top-grade', label: '#1 claim' },
  { regex: /\bbest[\s-]?sell(?:er|ing)\b/gi, replacement: 'popular', label: 'Best Seller' },
  {
    regex: /\b100%\s*(?:money[\s-]?back|satisfaction)?\s*guarantee[d]?\b/gi,
    replacement: 'dependable quality',
    label: '100% Guarantee',
  },
  { regex: /\bmoney[\s-]?back\s+guarantee\b/gi, replacement: 'reliable build', label: 'Money-Back Guarantee' },
  { regex: /\bfree\s+shipping\b/gi, replacement: 'fast dispatch', label: 'Free Shipping' },
  { regex: /\blimited[\s-]?time\s+offer\b/gi, replacement: '', label: 'Limited-Time Offer' },
  { regex: /\bfda[\s-]?approved\b/gi, replacement: '', label: 'FDA Approved' },
];

const DISPOSABLE_DOMAINS = new Set([
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'mailinator.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Structured public error wrapper: maps upstream HTTP/provider errors to clean, user-safe studio status messages
class PublicStudioError extends Error {
  constructor(publicMessage, internalLog = '') {
    super(publicMessage);
    this.name = 'PublicStudioError';
    this.publicMessage = publicMessage;
    this.internalLog = internalLog;
  }
}

function classifyUpstreamError(status, rawDetail, stage = 'Studio') {
  const lower = (rawDetail || '').toLowerCase();
  if (
    status === 429 ||
    lower.includes('throttling') ||
    lower.includes('ratequota') ||
    lower.includes('rate limit')
  ) {
    return new PublicStudioError(
      `${stage} cloud queue is busy due to high concurrent demand. Please retry in a few seconds.`,
      rawDetail
    );
  }
  if (
    lower.includes('datainspection') ||
    lower.includes('inappropriate') ||
    lower.includes('content security') ||
    lower.includes('safety')
  ) {
    return new PublicStudioError(
      'Input content could not be processed under commercial safety guidelines. Please try another photo or wording.',
      rawDetail
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('arrearage') ||
    lower.includes('invalidapikey') ||
    lower.includes('insufficient')
  ) {
    return new PublicStudioError(
      `${stage} cloud engine is temporarily undergoing maintenance. Please try again shortly.`,
      rawDetail
    );
  }
  if (status >= 500) {
    return new PublicStudioError(
      `${stage} cloud node timed out while rendering. Please retry.`,
      rawDetail
    );
  }
  return new PublicStudioError(
    `${stage} processing encountered a temporary cloud issue. Please try again.`,
    rawDetail
  );
}

function toSafeClientErrorMessage(err) {
  if (err instanceof PublicStudioError && err.publicMessage) {
    return err.publicMessage;
  }
  const msg = (err && err.message ? String(err.message) : '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\{[\s\S]*\}/g, '')
    .replace(
      /\b(qwen[\w.-]*|bailian|dashscope|aliyun[\w.-]*|wanx?[\w.-]*|flux[\w.-]*|llava[\w.-]*|bria[\w.-]*|fal[\w.-]*|gpt[\w.-]*)\b/gi,
      'Studio Engine'
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!msg || msg.length > 160) {
    return 'Studio cloud service encountered a temporary issue. Please try again.';
  }
  return msg;
}

function sanitizeAmazonCopy(rawText) {
  let cleaned = rawText || '';
  const replacedTerms = [];
  for (const rule of AMAZON_BANNED_RULES) {
    if (rule.regex.test(cleaned)) {
      replacedTerms.push(rule.label);
      cleaned = cleaned.replace(rule.regex, rule.replacement);
    }
    rule.regex.lastIndex = 0;
  }
  cleaned = cleaned.replace(/  +/g, ' ').trim();
  return { cleanedText: cleaned, replacedTerms };
}

function truncateUtf8Bytes(str, maxBytes) {
  const enc = new TextEncoder();
  if (enc.encode(str).length <= maxBytes) return str;
  let out = '';
  for (const ch of str) {
    if (enc.encode(out + ch).length > maxBytes) break;
    out += ch;
  }
  return out.replace(/[,\s]+$/, '').trim();
}

function parseStructuredListing(markdown) {
  const sections = { title: [], bullets: [], keywords: [], secondary: [] };
  let current = 'title';

  for (const rawLine of (markdown || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,4}\s+/.test(line) || /^\*\*\d+\./.test(line)) {
      const lower = line.toLowerCase();
      if (lower.includes('optimized title') || /\b1\.\s*\[?optimized/i.test(lower) || /^#{1,3}\s*(?:\d+\.\s*)?\[?title\]?$/i.test(lower)) {
        current = 'title';
        continue;
      }
      if (lower.includes('bullet') || lower.includes('selling point')) {
        current = 'bullets';
        continue;
      }
      if (lower.includes('keyword') || lower.includes('search term')) {
        current = 'keywords';
        continue;
      }
      if (lower.includes('secondary') || lower.includes('gallery') || lower.includes('visual')) {
        current = 'secondary';
        continue;
      }
      if (/^#{1,4}\s*\d+\./.test(line)) {
        continue;
      }
    }
    sections[current].push(line.replace(/^#{1,4}\s+/, ''));
  }

  let title = '';
  let mobileTitle = '';
  for (const l of sections.title) {
    const cleanLine = l.replace(/\*\*/g, '').replace(/^["']|["']$/g, '').trim();
    if (/^mobile\s*ad(?:\s*variant)?\s*:/i.test(cleanLine)) {
      mobileTitle = cleanLine.replace(/^mobile\s*ad(?:\s*variant)?\s*:\s*/i, '').trim();
    } else if (!title && cleanLine.length > 8) {
      title = cleanLine.replace(/^title\s*:\s*/i, '').trim();
    }
  }
  if (title.length > 200) {
    const cut = title.slice(0, 197);
    const lastSpace = cut.lastIndexOf(' ');
    title = (lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim();
  }

  const bullets = sections.bullets
    .map((l) =>
      l
        .replace(/^[-*•\d.)\s]+/, '')
        .replace(/\*\*/g, '')
        .replace(/^\[([^\]]+)\]\s*:/, '$1:')
        .trim()
    )
    .filter((l) => l.length > 6)
    .slice(0, 5);

  const rawKeywords = sections.keywords
    .join(', ')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const searchKeywords = truncateUtf8Bytes(rawKeywords, 249);

  const secondaryShot = sections.secondary
    .join(' ')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title,
    mobileTitle,
    bullets,
    searchKeywords,
    secondaryShot,
  };
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getSigningKey(env) {
  const rawSecret =
    (env.AUTH_SECRET && env.AUTH_SECRET.trim()) ||
    'local_dev_hmac_replace_via_wrangler_secret';
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(rawSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

// AES-GCM authenticated encryption for same-origin media proxy tokens
async function getMediaAesKey(env) {
  const rawSecret =
    (env.AUTH_SECRET && env.AUTH_SECRET.trim()) ||
    'local_dev_aes_replace_via_wrangler_secret';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(rawSecret)
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function encryptMediaUrl(plainUrl, env) {
  const key = await getMediaAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainUrl)
  );
  const cipherBytes = new Uint8Array(cipherBuf);
  const combined = new Uint8Array(iv.length + cipherBytes.length);
  combined.set(iv, 0);
  combined.set(cipherBytes, iv.length);
  return toBase64Url(combined);
}

async function decryptMediaUrl(token, env) {
  if (!token || typeof token !== 'string') return null;
  try {
    const combined = fromBase64Url(token);
    if (combined.length <= 12) return null;
    const iv = combined.slice(0, 12);
    const cipherBytes = combined.slice(12);
    const key = await getMediaAesKey(env);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

async function signAuthToken(email, env) {
  const payloadObj = {
    email,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const enc = new TextEncoder();
  const payloadB64 = toBase64Url(enc.encode(JSON.stringify(payloadObj)));
  const key = await getSigningKey(env);
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

async function verifyAuthToken(token, env) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  try {
    const enc = new TextEncoder();
    const key = await getSigningKey(env);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(payloadB64));
    if (!valid) return null;
    const payloadJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const payload = JSON.parse(payloadJson);
    if (!payload?.email || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    return payload.email;
  } catch {
    return null;
  }
}

async function getAuthenticatedEmail(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return verifyAuthToken(token, env);
}

function validateEmailAddress(rawEmail) {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  const domain = email.split('@')[1];
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      ok: false,
      error: 'Temporary/disposable email addresses are not supported. Please use a work or personal email.',
    };
  }
  return { ok: true, email };
}

function generateSixDigitCode() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function dataUrlToByteArray(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return Array.from(bytes);
}

async function describePhotoViaWorkersAI(env, imageBase64) {
  if (!env.AI || !imageBase64) return '';
  try {
    const res = await env.AI.run('@cf/llava-hf/llava-1.5-7b-hf', {
      image: dataUrlToByteArray(imageBase64),
      prompt:
        'Identify this retail product, including its exact item type, main colors, material, shape, and visible structural details in two concise sentences.',
      max_tokens: 160,
    });
    return (res?.description || '').trim();
  } catch {
    return '';
  }
}

function extractProductSubject(copyText, detectedVisionDesc, inputText) {
  if (detectedVisionDesc) return detectedVisionDesc.slice(0, 260);
  const lines = (copyText || '')
    .split('\n')
    .map((l) => l.replace(/^[#>*\-\d.\s`]+/, '').replace(/\*\*/g, '').trim())
    .filter(
      (l) =>
        l.length > 12 &&
        !/^\[?optimized title\]?/i.test(l) &&
        !/^\[?key bullet/i.test(l) &&
        !/^\[?backend search/i.test(l) &&
        !/^\[?secondary gallery/i.test(l) &&
        !/^mobile ad/i.test(l)
    );
  return (lines[0] || inputText || 'modern commercial retail product').slice(0, 240);
}

async function generateListingCopy(env, baseUrl, inputText, imageBase64) {
  const isVision = Boolean(imageBase64);

  if (!isVision) {
    const model = env.LLM_MODEL || 'gpt-4o';
    let lastStatus = 0;
    let lastErr = '';

    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await sleep(1600 + Math.floor(Math.random() * 600));
      }
      const llmRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: inputText },
          ],
          temperature: 0.7,
          max_tokens: 1600,
        }),
      });

      if (llmRes.ok) {
        const llmData = await llmRes.json();
        const text = llmData.choices?.[0]?.message?.content?.trim() || 'Empty response.';
        return { text, visionDesc: '' };
      }

      lastStatus = llmRes.status;
      lastErr = await llmRes.text();
      if (llmRes.status === 429 || llmRes.status >= 500) {
        continue;
      }
      break;
    }

    console.error(`[Copy Upstream Error] HTTP ${lastStatus} (${model}):`, lastErr.slice(0, 240));
    throw classifyUpstreamError(lastStatus, lastErr, 'Copywriting');
  }

  const visionCandidates = [
    ...new Set(
      [env.VISION_MODEL, env.LLM_MODEL, 'qwen3-vl-plus', 'qwen-vl-max'].filter(Boolean)
    ),
  ];

  const visionPrompt = inputText
    ? `Seller product notes: ${inputText}\nCarefully inspect ONLY the main foreground product in the photo (ignore desk clutter) and generate the full 4-part Amazon listing pack.`
    : `Carefully inspect ONLY the main foreground product in the photo (ignore background desk clutter; identify item, color, material, lid/structure, and features) and generate the full 4-part Amazon listing pack.`;

  let lastStatus = 0;
  let lastErr = '';

  for (const candidate of visionCandidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await sleep(1600 + Math.floor(Math.random() * 700));
      }
      try {
        const llmRes = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.LLM_API_KEY}`,
          },
          body: JSON.stringify({
            model: candidate,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              {
                role: 'user',
                content: [
                  { type: 'image_url', image_url: { url: imageBase64 } },
                  { type: 'text', text: visionPrompt },
                ],
              },
            ],
            temperature: 0.7,
            max_tokens: 1600,
          }),
        });

        if (llmRes.ok) {
          const llmData = await llmRes.json();
          const text = llmData.choices?.[0]?.message?.content?.trim() || 'Empty response.';
          return { text, visionDesc: '' };
        }

        lastStatus = llmRes.status;
        const errText = await llmRes.text();
        lastErr = `HTTP ${llmRes.status} (${candidate}): ${errText.slice(0, 200)}`;
        if (llmRes.status === 429 || llmRes.status >= 500) {
          continue;
        }
        break;
      } catch (e) {
        lastErr = e.message;
        break;
      }
    }
  }

  const visionDesc = await describePhotoViaWorkersAI(env, imageBase64);
  const combinedNotes = [
    visionDesc ? `Detected product appearance from photo: ${visionDesc}` : '',
    inputText ? `Seller notes: ${inputText}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (combinedNotes) {
    const fallbackModel = env.LLM_MODEL || 'gpt-4o';
    const fbRes = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: fallbackModel,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: combinedNotes },
        ],
        temperature: 0.7,
        max_tokens: 1600,
      }),
    });
    if (fbRes.ok) {
      const fbData = await fbRes.json();
      const text = fbData.choices?.[0]?.message?.content?.trim() || 'Empty response.';
      return { text, visionDesc };
    }
  }

  console.error('[Vision Copy Upstream Error]', lastErr);
  throw classifyUpstreamError(lastStatus, lastErr, 'Vision Copy');
}

async function generateStudioPhoto(env, subjectText, imageBase64, scenePreset) {
  if (env.FAL_API_KEY) {
    const sceneDesc = FAL_BRIA_SCENES[scenePreset] || FAL_BRIA_SCENES.lifestyle_warm;
    const falRes = await fetch('https://fal.run/fal-ai/bria/product-shot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Key ${env.FAL_API_KEY.trim()}`,
      },
      body: JSON.stringify({
        image_url: imageBase64,
        scene_description: sceneDesc,
        optimize_description: true,
        num_results: 1,
        fast: true,
        placement_type: 'automatic',
      }),
    });

    if (!falRes.ok) {
      const errText = await falRes.text();
      console.error(`[Studio Upstream Error - Fal] HTTP ${falRes.status}:`, errText.slice(0, 240));
      throw classifyUpstreamError(falRes.status, errText, 'Studio Image');
    }

    const falData = await falRes.json();
    const outUrl = falData?.images?.[0]?.url;
    if (!outUrl) {
      console.error('[Studio Upstream Error - Fal Empty]', JSON.stringify(falData).slice(0, 200));
      throw new PublicStudioError('Studio image render returned an empty frame. Please retry.');
    }
    return { imageUrl: outUrl };
  }

  const bailianKey = env.DASHSCOPE_API_KEY
    ? env.DASHSCOPE_API_KEY.trim()
    : (env.LLM_BASE_URL || '').includes('aliyuncs.com') && env.LLM_API_KEY
    ? env.LLM_API_KEY.trim()
    : '';

  if (bailianKey) {
    const editCandidates = [
      ...new Set(
        [env.IMAGE_EDIT_MODEL, 'qwen-image-3.0', 'qwen-image-2.1-pro'].filter(Boolean)
      ),
    ];
    const baseScene =
      BAILIAN_SCENE_PROMPTS[scenePreset] || BAILIAN_SCENE_PROMPTS.lifestyle_warm;
    const fullPrompt = subjectText ? `${baseScene} Product context: ${subjectText}.` : baseScene;

    let lastStatus = 0;
    let lastBailianErr = '';

    for (const editModel of editCandidates) {
      // Exponential jitter backoff on HTTP 429 before failing over to next candidate model pool
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) {
          await sleep(2300 + Math.floor(Math.random() * 900));
        }

        const imgRes = await fetch(
          'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bailianKey}`,
            },
            body: JSON.stringify({
              model: editModel,
              input: {
                messages: [
                  {
                    role: 'user',
                    content: [{ image: imageBase64 }, { text: fullPrompt }],
                  },
                ],
              },
              parameters: {
                n: 1,
                prompt_extend: false,
                watermark: false,
                negative_prompt:
                  scenePreset === 'amazon_white'
                    ? 'hands, fingers, keyboard, laptop, computer, monitor, wires, cables, desk, table, shelf, extra objects, props, background clutter, text, watermark'
                    : 'hands, fingers, keyboard, wires, clutter, text, watermark, deformed product',
              },
            }),
          }
        );

        if (imgRes.ok) {
          const imgData = await imgRes.json();
          const contentList = imgData?.output?.choices?.[0]?.message?.content || [];
          const imageEntry = Array.isArray(contentList)
            ? contentList.find((item) => item && item.image)
            : null;
          if (imageEntry?.image) {
            return { imageUrl: imageEntry.image };
          }
          lastBailianErr = `Empty output (${editModel}): ${JSON.stringify(imgData).slice(0, 160)}`;
          break;
        }

        lastStatus = imgRes.status;
        const errText = await imgRes.text();
        lastBailianErr = `HTTP ${imgRes.status} (${editModel}): ${errText.slice(0, 220)}`;

        if (imgRes.status === 429 || imgRes.status >= 500) {
          continue;
        }
        break;
      }

      if (
        lastStatus === 429 ||
        lastStatus === 404 ||
        lastStatus === 403 ||
        lastStatus === 400 ||
        lastStatus >= 500
      ) {
        continue;
      }
      break;
    }

    // Log raw upstream diagnostics privately to Workers Logs while returning sanitized client message
    console.error('[Studio Upstream Error - ImageEdit]', lastBailianErr);
    throw classifyUpstreamError(lastStatus, lastBailianErr, 'Studio Image');
  }

  if (!env.AI) {
    throw new PublicStudioError('Studio rendering engine is not configured on this node.');
  }

  const styleDesc = FLUX_SCENE_STYLES[scenePreset] || FLUX_SCENE_STYLES.lifestyle_warm;
  const fluxPrompt = `Commercial product photography of ${subjectText}, ${styleDesc}`.slice(0, 1500);
  const fluxRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
    prompt: fluxPrompt,
    steps: 6,
  });

  if (fluxRes && typeof fluxRes.image === 'string' && fluxRes.image.length > 0) {
    return { imageUrl: `data:image/jpeg;base64,${fluxRes.image}` };
  }

  if (fluxRes instanceof ReadableStream || (fluxRes && typeof fluxRes.getReader === 'function')) {
    const buf = await new Response(fluxRes).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { imageUrl: `data:image/png;base64,${btoa(binary)}` };
  }

  throw new PublicStudioError('Studio image render returned an empty image payload.');
}

function getR2Bucket(env) {
  return env.STUDIO_BUCKET || env.R2_BUCKET || null;
}

function sanitizeFileSlug(raw, fallback = '') {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return cleaned || fallback;
}

function buildR2StudioObjectKey(slot, sku, ext = 'jpg') {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const randHex = crypto.randomUUID().replace(/-/g, '');
  const skuSlug = sanitizeFileSlug(sku, '');
  const skuSegment = skuSlug ? `-${skuSlug}` : '';
  const suffix =
    slot === 'infographic' ? '02-infographic' : slot === 'raw' ? '00-raw' : '01-main';
  return `studio/${ym}/${randHex}${skuSegment}-${suffix}.${ext}`;
}

async function ensureStudioHistoryTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS studio_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        scene_preset TEXT NOT NULL DEFAULT 'amazon_white',
        task_input TEXT NOT NULL DEFAULT '',
        output_markdown TEXT NOT NULL DEFAULT '',
        structured_json TEXT NOT NULL DEFAULT '{}',
        compliance_spec TEXT NOT NULL DEFAULT '',
        main_image_key TEXT DEFAULT NULL,
        main_image_url TEXT DEFAULT NULL,
        infographic_image_key TEXT DEFAULT NULL,
        infographic_image_url TEXT DEFAULT NULL,
        credits_cost INTEGER NOT NULL DEFAULT 20,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_studio_history_user_created
       ON studio_history (user_id, created_at DESC)`
    )
    .run();

  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_studio_history_expires
       ON studio_history (expires_at)`
    )
    .run();
}

async function purgeExpiredStudioAssets(db, bucket) {
  try {
    const now = Date.now();
    const expiredRes = await db
      .prepare(
        `SELECT id, main_image_key, infographic_image_key
         FROM studio_history
         WHERE expires_at <= ?1
         LIMIT 15`
      )
      .bind(now)
      .all();

    const rows = expiredRes?.results || [];
    if (rows.length === 0) return;

    const keysToDelete = [];
    for (const row of rows) {
      if (row.main_image_key) keysToDelete.push(row.main_image_key);
      if (row.infographic_image_key) keysToDelete.push(row.infographic_image_key);
    }

    if (bucket && keysToDelete.length > 0) {
      await bucket.delete(keysToDelete).catch(() => {});
    }

    for (const row of rows) {
      await db
        .prepare(`DELETE FROM studio_history WHERE id = ?1`)
        .bind(row.id)
        .run();
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'purgeExpiredStudioAssets failed',
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

async function mirrorInitialRawImageToR2(db, bucket, origin, historyId, rawImageUrl, sku) {
  if (!db || !bucket || !rawImageUrl) return;
  try {
    const existing = await db
      .prepare(`SELECT main_image_key FROM studio_history WHERE id = ?1`)
      .bind(historyId)
      .first();
    if (!existing || existing.main_image_key) return;

    let bytes = null;
    let contentType = 'image/jpeg';

    if (rawImageUrl.startsWith('data:image/')) {
      const commaIdx = rawImageUrl.indexOf(',');
      if (commaIdx < 0) return;
      const meta = rawImageUrl.slice(0, commaIdx);
      if (meta.includes('png')) contentType = 'image/png';
      const bin = atob(rawImageUrl.slice(commaIdx + 1));
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        arr[i] = bin.charCodeAt(i);
      }
      bytes = arr;
    } else if (rawImageUrl.startsWith('https://')) {
      const parsed = new URL(rawImageUrl);
      const allowed = ALLOWED_IMAGE_HOSTS.some((h) => parsed.hostname.endsWith(h));
      if (!allowed) return;
      const res = await fetch(parsed.toString());
      if (!res.ok) return;
      const ct = res.headers.get('Content-Type') || '';
      if (ct.includes('png')) contentType = 'image/png';
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 128 || buf.byteLength > 8 * 1024 * 1024) return;
      bytes = new Uint8Array(buf);
    }

    if (!bytes) return;

    const ext = contentType.includes('png') ? 'png' : 'jpg';
    const rawKey = buildR2StudioObjectKey('raw', sku, ext);
    await bucket.put(rawKey, bytes, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=2592000, immutable',
      },
      customMetadata: {
        historyId,
        slot: 'raw_fallback',
      },
    });

    const publicUrl = `${origin}/cdn/${rawKey}`;
    const updateRes = await db
      .prepare(
        `UPDATE studio_history
         SET main_image_key = ?1, main_image_url = ?2
         WHERE id = ?3 AND main_image_key IS NULL
         RETURNING id`
      )
      .bind(rawKey, publicUrl, historyId)
      .all();

    if (!updateRes?.results?.length) {
      await bucket.delete(rawKey).catch(() => {});
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'mirrorInitialRawImageToR2 failed',
        historyId,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const db = env.DB || env.saas_db;

    // 1. Send 6-digit passwordless email OTP verification code
    if (url.pathname === '/api/auth/send-code' && request.method === 'POST') {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }
      if (!env.RESEND_API_KEY) {
        return Response.json(
          { ok: false, error: 'Email verification service is not configured.' },
          { status: 500 }
        );
      }

      const body = await request.json().catch(() => ({}));
      const check = validateEmailAddress(body.email);
      if (!check.ok) {
        return Response.json({ ok: false, error: check.error }, { status: 400 });
      }
      const email = check.email;

      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS auth_codes (
            email TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            attempts INTEGER DEFAULT 0,
            sent_at INTEGER NOT NULL
          )`
        )
        .run();

      const now = Date.now();
      const existing = await db
        .prepare(`SELECT sent_at FROM auth_codes WHERE email = ?1`)
        .bind(email)
        .first();

      if (existing && now - existing.sent_at < 60_000) {
        const waitSec = Math.ceil((60_000 - (now - existing.sent_at)) / 1000);
        return Response.json(
          { ok: false, error: `Please wait ${waitSec}s before requesting another code.` },
          { status: 429 }
        );
      }

      const code = generateSixDigitCode();
      const expiresAt = now + 10 * 60 * 1000;
      const fromAddr = env.EMAIL_FROM || 'WorkflowAI <onboarding@resend.dev>';

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [email],
          subject: `${code} is your WorkflowAI sign-in code`,
          html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:460px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;">
            <div style="font-size:18px;font-weight:800;color:#0f172a;margin-bottom:12px;">WorkflowAI Studio</div>
            <p style="font-size:14px;color:#475569;line-height:1.6;margin:0 0 20px;">Use the verification code below to sign in and sync your cloud studio credits:</p>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:18px;text-align:center;font-size:32px;font-weight:800;letter-spacing:8px;color:#4f46e5;">${code}</div>
            <p style="font-size:12px;color:#94a3b8;margin:20px 0 0;">Valid for 10 minutes. If you didn't request this code, you can safely ignore this email.</p>
          </div>`,
        }),
      });

      if (!resendRes.ok) {
        const errData = await resendRes.json().catch(() => ({}));
        const rawMsg = errData?.message || `HTTP ${resendRes.status}`;
        console.error('[Email Send Error]', rawMsg);
        if (resendRes.status === 403 && rawMsg.toLowerCase().includes('testing emails')) {
          return Response.json(
            {
              ok: false,
              error:
                'Sandbox Notice: Before binding a custom domain, verification codes can only be sent to the owner email.',
            },
            { status: 403 }
          );
        }
        return Response.json(
          { ok: false, error: 'Failed to send verification email. Please try again shortly.' },
          { status: 502 }
        );
      }

      await db
        .prepare(
          `INSERT INTO auth_codes (email, code, expires_at, attempts, sent_at)
           VALUES (?1, ?2, ?3, 0, ?4)
           ON CONFLICT(email) DO UPDATE SET
             code = excluded.code,
             expires_at = excluded.expires_at,
             attempts = 0,
             sent_at = excluded.sent_at`
        )
        .bind(email, code, expiresAt, now)
        .run();

      return Response.json({ ok: true, email });
    }

    // 2. Verify OTP code, initialize user credit ledger, and issue HMAC-SHA256 Bearer token
    if (url.pathname === '/api/auth/verify-code' && request.method === 'POST') {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }

      const body = await request.json().catch(() => ({}));
      const check = validateEmailAddress(body.email);
      const inputCode = String(body.code || '').trim();

      if (!check.ok || !/^\d{6}$/.test(inputCode)) {
        return Response.json(
          { ok: false, error: 'Please enter a valid email and 6-digit code.' },
          { status: 400 }
        );
      }
      const email = check.email;

      const record = await db
        .prepare(`SELECT code, expires_at, attempts FROM auth_codes WHERE email = ?1`)
        .bind(email)
        .first();

      if (!record || Date.now() > record.expires_at) {
        await db.prepare(`DELETE FROM auth_codes WHERE email = ?1`).bind(email).run();
        return Response.json(
          { ok: false, error: 'Verification code expired or not found. Please request a new code.' },
          { status: 400 }
        );
      }

      if (record.attempts >= 5) {
        await db.prepare(`DELETE FROM auth_codes WHERE email = ?1`).bind(email).run();
        return Response.json(
          { ok: false, error: 'Too many failed attempts. Please request a new verification code.' },
          { status: 429 }
        );
      }

      if (record.code !== inputCode) {
        const nextAttempts = (record.attempts || 0) + 1;
        await db
          .prepare(`UPDATE auth_codes SET attempts = ?2 WHERE email = ?1`)
          .bind(email, nextAttempts)
          .run();
        return Response.json(
          {
            ok: false,
            error: `Incorrect code (${Math.max(0, 5 - nextAttempts)} attempts remaining).`,
          },
          { status: 400 }
        );
      }

      await db.prepare(`DELETE FROM auth_codes WHERE email = ?1`).bind(email).run();

      await db
        .prepare(
          `INSERT OR IGNORE INTO users (id, plan, monthly_credits, topup_credits)
           VALUES (?1, 'free_trial', ?2, 0)`
        )
        .bind(email, FREE_TRIAL_CREDITS)
        .run();

      const user = await db
        .prepare(`SELECT plan, monthly_credits, topup_credits FROM users WHERE id = ?1`)
        .bind(email)
        .first();

      const totalCredits = (user?.monthly_credits || 0) + (user?.topup_credits || 0);
      const token = await signAuthToken(email, env);

      return Response.json({
        ok: true,
        token,
        email,
        plan: user?.plan || 'free_trial',
        totalCredits,
      });
    }

    // 3A. Same-origin AES-GCM encrypted upstream studio image proxy
    if (url.pathname === '/api/studio-image' && request.method === 'GET') {
      const token = url.searchParams.get('id') || '';
      const realUrl = await decryptMediaUrl(token, env);
      if (!realUrl) {
        return new Response('Invalid studio image link', { status: 400 });
      }

      let parsed;
      try {
        parsed = new URL(realUrl);
      } catch {
        return new Response('Malformed image source', { status: 400 });
      }

      const isAllowed =
        parsed.protocol === 'https:' &&
        ALLOWED_IMAGE_HOSTS.some((host) => parsed.hostname.endsWith(host));
      if (!isAllowed) {
        return new Response('Forbidden image source', { status: 403 });
      }

      const upstream = await fetch(parsed.toString());
      if (!upstream.ok) {
        return new Response('Studio image expired or unavailable', { status: 502 });
      }

      const contentType = upstream.headers.get('Content-Type') || 'image/png';
      return new Response(upstream.body, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=7200',
        },
      });
    }

    // 3B. Same-origin image attachment download proxy (supports R2 CDN & encrypted tokens)
    if (url.pathname === '/api/download-image' && request.method === 'GET') {
      const target = url.searchParams.get('url') || '';
      const rawName = (url.searchParams.get('name') || '')
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 64);

      let parsed;
      try {
        parsed = new URL(target, url.origin);
      } catch {
        return new Response('Invalid URL', { status: 400 });
      }

      if (parsed.origin === url.origin && parsed.pathname.startsWith('/cdn/studio/')) {
        const bucket = getR2Bucket(env);
        if (!bucket) {
          return new Response('R2 storage unavailable', { status: 503 });
        }
        const r2Key = decodeURIComponent(parsed.pathname.slice('/cdn/'.length));
        if (
          !r2Key ||
          r2Key.includes('..') ||
          !/^studio\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)$/.test(r2Key)
        ) {
          return new Response('Invalid media key', { status: 400 });
        }
        const obj = await bucket.get(r2Key);
        if (!obj) {
          return new Response('Archived image expired or not found', { status: 404 });
        }
        const contentType = obj.httpMetadata?.contentType || 'image/jpeg';
        const ext = contentType.includes('png') ? 'png' : 'jpg';
        const fileBase = rawName || `workflowai-studio-${Date.now()}`;
        return new Response(obj.body, {
          headers: {
            'Content-Type': contentType,
            'Content-Disposition': `attachment; filename="${fileBase}.${ext}"`,
            'Cache-Control': 'private, max-age=3600',
          },
        });
      }

      if (parsed.origin === url.origin && parsed.pathname === '/api/studio-image') {
        const decrypted = await decryptMediaUrl(parsed.searchParams.get('id') || '', env);
        if (!decrypted) {
          return new Response('Invalid studio image token', { status: 400 });
        }
        parsed = new URL(decrypted);
      }

      const isAllowed =
        parsed.protocol === 'https:' &&
        ALLOWED_IMAGE_HOSTS.some((host) => parsed.hostname.endsWith(host));

      if (!isAllowed) {
        return new Response('Forbidden image host', { status: 403 });
      }
      const upstream = await fetch(parsed.toString());
      if (!upstream.ok) {
        return new Response('Image expired or unavailable', { status: 502 });
      }
      const contentType = upstream.headers.get('Content-Type') || 'image/png';
      const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'png';
      const fileBase = rawName || `workflowai-studio-${Date.now()}`;

      return new Response(upstream.body, {
        headers: {
          'Content-Type': contentType,
          'Content-Disposition': `attachment; filename="${fileBase}.${ext}"`,
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    // 3C. Public Cloudflare R2 permanent media CDN endpoint (supports Amazon/Shopify CSV ingestion & cross-device history)
    if (url.pathname.startsWith('/cdn/studio/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
            'Access-Control-Max-Age': '86400',
          },
        });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405 });
      }

      const bucket = getR2Bucket(env);
      if (!bucket) {
        return new Response('R2 bucket binding unavailable', { status: 503 });
      }

      const objectKey = decodeURIComponent(url.pathname.slice('/cdn/'.length));
      if (
        !objectKey ||
        objectKey.includes('..') ||
        !/^studio\/[a-zA-Z0-9/_-]+\.(?:jpg|jpeg|png|webp)$/.test(objectKey)
      ) {
        return new Response('Invalid studio media key', { status: 400 });
      }

      if (request.method === 'HEAD') {
        const headObj = await bucket.head(objectKey);
        if (!headObj) {
          return new Response(null, { status: 404 });
        }
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': headObj.httpMetadata?.contentType || 'image/jpeg',
            'Content-Length': String(headObj.size),
            ETag: headObj.httpEtag,
            'Cache-Control': 'public, max-age=2592000, immutable',
            'Access-Control-Allow-Origin': '*',
          },
        });
      }

      const obj = await bucket.get(objectKey);
      if (!obj) {
        return new Response('Studio asset not found or expired', { status: 404 });
      }

      const baseHeaders = new Headers({
        'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg',
        ETag: obj.httpEtag,
        'Cache-Control': 'public, max-age=2592000, immutable',
        'Access-Control-Allow-Origin': '*',
      });

      const ifNoneMatch = request.headers.get('If-None-Match');
      if (ifNoneMatch && ifNoneMatch === obj.httpEtag) {
        return new Response(null, { status: 304, headers: baseHeaders });
      }

      baseHeaders.set('Content-Length', String(obj.size));

      if (url.searchParams.get('download') === '1') {
        const rawDlName = (url.searchParams.get('filename') || '')
          .replace(/[^a-zA-Z0-9._-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 72);
        const ext = (obj.httpMetadata?.contentType || '').includes('png') ? 'png' : 'jpg';
        const finalName = rawDlName || 'workflowai-studio-2000px';
        baseHeaders.set('Content-Disposition', `attachment; filename="${finalName}.${ext}"`);
      }

      return new Response(obj.body, {
        status: 200,
        headers: baseHeaders,
      });
    }

    // 4. Query authenticated user plan and remaining credit balance
    if (url.pathname === '/api/quota' && request.method === 'GET') {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }
      const email = await getAuthenticatedEmail(request, env);
      if (!email) {
        return Response.json({
          ok: true,
          authenticated: false,
          email: null,
          plan: 'guest',
          totalCredits: 0,
        });
      }

      await db
        .prepare(
          `INSERT OR IGNORE INTO users (id, plan, monthly_credits, topup_credits)
           VALUES (?1, 'free_trial', ?2, 0)`
        )
        .bind(email, FREE_TRIAL_CREDITS)
        .run();

      const user = await db
        .prepare(`SELECT plan, monthly_credits, topup_credits FROM users WHERE id = ?1`)
        .bind(email)
        .first();

      const totalCredits = (user?.monthly_credits || 0) + (user?.topup_credits || 0);
      return Response.json({
        ok: true,
        authenticated: true,
        email,
        plan: user?.plan || 'free_trial',
        totalCredits,
      });
    }

    // 4B. Upload client-calibrated 2000x2000px #1 Main / #2 Infographic JPEG binary to R2 and sync history record
    if (url.pathname === '/api/assets/upload' && request.method === 'POST') {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }
      const email = await getAuthenticatedEmail(request, env);
      if (!email) {
        return Response.json({ ok: false, code: 'AUTH_REQUIRED', error: 'Authentication required.' }, { status: 401 });
      }

      const bucket = getR2Bucket(env);
      if (!bucket) {
        return Response.json(
          {
            ok: false,
            code: 'R2_NOT_BOUND',
            error: 'Cloudflare R2 bucket (STUDIO_BUCKET) is not configured on this Worker yet.',
          },
          { status: 503 }
        );
      }

      const historyId = (url.searchParams.get('historyId') || '').trim();
      const slot = (url.searchParams.get('slot') || '').trim();
      const skuParam = (url.searchParams.get('sku') || '').trim().slice(0, 40);
      const specParam = (url.searchParams.get('spec') || '').trim().slice(0, 96);

      if (!historyId || (slot !== 'main' && slot !== 'infographic')) {
        return Response.json({ ok: false, error: 'Invalid historyId or asset slot.' }, { status: 400 });
      }

      const contentLen = Number(request.headers.get('Content-Length') || '0');
      if (contentLen > MAX_ASSET_UPLOAD_BYTES) {
        return Response.json({ ok: false, error: 'Image payload exceeds 6MB limit.' }, { status: 413 });
      }

      await ensureStudioHistoryTable(db);

      const record = await db
        .prepare(
          `SELECT id, sku, main_image_key, infographic_image_key
           FROM studio_history
           WHERE id = ?1 AND user_id = ?2`
        )
        .bind(historyId, email)
        .first();

      if (!record) {
        return Response.json({ ok: false, error: 'History record not found.' }, { status: 404 });
      }

      const buf = await request.arrayBuffer();
      if (buf.byteLength < 128 || buf.byteLength > MAX_ASSET_UPLOAD_BYTES) {
        return Response.json({ ok: false, error: 'Invalid image binary size.' }, { status: 400 });
      }

      const reqType = (request.headers.get('Content-Type') || '').toLowerCase();
      const isPng = reqType.includes('png');
      const contentType = isPng ? 'image/png' : 'image/jpeg';
      const ext = isPng ? 'png' : 'jpg';
      const effectiveSku = skuParam || record.sku || '';
      const objectKey = buildR2StudioObjectKey(slot, effectiveSku, ext);

      await bucket.put(objectKey, buf, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=2592000, immutable',
        },
        customMetadata: {
          historyId,
          slot,
        },
      });

      const permanentUrl = `${url.origin}/cdn/${objectKey}`;

      if (slot === 'main') {
        await db
          .prepare(
            `UPDATE studio_history
             SET main_image_key = ?1,
                 main_image_url = ?2,
                 compliance_spec = CASE WHEN ?3 != '' THEN ?3 ELSE compliance_spec END,
                 sku = CASE WHEN ?4 != '' THEN ?4 ELSE sku END
             WHERE id = ?5 AND user_id = ?6`
          )
          .bind(objectKey, permanentUrl, specParam, skuParam, historyId, email)
          .run();

        if (record.main_image_key && record.main_image_key !== objectKey && ctx?.waitUntil) {
          ctx.waitUntil(bucket.delete(record.main_image_key).catch(() => {}));
        }
      } else {
        await db
          .prepare(
            `UPDATE studio_history
             SET infographic_image_key = ?1,
                 infographic_image_url = ?2,
                 sku = CASE WHEN ?3 != '' THEN ?3 ELSE sku END
             WHERE id = ?4 AND user_id = ?5`
          )
          .bind(objectKey, permanentUrl, skuParam, historyId, email)
          .run();

        if (
          record.infographic_image_key &&
          record.infographic_image_key !== objectKey &&
          ctx?.waitUntil
        ) {
          ctx.waitUntil(bucket.delete(record.infographic_image_key).catch(() => {}));
        }
      }

      return Response.json({
        ok: true,
        historyId,
        slot,
        imageUrl: permanentUrl,
        objectKey,
      });
    }

    // 4C. 30-day cloud asset history drawer query & single-item deletion endpoint
    if (url.pathname === '/api/history' && (request.method === 'GET' || request.method === 'DELETE')) {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }
      const email = await getAuthenticatedEmail(request, env);
      if (!email) {
        return Response.json(
          { ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in to view your 30-day cloud history.' },
          { status: 401 }
        );
      }

      await ensureStudioHistoryTable(db);
      const bucket = getR2Bucket(env);

      if (request.method === 'DELETE') {
        const targetId = (url.searchParams.get('id') || '').trim();
        if (!targetId) {
          return Response.json({ ok: false, error: 'Missing history item id.' }, { status: 400 });
        }

        const existing = await db
          .prepare(
            `SELECT id, main_image_key, infographic_image_key
             FROM studio_history
             WHERE id = ?1 AND user_id = ?2`
          )
          .bind(targetId, email)
          .first();

        if (!existing) {
          return Response.json({ ok: false, error: 'History item not found.' }, { status: 404 });
        }

        const keys = [existing.main_image_key, existing.infographic_image_key].filter(Boolean);
        if (bucket && keys.length > 0) {
          await bucket.delete(keys).catch(() => {});
        }

        await db
          .prepare(`DELETE FROM studio_history WHERE id = ?1 AND user_id = ?2`)
          .bind(targetId, email)
          .run();

        return Response.json({ ok: true, deletedId: targetId });
      }

      if (ctx?.waitUntil) {
        ctx.waitUntil(purgeExpiredStudioAssets(db, bucket));
      }

      const now = Date.now();
      const rowsRes = await db
        .prepare(
          `SELECT id, sku, scene_preset, task_input, output_markdown, structured_json,
                  compliance_spec, main_image_key, main_image_url,
                  infographic_image_key, infographic_image_url,
                  credits_cost, created_at, expires_at
           FROM studio_history
           WHERE user_id = ?1 AND expires_at > ?2
           ORDER BY created_at DESC
           LIMIT 80`
        )
        .bind(email, now)
        .all();

      const items = (rowsRes?.results || []).map((row) => {
        let structured = null;
        try {
          structured = row.structured_json ? JSON.parse(row.structured_json) : null;
        } catch {
          structured = null;
        }
        const daysLeft = Math.max(
          1,
          Math.ceil(((row.expires_at || now) - now) / (24 * 60 * 60 * 1000))
        );
        return {
          id: row.id,
          sku: row.sku || '',
          scenePreset: row.scene_preset || 'amazon_white',
          taskInput: row.task_input || '',
          output: row.output_markdown || '',
          structured,
          complianceSpec: row.compliance_spec || '',
          mainImageUrl: row.main_image_url || null,
          infographicImageUrl: row.infographic_image_url || null,
          isPermanentMain: Boolean(row.main_image_key),
          isPermanentInfographic: Boolean(row.infographic_image_key),
          creditsCost: row.credits_cost || 20,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          daysLeft,
        };
      });

      return Response.json({
        ok: true,
        r2Ready: Boolean(bucket),
        retentionDays: HISTORY_RETENTION_DAYS,
        items,
      });
    }

    // 5. Core generation endpoint: atomic credit deduction + multi-provider failover + automatic refund on error
    if (url.pathname === '/api/generate' && request.method === 'POST') {
      if (!db) {
        return Response.json({ ok: false, error: 'Database service unavailable.' }, { status: 500 });
      }

      const email = await getAuthenticatedEmail(request, env);
      if (!email) {
        return Response.json(
          {
            ok: false,
            code: 'AUTH_REQUIRED',
            error: 'Please sign in with your email to claim your 40 free credits.',
          },
          { status: 401 }
        );
      }

      const body = await request.json().catch(() => ({}));
      const inputText = (body.input || '').trim();
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const scenePreset = typeof body.scenePreset === 'string' ? body.scenePreset : 'lifestyle_warm';
      const isBatch = Boolean(body.isBatch);
      const skuTag = typeof body.sku === 'string' ? body.sku.trim().slice(0, 40) : '';

      if (!inputText && !imageBase64) {
        return Response.json(
          { ok: false, error: 'Please upload a product photo or enter product details first.' },
          { status: 400 }
        );
      }
      if (inputText.length > 2000) {
        return Response.json(
          { ok: false, error: 'Text notes exceed 2,000 characters limit.' },
          { status: 400 }
        );
      }
      if (imageBase64 && (!imageBase64.startsWith('data:image/') || imageBase64.length > 4_500_000)) {
        return Response.json(
          { ok: false, error: 'Invalid image data or image size exceeds limit.' },
          { status: 400 }
        );
      }

      await db
        .prepare(
          `INSERT OR IGNORE INTO users (id, plan, monthly_credits, topup_credits)
           VALUES (?1, 'free_trial', ?2, 0)`
        )
        .bind(email, FREE_TRIAL_CREDITS)
        .run();

      if (isBatch) {
        const planRow = await db
          .prepare(`SELECT plan FROM users WHERE id = ?1`)
          .bind(email)
          .first();
        const userPlan = (planRow?.plan || 'free_trial').toLowerCase();
        if (userPlan !== 'pro' && userPlan !== 'scale') {
          return Response.json(
            {
              ok: false,
              code: 'PRO_REQUIRED',
              error:
                '10× Batch Studio Mode & Marketplace CSV Export require Pro Studio ($32/mo) or Scale.',
            },
            { status: 403 }
          );
        }
      }

      const creditCost = imageBase64 ? 20 : 10;

      const updateRes = await db
        .prepare(
          `UPDATE users
           SET topup_credits = CASE WHEN monthly_credits < ?2 THEN topup_credits - (?2 - monthly_credits) ELSE topup_credits END,
               monthly_credits = MAX(0, monthly_credits - ?2)
           WHERE id = ?1 AND (monthly_credits + topup_credits) >= ?2
           RETURNING monthly_credits, topup_credits, plan`
        )
        .bind(email, creditCost)
        .all();

      const deducted = updateRes.results?.[0];
      if (!deducted) {
        const cur = await db
          .prepare(`SELECT monthly_credits, topup_credits FROM users WHERE id = ?1`)
          .bind(email)
          .first();
        const remain = (cur?.monthly_credits || 0) + (cur?.topup_credits || 0);
        return Response.json(
          {
            ok: false,
            code: 'INSUFFICIENT_CREDITS',
            totalCredits: remain,
            requiredCredits: creditCost,
            error: `Requires ${creditCost} Credits (${remain} Credits remaining).`,
          },
          { status: 402 }
        );
      }

      const edgeNode = request.cf && request.cf.colo ? request.cf.colo : 'GLOBAL-EDGE';

      try {
        if (!env.LLM_API_KEY) {
          console.error('[Config Error] Missing LLM_API_KEY');
          throw new PublicStudioError('Listing generation service is temporarily unavailable.');
        }

        const baseUrl = (
          env.LLM_BASE_URL || 'https://api.openai.com/v1'
        ).replace(/\/+$/, '');

        let rawAiOutput = '';
        let rawImageUrl = null;
        let publicImageUrl = null;
        let modelProvider = '';

        if (imageBase64) {
          if (env.FAL_API_KEY || env.DASHSCOPE_API_KEY) {
            const [copyRes, imgRes] = await Promise.all([
              generateListingCopy(env, baseUrl, inputText, imageBase64),
              generateStudioPhoto(env, inputText, imageBase64, scenePreset),
            ]);
            rawAiOutput = copyRes.text;
            rawImageUrl = imgRes.imageUrl;
          } else {
            const copyRes = await generateListingCopy(env, baseUrl, inputText, imageBase64);
            rawAiOutput = copyRes.text;
            const subjectForStudio = extractProductSubject(
              copyRes.text,
              copyRes.visionDesc,
              inputText
            );
            const imgRes = await generateStudioPhoto(
              env,
              subjectForStudio,
              imageBase64,
              scenePreset
            );
            rawImageUrl = imgRes.imageUrl;
          }
          // Report unified studio engine identifier to client UI
          modelProvider = 'WorkflowAI PixelLock v3';
        } else {
          const copyRes = await generateListingCopy(env, baseUrl, inputText, '');
          rawAiOutput = copyRes.text;
          modelProvider = 'WorkflowAI SEO Engine';
        }

        if (rawImageUrl) {
          if (rawImageUrl.startsWith('https://')) {
            const mediaToken = await encryptMediaUrl(rawImageUrl, env);
            publicImageUrl = `${url.origin}/api/studio-image?id=${mediaToken}`;
          } else {
            publicImageUrl = rawImageUrl;
          }
        }

        const { cleanedText, replacedTerms } = sanitizeAmazonCopy(rawAiOutput);
        const structured = parseStructuredListing(cleanedText);

        const batchPrefix = isBatch ? `[Batch${skuTag ? `:${skuTag}` : ''}] ` : '';
        const logInputSummary = imageBase64
          ? `${batchPrefix}[Photo:${scenePreset}] ${inputText || 'Auto-detected from photo'}`
          : `${batchPrefix}${inputText}`;
        const logImageTag = rawImageUrl
          ? rawImageUrl.startsWith('data:')
            ? '[Embedded Studio Image]'
            : rawImageUrl
          : '';
        const logOutputSummary = logImageTag
          ? `[Studio Image]: ${logImageTag}\n\n${cleanedText}`
          : cleanedText;

        await db
          .prepare(
            `INSERT INTO task_logs (user_id, task_input, task_output, credits_cost)
             VALUES (?1, ?2, ?3, ?4)`
          )
          .bind(email, logInputSummary, logOutputSummary, creditCost)
          .run();

        await ensureStudioHistoryTable(db);
        const historyId = crypto.randomUUID();
        const createdAt = Date.now();
        const expiresAt = createdAt + HISTORY_RETENTION_MS;
        const initialHistoryMainUrl =
          publicImageUrl && publicImageUrl.startsWith('http') ? publicImageUrl : null;

        await db
          .prepare(
            `INSERT INTO studio_history (
               id, user_id, sku, scene_preset, task_input, output_markdown,
               structured_json, compliance_spec, main_image_key, main_image_url,
               infographic_image_key, infographic_image_url, credits_cost, created_at, expires_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, NULL, NULL, ?10, ?11, ?12)`
          )
          .bind(
            historyId,
            email,
            skuTag,
            scenePreset,
            inputText,
            cleanedText,
            JSON.stringify(structured),
            imageBase64 ? '2000×2000px Studio Render' : 'Copy-Only',
            initialHistoryMainUrl,
            creditCost,
            createdAt,
            expiresAt
          )
          .run();

        const bucket = getR2Bucket(env);
        if (bucket && ctx?.waitUntil) {
          if (rawImageUrl) {
            ctx.waitUntil(
              mirrorInitialRawImageToR2(db, bucket, url.origin, historyId, rawImageUrl, skuTag)
            );
          }
          ctx.waitUntil(purgeExpiredStudioAssets(db, bucket));
        }

        const latestUser = await db
          .prepare(`SELECT monthly_credits, topup_credits, plan FROM users WHERE id = ?1`)
          .bind(email)
          .first();
        const totalCredits =
          (latestUser?.monthly_credits ?? deducted.monthly_credits) +
          (latestUser?.topup_credits ?? deducted.topup_credits);

        return Response.json({
          ok: true,
          historyId,
          expiresAt,
          r2Ready: Boolean(bucket),
          edgeNode,
          modelProvider,
          output: cleanedText,
          structured,
          complianceNotes: replacedTerms,
          imageUrl: publicImageUrl,
          creditCost,
          totalCredits,
          plan: latestUser?.plan || deducted.plan,
        });
      } catch (err) {
        console.error('[Generate Task Refunded]', err?.internalLog || err);
        await db
          .prepare(`UPDATE users SET monthly_credits = monthly_credits + ?2 WHERE id = ?1`)
          .bind(email, creditCost)
          .run();

        const safeMessage = toSafeClientErrorMessage(err);
        return Response.json(
          {
            ok: false,
            error: `Service Busy (${creditCost} Credits Refunded): ${safeMessage}`,
          },
          { status: 502 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};