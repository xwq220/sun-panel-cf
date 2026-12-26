# Sun-Panel CF

A complete, ready-to-deploy **Cloudflare Free-Tier native port** of [hslr-s/sun-panel](https://github.com/hslr-s/sun-panel), rewritten with **Hono + TypeScript + Cloudflare D1 + R2 + KV + Workers Static Assets**, plus native integration for [huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) (server probe adapter & Theme Store architecture).

## Architecture (Cloudflare Free Tier)

| Layer | Cloudflare Resource | Purpose |
| --- | --- | --- |
| Frontend SPA | **Workers Static Assets** (`dist/client`) | Vue 3 + Vite 6 + Tailwind CSS + Pinia |
| Backend API | **Cloudflare Workers + Hono** (`worker/index.ts`) | Sun-Panel REST API, OpenAPI v1, Probe & Theme Store |
| Database | **Cloudflare D1** (`DB`) | Users, groups, cards, configs, files, settings, themes |
| File Storage | **Cloudflare R2** (`BUCKET`) | Uploaded icons & wallpapers served at `/uploads/*` |
| Edge Cache & Sessions | **Cloudflare KV** (`KV`) | Session cache, custom CSS/JS (`/custom/*`), probe & theme cache |
| Optional Sync | **Cron Trigger** (`*/5 * * * *`) | Keeps CF-Server-Monitor probe snapshot warm |

## Quick Start & Deployment

### 1. Install Dependencies
```bash
npm install
```

### 2. Create Cloudflare Resources
```bash
# D1 database
npx wrangler d1 create sun-panel-db

# R2 bucket (for uploaded icons/wallpapers)
npx wrangler r2 bucket create sun-panel-assets

# KV namespace (for sessions, custom CSS/JS, probe & theme caches)
npx wrangler kv namespace create KV
```

Update `wrangler.jsonc` with the returned `database_id` (for D1) and `id` (for KV).

### 3. Apply D1 Migrations & Seed Data
```bash
# Local development
npm run db:init:local

# Production (remote D1)
npm run db:init:remote
```

Default seeded admin account:
- **Username**: `admin@sun.panel`
- **Password**: `12345678`

> Change this password immediately after first login under **Settings → API & Password**.

### 4. Configure Secrets
Copy `.dev.vars.example` to `.dev.vars` for local development, or set production secrets via Wrangler:

```bash
# Required: random 32+ char secret for HMAC-SHA256 JWT signing
npx wrangler secret put JWT_SECRET

# Optional: CF-Server-Monitor probe integration (can also be configured in UI Settings)
npx wrangler secret put CFSM_BASE_URL
npx wrangler secret put CFSM_APP_PASSWORD
# Optional alternative if not using X-App-Password
npx wrangler secret put CFSM_BEARER_TOKEN
```

### 5. Build & Deploy
```bash
# Typecheck + build frontend
npm run build

# Dry-run Worker bundle verification
npm run check:worker

# Deploy frontend + Worker to Cloudflare
npm run deploy
```

## Feature Coverage

### Faithfully Ported from `hslr-s/sun-panel`
- **Groups & Navigation Cards**: CRUD, sorting, private (`publicVisitHide`) groups, text/image icons, favicon URL helper, background accent color.
- **Internal / External URL Switching**: One-click `WAN` / `LAN` network mode toggle matching `url` vs `lanUrl`.
- **Open-in-Window Mode**: Supports new tab, current tab, and in-page iframe modal window.
- **Search Bar & Engines**: Multi-engine switcher (Google, Bing, GitHub, DuckDuckGo) stored per user in D1.
- **Drag-and-Drop Sorting**: Native HTML5 drag-and-drop card reordering in Edit Mode, persisted via `/api/panel/itemIcon/saveSort`.
- **Multi-Account & Guest Mode**: Admin user management (`/api/panel/users/*`) and configurable public guest account (`panel_public_user_id`).
- **Config Import / Export**: Full JSON export and merge/replace import (`/api/panel/config/export` & `/import`).
- **File Manager (R2)**: Upload images up to 10 MB to R2, list, copy `/uploads/...` URL, and delete.
- **Custom CSS / JS**: Stored in Cloudflare KV and served dynamically at `/custom/index.css` and `/custom/index.js`.
- **OpenAPI v1**: Token generation/rotation and `/openapi/v1/*` endpoints for automation.
- **Authentication**: Workers-compatible Web Crypto **PBKDF2-SHA256** (10,000 iterations, salted) + **HMAC-SHA256 JWT** + KV session invalidation on logout (no native bcrypt C bindings, well within the 10ms Free Tier CPU limit).

### Added: CF-Server-Monitor Probe Integration
- Adapter in `worker/lib/probeAdapter.ts` matching `huilang-me/CF-Server-Monitor`'s actual REST API:
  - `GET /api/servers` → `/api/probe/servers`
  - `GET /api/server?id=<uuid>` → `/api/probe/server/:id`
  - `GET /api/history/all?id=<uuid>&hours=<window>` → `/api/probe/history/:id`
- Supports both `X-App-Password` (recommended read-only access) and `Authorization: Bearer <jwt>`.
- Cached in Cloudflare KV (`PROBE_CACHE_TTL_SECONDS`, default `60s`) with optional 5-minute Cron refresh.
- Gracefully shows a setup guide when `CFSM_BASE_URL` is unconfigured.

### Added: Theme System & Theme Store
- Inspired by `CF-Server-Monitor`'s theme architecture (`huilang-me/CFSM-Theme-Store` `themes.json` manifest schema `{ schema: 1, themes: [...] }`).
- Includes 4 built-in themes using CSS custom properties: **Aurora Glass**, **Cloud Daylight**, **CF Obsidian**, and **Sakura Breeze**.
- Supports **live preview**, per-user switching, admin global theme assignment, and proxying/caching remote theme manifests from `THEME_STORE_URL` in Cloudflare KV.

### Intentionally Dropped / Limitations
- **Local Docker Socket Control**: Unavailable on Cloudflare Workers serverless edge. `/api/docker/*` returns a clean disabled stub directing users to the CF-Server-Monitor probe instead.
- **Server-Side Local Host Monitoring (`gopsutil`)**: Replaced by the CF-Server-Monitor remote probe adapter.
- **ProAuth License Check**: Removed; all features (including Custom CSS/JS) are unlocked.
- **Local Filesystem Uploads**: Replaced by Cloudflare R2 object storage.
