# WorkflowAI Studio

**Edge-Native AI Product Photography, 2000×2000px Marketplace Compliance Engine & SEO Listing Studio**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-Edge_Runtime-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Cloudflare D1 & R2](https://img.shields.io/badge/Storage-D1_SQLite_%2B_R2_CDN-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/r2/)
[![React 19](https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=0f172a)](https://react.dev/)
[![TypeScript 7](https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981.svg)](./LICENSE)

WorkflowAI Studio transforms unedited handheld smartphone product photos into **complete, marketplace-compliant e-commerce listing packs** in ~15 seconds. With a single upload, sellers receive:

1. **Shot #1 — Calibrated `2000×2000px` Studio Main Image**: Pixel-locked product geometry and micro-typography on verified pure `RGB(255, 255, 255)` (`86%` golden frame fill) or editorial studio scenes.
2. **Shot #2 — Zero-API-Cost `2000×2000px` Feature Callout Infographic**: Client-side foreground cutout composited live onto 3 responsive merchandising layouts and 5 brand color palettes with instant copy editing.
3. **Policy-Sanitized SEO Listing Pack & Ready-to-Import CSVs**: Structured Amazon title, mobile ad headline, 5 benefit-driven bullet points, `<249`-byte UTF-8 backend search keywords, and permanent Cloudflare R2 `.jpg` URLs pre-mapped into **Amazon Seller Central (`main_image_url` + `other_image_url1`)** and **Shopify multi-image** CSV templates.

---

## Real Smartphone Photo Showcase (Unedited Input → 2000px Dual-Shot Pack)

All showcase assets below were produced directly by the pipeline from raw handheld smartphone photos across three challenging material classes:

| Material Challenge | Raw Smartphone Upload (`BEFORE`) | Shot #1: `2000×2000px` Pure `#FFFFFF` | Shot #2: `2000×2000px` Feature Infographic |
| :--- | :---: | :---: | :---: |
| **White-on-White Glossy Hardware**<br/>*(Fingers erased + 3D specular top rim preserved on `#FFFFFF`)* | <img src="./public/samples/earbuds-before.jpg" width="190" alt="Raw handheld earbuds case" /> | <img src="./public/samples/earbuds-white.jpg" width="190" alt="Calibrated 2000px white earbuds case" /> | <img src="./public/samples/earbuds-infographic.jpg" width="190" alt="Synthesized 2000px earbuds infographic" /> |
| **Floppy Stand-Up Spout Pouch**<br/>*(Pinching hand removed + upright posture + bilingual fine print intact)* | <img src="./public/samples/pouch-before.jpg" width="190" alt="Raw handheld goji pouch" /> | <img src="./public/samples/pouch-white.jpg" width="190" alt="Calibrated 2000px goji pouch" /> | <img src="./public/samples/pouch-infographic.jpg" width="190" alt="Synthesized 2000px goji pouch infographic" /> |
| **Brushed Metallic Tube & Sphere Cap**<br/>*(Curved diagonal typography, line-art & marbled cap locked)* | <img src="./public/samples/handcream-before.jpg" width="190" alt="Raw metallic hand cream tube" /> | <img src="./public/samples/handcream-white.jpg" width="190" alt="Calibrated 2000px hand cream tube" /> | <img src="./public/samples/handcream-infographic.jpg" width="190" alt="Synthesized 2000px hand cream infographic" /> |

---

## System Architecture

WorkflowAI Studio splits compute between a **zero-dependency browser Canvas Computer Vision pipeline** (eliminating server-side GPU/image-processing bottlenecks) and a **single-binary Cloudflare Edge Worker** backed by **D1 SQLite** and **R2 Object Storage**.

```mermaid
flowchart TB
  subgraph Client["Browser Client (React 19 + TypeScript 7 + HTML5 Canvas CV)"]
    UI["Workspace UI<br/>Single SKU · 10x Batch Queue · Free #audit"]
    Comp["Studio Compliance Engine (studioCompliance.ts)<br/>3x3 Sobel Rim Guard · 4px Distance Feather · 86% Fill 2000px"]
    Info["Zero-Cost Infographic Synthesizer (InfographicStudio.tsx)<br/>Auto Alpha Cutout · 3 Layouts · 5 Palettes · Live Editor"]
    Audit["Local Pixel Heatmap Auditor (P0ConversionKit.tsx)<br/>RGB(255,255,255) Perimeter & Off-White Halo Detector"]
    CSV["Marketplace CSV Exporter (cloudAssets.ts)<br/>Amazon Flat-File & Shopify Multi-Image CSVs"]
  end

  subgraph Edge["Cloudflare Global Edge (worker.js)"]
    Auth["Passwordless OTP & Stateless Auth<br/>HMAC-SHA256 Bearer Tokens + Disposable Domain Guard"]
    Ledger["Atomic Credit Ledger & Auto-Refund<br/>10/20 Credit Deduction + Automatic Rollback on Timeout"]
    Orchestrator["Multi-Tier AI Failover Router<br/>Exponential Jitter Backoff + Copy Policy Sanitizer"]
    Proxy["Media Security & R2 Permanent CDN<br/>AES-GCM Upstream Proxy + /cdn/studio/*.jpg Edge Cache"]
  end

  subgraph Storage["Edge Data & External Providers"]
    D1[("Cloudflare D1 (SQLite)<br/>users · auth_codes · task_logs · studio_history")]
    R2[("Cloudflare R2 Bucket<br/>30-Day 2000px JPEG Archive")]
    Resend["Resend API<br/>6-Digit Email OTP"]
    VisionLLM["OpenAI-Compatible Vision / Text LLM<br/>+ Workers AI LLaVA Fallback"]
    StudioImg["Commercial Product-Shot Providers<br/>Fal Bria · Multimodal Edit · Workers AI Flux Fallback"]
  end

  UI --> Auth
  UI --> Ledger
  Ledger --> Orchestrator
  Orchestrator --> VisionLLM
  Orchestrator --> StudioImg
  Auth --> Resend
  Auth --> D1
  Ledger --> D1
  Orchestrator --> Proxy
  Proxy --> Comp
  Comp --> Info
  Comp -->|"POST /api/assets/upload (Shot #1 2000px Blob)"| Proxy
  Info -->|"POST /api/assets/upload (Shot #2 2000px Blob)"| Proxy
  Proxy --> R2
  Proxy --> D1
  R2 -->|"Public GET/HEAD /cdn/studio/*.jpg"| CSV
```

### Dual-Shot Generation, Atomic Credit Ledger & R2 Archiving Sequence

```mermaid
sequenceDiagram
  autonumber
  actor Seller
  participant Browser as Browser Canvas Engine
  participant Worker as Cloudflare Worker
  participant D1 as Cloudflare D1 (SQLite)
  participant AI as Vision & Studio AI Tiers
  participant R2 as Cloudflare R2 CDN

  Seller->>Browser: Drop raw smartphone photo (auto-compressed <=1024px)
  Browser->>Worker: POST /api/generate (Bearer JWT + base64 photo + scenePreset)
  Worker->>D1: Atomic UPDATE users (deduct 20 credits: monthly first, then top-up)
  alt Upstream AI timeout or rate-limit exhaustion
    Worker->>AI: Parallel Vision Listing Copy + Pixel-Locked Studio Render
    AI-->>Worker: 429 / 5xx Error after backoff retries
    Worker->>D1: Automatic 100% credit refund + structured error log
    Worker-->>Browser: Clean retry status (0 credits lost)
  else Generation succeeds
    Worker->>AI: Parallel Vision Listing Copy + Pixel-Locked Studio Render
    AI-->>Worker: Raw studio render + 4-part listing markdown
    Worker->>Worker: Sanitize banned marketplace claims & parse structured JSON
    Worker->>D1: INSERT studio_history (30-day TTL) & async R2 raw fallback
    Worker-->>Browser: historyId + structured copy + AES-GCM proxied image URL
    Browser->>Browser: Calibrate Shot #1 (Sobel edge guard + #FFFFFF flood-fill + 2000px 86% fill)
    Browser->>Browser: Synthesize Shot #2 (foreground alpha cutout + 2000px callout infographic)
    par Upload permanent 2000px JPEGs
      Browser->>Worker: POST /api/assets/upload?slot=main (binary JPEG)
      Worker->>R2: PUT studio/YYYYMM/<token>-01-main.jpg (immutable cache)
      Browser->>Worker: POST /api/assets/upload?slot=infographic (binary JPEG)
      Worker->>R2: PUT studio/YYYYMM/<token>-02-infographic.jpg (immutable cache)
    end
    Worker->>D1: Sync permanent /cdn/studio/*.jpg URLs to studio_history
    Browser-->>Seller: Live #2 Infographic Editor + 1-Click Amazon & Shopify CSVs
  end
```

---

## Key Engineering Highlights

### 1. White-on-White Computer Vision Compliance Engine (`src/studioCompliance.ts`)
Amazon's automated main-image bot suppresses listings whose perimeter deviates from pure `RGB(255, 255, 255)` (e.g., `#FAFAFA` studio backdrops) or whose product occupies less than `85%` of the frame. Naive threshold flood-fills bleed across glossy specular highlights and chew jagged stair-steps into white products (such as earbuds cases or white ceramic mugs).
- **Adaptive Border-Median Floor & `3×3` Sobel Gradient Barrier**: Samples outer border luminance to set a dynamic flood floor and halts inward traversal wherever the Sobel gradient detects subtle 3D rim contours.
- **Connected-Component Central Subject Isolation**: Labels 4-connected foreground islands, scores each by area and center proximity, and automatically purges disconnected edge-clinging background remnants.
- **4-Pixel Distance-Transform Feathering & Highlight-Damped Unsharp Mask**: Replaces binary `0/1` masking with a quadratic spatial-and-tonal ramp across a `4px` BFS distance ring, followed by progressive two-step upscaling to `2000×2000px` (`86%` fill) and highlight-safe Laplacian sharpening.

### 2. Zero-API-Cost Shot #2 Infographic Synthesizer (`src/InfographicStudio.tsx`)
Instead of spending an additional generative image API call (and risking garbled AI text rendering inside infographics), Shot #2 is synthesized deterministically on a `2000×2000px` HTML5 Canvas in `<150ms`:
- **Automatic Foreground Alpha Cutout**: Detects white-background renders and extracts a clean transparent foreground silhouette with soft radial ground shadows so products blend seamlessly onto light or dark palettes.
- **3 Merchandising Templates & 5 Brand Palettes**: Instant live switching across `Split + 3 Benefit Cards`, `Pointer Leader Lines + Bento Grid`, and `2.2× Macro Detail Loupe` (with selectable Top / Center / Bottom focus targets) plus clause-safe copy wrapping.
- **Debounced Cloud Re-Sync**: Any live copy, layout, or palette edit automatically re-uploads the fresh `2000×2000px` JPEG binary to Cloudflare R2 and cleans up the superseded object key via `ctx.waitUntil()`.

### 3. Permanent R2 Media CDN, 30-Day History Drawer & Dual-Platform CSVs (`src/cloudAssets.ts`, `src/HistoryDrawer.tsx`, `src/BatchStudioPanel.tsx`)
- **Crawler-Compatible `.jpg` Edge CDN**: `/cdn/studio/YYYYMM/<128-bit-token>-01-main.jpg` serves permanent `image/jpeg` streams from Cloudflare R2 with zero egress fees, `ETag` / `304 Not Modified`, `HEAD` preflight support, and `Cache-Control: public, max-age=2592000, immutable`.
- **1-Click Marketplace Ingestion**: Exports UTF-8 BOM CSVs pre-populated with permanent `main_image_url` and `other_image_url1` columns for **Amazon Seller Central** flat files and multi-row `Handle` + HTML bullet templates for **Shopify Product Import**.
- **30-Day Cross-Device Cloud Archive**: Every generation is archived in D1 + R2 for 30 days with opportunistic `ctx.waitUntil()` TTL garbage collection and 0-credit re-editing from any device.

### 4. Atomic Dual-Bucket Credit Ledger & Multi-Provider Failover (`worker.js`)
- **Single-Statement Atomic SQL Deduction**: Consumes expiring `monthly_credits` first and spills over into non-expiring `topup_credits` in a single atomic SQLite `UPDATE ... WHERE (monthly_credits + topup_credits) >= ?2 RETURNING ...` query, automatically refunding 100% of credits on upstream failures.
- **Zero Heavy Dependencies**: Pure Web Crypto (`HMAC-SHA256` stateless auth tokens + `AES-GCM` upstream media URL encryption) and native React 19 + Tailwind CSS v4 (`~113 KB` gzipped production bundle).

---

## Repository Structure

```text
workflowai-studio/
├── worker.js                  # Cloudflare Worker: OTP Auth, Credit Ledger, AI Router, R2 CDN & History API
├── wrangler.toml              # Cloudflare Workers, Assets, Workers AI, D1 & R2 binding configuration
├── schema.sql                 # Cloudflare D1 SQLite schema (users, auth_codes, task_logs, studio_history)
├── .dev.vars.example          # Local secret environment variables template for `wrangler dev`
├── public/
│   └── samples/               # Real unedited smartphone inputs & 2000x2000px calibrated showcase outputs
└── src/
    ├── App.tsx                # Main studio workspace (Single SKU, Batch Queue, Free Audit & Auth modal)
    ├── studioCompliance.ts    # Client-side 2000x2000px RGB(255,255,255) Sobel CV compliance pipeline
    ├── InfographicStudio.tsx  # Zero-cost 2000x2000px Shot #2 feature infographic Canvas synthesizer
    ├── BatchStudioPanel.tsx   # Parallel 2-worker 10x SKU batch queue & bulk spec importer
    ├── HistoryDrawer.tsx      # 30-day cross-device cloud asset archive drawer
    ├── cloudAssets.ts         # Binary R2 uploader, history client & Amazon/Shopify CSV generators
    ├── P0ConversionKit.tsx    # Interactive Before/After 2.5x loupe slider & browser-local #audit heatmap
    ├── PricingSection.tsx     # Credit tier calculator & non-expiring booster pack UI
    └── ContentWidgets.tsx     # Zero-dependency GFM Markdown renderer & legal policy modals
```

---

## API Reference (`worker.js`)

| Method & Route | Auth | Description |
| :--- | :---: | :--- |
| `POST /api/auth/send-code` | Public | Validates email (blocks disposable domains), enforces 60s cooldown, sends 6-digit OTP via Resend |
| `POST /api/auth/verify-code` | Public | Verifies OTP (5-attempt brute-force lock), grants `40` trial credits on signup, issues 30d HMAC token |
| `GET /api/quota` | Bearer | Returns authenticated user's active plan tier and combined `monthly_credits + topup_credits` |
| `POST /api/generate` | Bearer | Deducts `20` (studio dual-shot) or `10` (copy-only) credits, runs AI pipeline, archives to `studio_history` |
| `POST /api/assets/upload` | Bearer | Streams calibrated `2000×2000px` `#1 Main` or `#2 Infographic` binary JPEG to R2 and updates history |
| `GET /api/history` | Bearer | Lists non-expired 30-day archived studio packs and triggers background TTL cleanup via `ctx.waitUntil` |
| `DELETE /api/history?id=...` | Bearer | Deletes a single archived history record and purges its associated R2 object keys |
| `GET / HEAD /cdn/studio/*` | Public | Immutable edge-cached `.jpg` media stream from Cloudflare R2 for marketplace CSV crawlers |

---

## Quick Start & Self-Hosting

### Prerequisites
- **Node.js** `20+` and **npm**
- A **Cloudflare** account (Workers Free or Paid plan with **D1** and **R2** enabled)
- An OpenAI-compatible Vision/Chat API key and a [Resend](https://resend.com/) API key for email OTP

### 1. Install Dependencies
```bash
npm install
```

### 2. Provision Cloudflare D1 & R2 Resources
```bash
# 1. Create D1 SQLite database and paste the returned database_id into wrangler.toml
npx wrangler d1 create workflowai-db
npx wrangler d1 execute workflowai-db --remote --file=./schema.sql

# 2. Create R2 bucket for permanent 2000px studio image hosting
npx wrangler r2 bucket create workflowai-studio-assets
```

### 3. Configure Secrets
For local development, copy `.dev.vars.example` to `.dev.vars` and fill in your keys:
```bash
cp .dev.vars.example .dev.vars
```
For production deployment, upload secrets securely to Cloudflare Workers:
```bash
npx wrangler secret put AUTH_SECRET
npx wrangler secret put LLM_API_KEY
npx wrangler secret put RESEND_API_KEY
# Optional commercial product-shot rendering providers:
npx wrangler secret put FAL_API_KEY
npx wrangler secret put DASHSCOPE_API_KEY
```

### 4. Local Development & Production Deploy
```bash
# Start Vite frontend dev server
npm run dev

# Build TypeScript + Vite bundle and deploy full-stack Worker + static assets
npm run build
npx wrangler deploy
```

---

## License

Released under the [MIT License](./LICENSE).
