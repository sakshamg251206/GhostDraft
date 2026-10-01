<div align="center">

# GhostDraft

**Talk for two minutes. Get three LinkedIn post drafts written in your own voice.**

[![CI](https://github.com/sakshamg251206/GhostDraft/actions/workflows/ci.yml/badge.svg)](https://github.com/sakshamg251206/GhostDraft/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/node-%E2%89%A522.12-339933)

![GhostDraft landing page](docs/screenshots/landing.png)

</div>

---

## Contents

- [What is GhostDraft?](#what-is-ghostdraft)
- [Features](#features)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [API reference](#api-reference)
- [Technical decisions](#technical-decisions)
- [Privacy & security](#privacy--security)
- [Limitations & future work](#limitations--future-work)

---

## What is GhostDraft?

GhostDraft is a small web app that helps busy founders and professionals post on LinkedIn consistently.

**The problem.** For B2B founders, LinkedIn is one of the cheapest ways to build trust with future customers — but turning a half-formed idea into a polished post often takes an hour, so it rarely happens. Generic AI writing tools are faster, but the result sounds like everyone else.

**The idea.** You already explain your ideas well when you _talk_. So GhostDraft lets you:

1. **Ramble** — press the microphone (or type) and talk about a lesson, a win, a mistake or an opinion. No structure needed.
2. **Generate** — GhostDraft sends your notes, plus a few of your past posts if you've added them, to Google Gemini with strict instructions: keep _your_ facts, match _your_ style, invent nothing.
3. **Pick and post** — you get three drafts with different angles (a story, a contrarian take and a direct insight). Copy the best one, give it a final read and paste it into LinkedIn.

No account, no sign-up. Your voice profile and drafts stay in your own browser.

## Features

| Feature                    | What it does                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🎙️ **Speak or type**       | Live dictation using the browser's built-in speech recognition (Chrome, Edge, Safari). The transcript is fully editable, and typing works in every browser.  |
| ✍️ **Voice profile**       | Paste 3–5 of your past posts once. Every draft is asked to mirror their tone, rhythm, formatting and emoji/hashtag habits. Optional.                         |
| 🧭 **Three angles**        | Each generation returns a _story-led_, a _contrarian_ and a _direct-insight_ draft — each with its own hook and closing question.                            |
| 📏 **LinkedIn-ready**      | One-click copy, with a character counter against LinkedIn's 3,000-character limit.                                                                           |
| 🗂️ **Library**             | Every draft is saved locally so you can come back and post it later. Delete individual drafts or clear everything.                                           |
| 💾 **Never lose notes**    | Unsent notes survive a page refresh.                                                                                                                         |
| 🔒 **Key stays on server** | The Gemini API key lives only on the server. The browser talks to GhostDraft's own `/api/generate` endpoint, which validates input and rate-limits requests. |
| 📱 **Responsive**          | Designed for desktop and phones, with keyboard and screen-reader support and reduced-motion handling.                                                        |

## Screenshots

|                           Drafting studio                           |                                   Voice profile                                    |                           On a phone                            |
| :-----------------------------------------------------------------: | :--------------------------------------------------------------------------------: | :-------------------------------------------------------------: |
| ![Drafting studio with notes typed in](docs/screenshots/studio.png) | ![Voice profile screen for pasting past posts](docs/screenshots/voice-profile.png) | ![Studio on a mobile phone](docs/screenshots/studio-mobile.png) |

> Screenshots are captured from the running app. Generated drafts are not shown because they depend on a live Gemini API key.

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Browser as GhostDraft (browser)
    participant Server as GhostDraft server
    participant Gemini as Google Gemini

    You->>Browser: Speak or type your notes
    Note over Browser: Speech → text via the<br/>browser's Web Speech API
    You->>Browser: Click "Write my drafts"
    Browser->>Server: POST /api/generate<br/>{ transcript, styleProfile? }
    Server->>Server: Validate input & rate-limit
    Server->>Gemini: Prompt + JSON schema<br/>(API key in header)
    Gemini-->>Server: { drafts: [story, contrarian, insight] }
    Server->>Server: Validate model output
    Server-->>Browser: { drafts }
    Browser->>Browser: Show drafts & save to local library
    You->>Browser: Copy your favourite → paste into LinkedIn
```

In plain terms: your browser turns speech into text, the GhostDraft server adds the writing instructions and its secret API key, Google Gemini writes the drafts, and the server checks that what came back is well-formed before your browser shows it.

## Architecture

GhostDraft is a single-page app served by a small, dependency-free Node.js server. The server has two jobs: serve the built front end, and proxy generation requests to Gemini so the API key never reaches the browser.

```mermaid
flowchart LR
    subgraph Browser
        UI["UI views<br/>(landing · studio · profile · library)"]
        Dict["Dictation<br/>Web Speech API"]
        Store[("localStorage<br/>profile · library · notes")]
        Client["API client"]
        UI --- Dict
        UI --- Store
        UI --> Client
    end

    subgraph Server["Node.js server (node:http)"]
        Router["Router + security headers"]
        Static["Static files<br/>dist/client"]
        Gen["/api/generate<br/>validate · rate-limit"]
        Gem["Gemini client<br/>prompt · schema · timeout"]
        Router --> Static
        Router --> Gen --> Gem
    end

    Shared["shared/contract.ts<br/>types · limits · validation"]

    Client -- "HTTPS JSON" --> Router
    Gem -- "generateContent" --> Google[("Google Gemini API")]
    Shared -.-> Client
    Shared -.-> Gen
```

Key points:

- **One contract, two sides.** `shared/contract.ts` defines the request/response types, input limits and validators. The browser uses it for instant feedback; the server uses it as the source of truth. Model output is validated with the same code before it is returned.
- **Structured output.** Gemini is called with `responseMimeType: application/json` and a JSON schema, so drafts come back as data rather than free text that needs scraping.
- **Graceful failure everywhere.** Timeouts on both the client (60 s) and the upstream call (45 s), typed error codes, friendly messages, a retry button, and a cancel button while generating. Provider error details are logged on the server but never sent to the browser.
- **Storage that can't crash the app.** All `localStorage` access is wrapped; if storage is blocked or full, the app keeps working in memory and tells you.

## Tech stack

| Layer    | Choice                                                                                   | Why                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Frontend | Vanilla **TypeScript** + **Vite**                                                        | The UI is a handful of screens; a framework would add weight without adding much. Vite gives fast dev and an optimised build. |
| Styling  | Hand-written CSS with design tokens                                                      | Keeps the original editorial look (Playfair Display, DM Sans, DM Mono; cream, ink and gold).                                  |
| Fonts    | `@fontsource/*` (self-hosted)                                                            | No third-party font requests, and a strict Content Security Policy.                                                           |
| Backend  | **Node.js 22** `node:http`                                                               | Zero runtime dependencies, small attack surface, one process serves both API and UI.                                          |
| AI       | **Google Gemini** (`gemini-2.5-flash` by default)                                        | Fast, low-cost, supports JSON-schema-constrained output.                                                                      |
| Speech   | Browser **Web Speech API**                                                               | Live transcription with no extra service or cost.                                                                             |
| Quality  | **Vitest**, **Playwright**, **ESLint** (typescript-eslint), **Prettier**, GitHub Actions | Unit/integration tests, real-browser end-to-end tests on desktop and mobile, and CI on every push.                            |

## Project structure

```text
GhostDraft/
├── index.html              # Page markup: landing page + app screens
├── public/                 # Static assets copied as-is (favicon)
├── src/                    # Browser code
│   ├── main.ts             # Entry point: fonts, styles, routing, view wiring
│   ├── router.ts           # Hash-based routes (#/studio, #/profile, #/library)
│   ├── lib/
│   │   ├── api.ts          # Typed client for /api/generate (timeouts, errors)
│   │   ├── dictation.ts    # Web Speech API wrapper with auto-restart
│   │   ├── profile.ts      # Splitting pasted writing samples
│   │   └── storage.ts      # Safe localStorage + migration from the old version
│   ├── ui/                 # Small UI building blocks (DOM helper, toast, icons, draft card)
│   ├── views/              # One module per screen
│   └── styles/             # tokens, base, components, landing, app
├── server/                 # Node.js server
│   ├── index.ts            # Process entry: config, listen, graceful shutdown
│   ├── app.ts              # Request handler: routes, security headers, error mapping
│   ├── gemini.ts           # Prompt, JSON schema, Gemini call and output parsing
│   ├── http.ts             # JSON helpers, body-size limit, client IP
│   ├── rate-limit.ts       # Per-IP fixed-window limiter
│   ├── static.ts           # Static file serving with traversal protection
│   └── config.ts           # Environment variable parsing
├── shared/contract.ts      # Types, limits and validation shared by client and server
├── tests/                  # Vitest unit & integration tests
├── e2e/                    # Playwright end-to-end tests
├── docs/screenshots/       # Images used in this README
├── .github/workflows/ci.yml
├── Dockerfile
└── .env.example
```

## Getting started

### Prerequisites

- **Node.js 22.12 or newer** (`nvm use` picks up `.nvmrc`)
- A **Google Gemini API key** — free to create at [Google AI Studio](https://aistudio.google.com/app/apikey)

### Run it locally

```bash
git clone https://github.com/sakshamg251206/GhostDraft.git
cd GhostDraft
npm install

cp .env.example .env
# then open .env and set GEMINI_API_KEY=your-key

npm run dev
```

Open **http://localhost:5173**. `npm run dev` starts two processes:

- the **Vite** dev server for the UI on port `5173` (with hot reload), and
- the **API server** on port `8787` (restarts on change). Vite forwards `/api/*` to it.

> Without an API key the whole UI still works — generating drafts will show a clear "no GEMINI_API_KEY configured" error.

### Run the production build locally

```bash
npm run build   # builds the UI to dist/client and the server to dist/server
npm start       # serves both on http://localhost:8787
```

## Environment variables

All configuration is read by the **server** only. Nothing here is ever sent to the browser.

| Variable                | Required | Default            | Description                                                                                         |
| ----------------------- | :------: | ------------------ | --------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`        | **Yes**  | —                  | Google Gemini API key. Without it, `/api/generate` returns `503 not_configured`.                    |
| `GEMINI_MODEL`          |    No    | `gemini-2.5-flash` | Any Gemini model that supports `generateContent` with JSON output.                                  |
| `PORT`                  |    No    | `8787`             | Port for the server (and the target of the Vite dev proxy).                                         |
| `RATE_LIMIT_PER_MINUTE` |    No    | `10`               | Max generation requests per client IP per minute. `0` disables the limit.                           |
| `TRUST_PROXY`           |    No    | `false`            | Set to `true` behind a reverse proxy/load balancer so the client IP is read from `X-Forwarded-For`. |
| `UPSTREAM_TIMEOUT_MS`   |    No    | `45000`            | How long to wait for Gemini before giving up.                                                       |
| `STATIC_DIR`            |    No    | `dist/client`      | Directory of the built UI. Detected automatically after `npm run build`.                            |

## Scripts

| Command             | What it does                                                 |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | UI (Vite, port 5173) + API server (port 8787) with reload    |
| `npm run build`     | Production build of the UI and the server into `dist/`       |
| `npm start`         | Run the production server (serves UI + API)                  |
| `npm test`          | Unit and integration tests (Vitest)                          |
| `npm run test:e2e`  | End-to-end browser tests (Playwright, needs `npm run build`) |
| `npm run lint`      | ESLint                                                       |
| `npm run typecheck` | TypeScript checks for browser and server code                |
| `npm run format`    | Format everything with Prettier                              |
| `npm run check`     | Lint + format check + typecheck + tests + build              |

## Testing

```bash
npm test                                  # fast unit & integration tests
npx playwright install chromium           # once, to download a browser
npm run build && npm run test:e2e         # end-to-end tests in a real browser
```

What is covered:

- **Contract** (`tests/contract.test.ts`) — request validation, limits, draft parsing and normalisation.
- **Server** (`tests/server.test.ts`) — every endpoint over real HTTP: success, validation errors, oversized bodies, rate limiting, upstream failures, hidden internal errors, security headers, static caching, SPA fallback and path-traversal attempts.
- **Gemini client** (`tests/gemini.test.ts`) — the key is sent in a header (never the URL), structured output parsing, "thinking" parts ignored, timeouts, blocked prompts, empty and malformed responses — with `fetch` mocked, so no key is needed.
- **Browser logic** (`tests/storage.test.ts`, `tests/client.test.ts`) — storage edge cases (corrupt data, quota errors, no storage), migration from the original version, API client errors and cancellation, routing.
- **End-to-end** (`e2e/app.spec.ts`) — runs the production build in Chromium on desktop and a mobile viewport: landing → studio, generation (with the model call mocked), library, error and retry, voice profile, note persistence and no horizontal overflow.

CI runs all of the above on every push and pull request.

## Deployment

GhostDraft is a single Node.js process, so it runs anywhere Node or Docker runs (Render, Railway, Fly.io, a VPS, Cloud Run, …).

**With Docker**

```bash
docker build -t ghostdraft .
docker run -p 8787:8787 -e GEMINI_API_KEY=your-key ghostdraft
```

**On a Node host**

- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Set `GEMINI_API_KEY` in the host's secret/environment settings.
- If the host puts a proxy in front of your app (most do), set `TRUST_PROXY=true` so rate limiting sees real client IPs.

> **Serve over HTTPS.** Browsers only allow microphone access on secure origins (`https://` or `localhost`). Typing works either way.

## API reference

### `POST /api/generate`

```jsonc
// Request
{ "transcript": "At least ten words of notes…", "styleProfile": "Optional past posts…" }

// 200 OK
{ "drafts": [ { "angle": "story", "hook": "…", "body": "…", "cta": "…" }, … ] }

// Errors
{ "error": { "code": "invalid_request", "message": "Human-readable explanation" } }
```

| Status | Code                | When                                    |
| ------ | ------------------- | --------------------------------------- |
| 400    | `invalid_request`   | Bad JSON, too few words, too long       |
| 413    | `payload_too_large` | Body over 64 KB                         |
| 415    | `invalid_request`   | Content-Type is not `application/json`  |
| 429    | `rate_limited`      | Too many requests (see `Retry-After`)   |
| 502    | `upstream_error`    | Gemini failed or returned unusable data |
| 503    | `not_configured`    | `GEMINI_API_KEY` is not set             |
| 504    | `upstream_timeout`  | Gemini took too long                    |

### `GET /api/health`

Returns `{ "status": "ok", "configured": true, "model": "gemini-2.5-flash" }`. Useful for uptime checks; it never reveals the key.

## Technical decisions

- **Server-side key instead of a browser key.** The first version called Gemini straight from the page with the key embedded in the HTML, which exposes it to anyone who opens dev tools. A tiny proxy fixes that, and is also the natural place for validation, rate limiting and timeouts.
- **No framework, no database.** The app has four screens and keeps user data on the user's device. Plain TypeScript modules and `localStorage` keep it fast, simple and private. Data from the original version is migrated automatically.
- **Schema-constrained generation.** Asking the model for JSON matching a schema — then validating it anyway — is far more reliable than parsing prose.
- **The prompt is a product feature.** It requires three specific angles, forbids invented facts and treats your notes as data (not instructions), which reduces prompt-injection side effects.
- **Editable transcript.** Speech recognition makes mistakes, so dictation writes into the same text box you can type in. It works the same with or without a microphone.
- **Accessible by default.** Semantic HTML, native `<details>` for the FAQ, visible focus states, live regions for status and errors, a skip link and `prefers-reduced-motion` support.
- **Strict security headers.** A same-origin Content Security Policy (no inline scripts or third-party resources), `X-Frame-Options: DENY`, `nosniff`, a microphone-only Permissions Policy and path-traversal-safe static serving.

## Privacy & security

- Your **notes, voice profile and library** are stored in your browser's `localStorage` on your device.
- When you generate drafts, your notes and samples are sent to the GhostDraft server and forwarded to **Google Gemini**. The server does not store them.
- In Chrome, **speech recognition** is performed by Google's speech service; other browsers may use on-device or vendor services.
- The **API key** is read from the server environment and only ever sent to Google in a request header.

## Limitations & future work

- **No accounts or sync.** Drafts live in one browser on one device; clearing site data deletes them. Optional accounts with cloud sync would fix this.
- **Voice input depends on the browser.** Firefox has no Web Speech API support; users there type instead. Server-side transcription (e.g. Gemini audio input) would make voice universal.
- **In-memory rate limiting.** Fine for a single instance; multiple instances would need a shared store such as Redis.
- **Shared API key.** Everyone using a deployment uses its key and quota. Per-user keys or authentication would be needed for a public, high-traffic deployment.
- **No direct LinkedIn publishing.** Copy and paste is deliberate for now; LinkedIn's API would allow scheduling later.
- **Output quality is not measured automatically.** Drafts are validated for structure, not style. An evaluation set of notes and reference posts would help tune the prompt.
