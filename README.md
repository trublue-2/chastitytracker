# Chastity Tracker

> Multi-user web application for tracking chastity device wear times, inspections, training goals, and device (KG) usage statistics.

![Version](https://img.shields.io/github/package-json/v/trublue-2/chastitytracker?label=version&color=blue)
![License](https://img.shields.io/badge/license-PolyForm_Noncommercial_1.0.0-orange)
![Node](https://img.shields.io/badge/node-26+-brightgreen)
![Next.js](https://img.shields.io/badge/Next.js-16-black)

> [!NOTE]
> **An alle, die den Tracker selbst hosten** 👋 — mir ist klar, dass inzwischen einige von euch das Projekt auf eigener Infrastruktur betreiben, und das freut mich wirklich. Nur: ich sehe fast nichts von euch — eine Instanz meldet beim Update-Check nur, dass es sie gibt, auf welcher Version sie läuft, woher ihr Image stammt und ein paar Zählwerte zur Nutzung — ohne Namen, Adressen oder Inhalte (abschaltbar, siehe [docs/update-check.md](docs/update-check.md)). Darum **gebt mir Feedback** und **meldet Probleme über die [Issues](../../issues) oder per Mail an info@chastitytracker.ch** — von einem Bug, den ich nicht kenne, erfahre ich sonst nie. Nur mit eurer Rückmeldung bleibt das Projekt lebendig. Danke, dass ihr dabei seid. — *trublue*
>
> ---
>
> **To everyone self-hosting the tracker** 👋 — I know some of you now run this on your own infrastructure, which makes me genuinely happy. But I barely see you — on its update check an instance only reports, anonymously, that it exists and on which version (you can turn that off, see [docs/update-check.md](docs/update-check.md)), nothing more. So please **share feedback** and **report problems via the [issues](../../issues) or by email to info@chastitytracker.ch** — a bug I don't know about never gets fixed. Your input is the only thing that keeps this project alive and moving. Thank you for being here. — *trublue*

> [!WARNING]
> **Feedback mit `noreply@…`-Adresse kann ich nicht beantworten.** Aus selbst gehosteten Instanzen kommen über das In-App-Feedback immer wieder Meldungen mit Fake-Adressen wie `noreply@noreply.org`. Eure Instanz kann ich nicht erreichen, die Adresse im Formular ist mein einziger Weg zurück zu euch. Wer eine Wegwerf-Adresse angibt, bekommt keine Rückfrage und keine Antwort, und der Bug bleibt liegen. **Wenn ich euch helfen soll, gebt eine echte Adresse an, eröffnet ein [Issue](../../issues) oder schreibt an info@chastitytracker.ch.** Ab v6.2.10 weist das Formular auf selbst gehosteten Instanzen solche Adressen ab (Details: [In-App Feedback](#in-app-feedback)).
>
> ---
>
> **I can't answer feedback sent with a `noreply@…` address.** Self-hosted instances keep sending in-app feedback with fake addresses like `noreply@noreply.org`. I have no way to reach your instance; the address in the form is my only way back to you. Leave a throwaway address and you get no follow-up question and no answer, and the bug stays where it is. **If you want my help, give a real address, open an [issue](../../issues) or write to info@chastitytracker.ch.** Since v6.2.10 the form rejects such addresses on self-hosted instances (details: [In-App Feedback](#in-app-feedback)).

<!-- screenshot -->

## Features

### User Features

- **Lock/unlock event logging** with timestamps, photos, notes, and device selection
- **Device (KG) management** — register multiple chastity belts with name, description, photo, and purchase price; automatic per-device wear statistics and cost-per-hour tracking
- **Cleaning openings** with configurable daily limits, per-opening max-minutes, and optional time windows **per weekday**. Once any window exists, a weekday none of them covers is a *closed* day — cleaning is forbidden all day, which is how you rule out a single day. Changing any of these applies **from that moment on**: the penalty log keeps judging a past opening by the rules that were in force when it happened
- **Photo upload** with EXIF metadata extraction and rotation correction
- **Real-time wear duration timer** and live countdown of remaining lock period
- **Personal statistics** — calendar heatmap, monthly overview, training-goal progress, per-device usage
- **Orgasm tracking** with type and sub-type selection via two dependent dropdowns (e.g. Orgasmus → Masturbation); the type/sub-type list is admin-customizable per user
- **Offline-first** — IndexedDB-cached dashboard and queued entry creation with background sync
- **Inbox** — every notification a user receives (inspection, lock & closure, orgasm, penalty, system) also lands in an in-app inbox, colour-coded by category, so nothing is lost when an email doesn't arrive. Read state is per message (opening the list is not enough), messages can be marked unread again, acknowledged all at once, or deleted; an open inspection links straight to the inspection form with the code pre-filled. The bell and the app icon carry the unread count. Notifications go out by mail, push and Telegram (a bot-based third channel, enabled per instance). Each channel carries a level the recipient sets for themselves — everything, important only, or off — and it applies to every notification reaching that person, including the ones about their wearers. How urgent a notification is comes from the notification itself, not from a per-event switch. Anything with a deadline still gets through: if none of the switched-on channels can reach the user, it goes to every channel that can (details: [docs/nachrichten-konzept.md](docs/nachrichten-konzept.md)). A user who blocks the Telegram bot is disconnected automatically, and the settings warn when no switched-on channel reaches them. The settings hold both halves of each channel in one place and in the same order — first whether it has a target at all (mail address, Telegram chat, push on this device), then how loud it may be. A channel that cannot deliver shows its level greyed out and says why, instead of promising something it cannot keep. Keyholders have an inbox of their own behind the same bell: notices about their wearers (auto-filed inspections, task results, late proofs)
- **Tasks** — assignments from the keyholder with any number of conditions (stay locked, wear a specific device or category) that must hold *continuously*, a start grace period, and a deadline. Proof photos can be required, each with its own due time and an optional order; the capture time comes from the photo's EXIF data, not from the upload. What is left to do is spelled out on the card ("still missing: …"), and when everything has held, the wearer reports the task done
- **His side of the penalty log** — the wearer sees the offenses recorded against him and can state his case on each one, until the judgment is passed. What he writes stands above the keyholder's verdict field, so she reads it before deciding; afterwards it stays as a quote. If the offense is punished while he is still writing, his text is not swallowed — the card stays and he is told that the offense has since been judged. Statements are switchable per wearer. Once a penalty is imposed, he reports it done; closing it stays with the keyholder
- **My rules** — a read-only page showing what the wearer is judged by: cleaning permissions and limits, automatic inspections, and which kinds of offense count for them at all
- **Password self-service** (change and reset via email)
- **Per-account timezone** — timestamps and day boundaries follow the timezone stored on the account, not the server's
- **Push notifications** (PWA web-push + native iOS/Android apps) for every notification (see Inbox); tapping a native push opens the relevant in-app page
- **Passkey login** (Face ID, Touch ID, Fingerprint, Windows Hello) alongside password
- **View Transitions** for smooth navigation between dashboard pages
- **Per-account language** (German and English) — the chosen locale is stored on the account (not just the browser) and drives the full UI **and every recipient-facing notification** (mail, push and Telegram, plus the password-reset email). A keyholder can set a sub's language from the sub-management page
- **Installable PWA** with splash screens, app shortcuts, and iOS/Android wrappers

### Admin Features

- **User management** — create, edit, delete, demo-user generation, password reset
- **Training goals** per user (daily / weekly / monthly minimum wear hours)
- **Inspection requests** with 5-digit verification codes and configurable deadlines. Only one inspection can be active per sub at a time — a keyholder, the AI keyholder (MCP), and the automatic scheduler can no longer stack overlapping requests
- **Two-stage inspection escalation** (opt-in, off by default) — a missed inspection first triggers a reminder notification, and, if still ignored, auto-marks itself as removed (a system-authored opening entry) so it lands in the penalty log instead of sitting "overdue" forever. Both stages are independently switchable per sub and fully reversible
- **AI-verification transparency** — when an automatic photo check can't confirm an inspection ("Fulfilled – Unverified"), the keyholder now sees *why* (missing code, wrong seal number, …) next to the status
- **Per-device inspection code** — the handwritten verification code can be switched off for a specific device. Requests for that device go out without a code, an inspection the sub records themselves then fulfils the open request, and the result reads "No code required" instead of "Unverified". A request that was *issued* with a code still needs it
- **Automatic inspections** — randomly scheduled across the day within a configurable wake window. Sleep window and the optional fixed trigger window can differ **per weekday**, and individual weekdays can be left out of the plan entirely. The inspection that follows a re-lock after a cleaning break is not affected by those rest days — it answers an action of the wearer, not a schedule. Concept: `docs/tagesfenster-konzept.md`
- **Lock requests** — request a user locks up by a deadline, optionally with a minimum wear duration
- **Lock periods (Sperrzeiten)** — enforced lock periods with automatic or manual end time; optional flag allowing cleaning openings during the period
- **Scheduled directives** — lock requests, lock periods, inspections, orgasm requirements, and tasks can be sent time-delayed or at a fixed time; the directive stays invisible to the sub until it fires, while the keyholder sees pending ones in a "Scheduled" section (admin overview + MCP `keyholder_dashboard.scheduledDirectives`) and can cancel them ahead of time
- **Orgasm requirements** — grant a time-boxed orgasm window for a user, optionally tied to a permitted opening and a required orgasm type
- **Customizable selection lists** — per user, edit the orgasm-type and opening-reason lists (add / rename / remove / reorder) under User → Settings. Orgasm sub-types use a `Main – Sub` convention (`/`, `|`, `-` are auto-normalized) that drives the two dependent dropdowns. The cleaning reason (`REINIGUNG`) is fixed and can only be renamed; the rest is free. Untouched, every user keeps the built-in defaults
- **Device requirements** — admin can require a specific KG for a lock request; wrong-device usage is flagged automatically
- **Tasks** — set an assignment with conditions, start grace, deadline, and any number of proof photos; hold time can run to a fixed end or count from the moment the conditions are met. Proofs handed in late are shown for a verdict instead of counting silently, a task can be withdrawn (and then deleted with its photos), and a task can be issued **as a penalty** for a recorded offense — task and verdict are written in one step, and fulfilling it closes the penalty by itself
- **Penalty tracking** — fourteen kinds of offense, all but the last derived live from the entries: unauthorized opening, inspection late / rejected / unanswered, cleaning limit exceeded, no re-lock after cleaning, wrong device, missed lock request, missed orgasm instruction, unauthorized orgasm, unfulfilled task, missed weight report (only where weight tracking is enabled), admin-password change during a lock period, plus offenses recorded by hand
- **Offense rules per sub** — which kinds of offense count for a given wearer is switchable; `unauthorized orgasm` additionally distinguishes "only during a lock period" from "always". A change applies from that moment on and never rewrites the past
- **Backfill a forgotten break or locked period** — when a log is recorded after the fact, a missed opening plus re-lock (*break*, inside a locked period) or a missed lock-in plus opening (*locked period*, inside an open phase or before the first entry) can be added in the past in one step; a single entry there would break the chain. Off by default; the operator enables it with `ALLOW_ENTRY_GAP=true` in `.env`. Keyholder forms under *Actions*, and `add_missed_break` / `add_missed_session` for the AI keyholder over MCP. Today's state is unchanged: no lock period is released, no request fulfilled, nobody notified
- **Record an offense by hand** — for anything the app cannot see (a broken agreement, rudeness). It is judged like any derived one
- **Unified Admin UI** — user-detail tabs share layout, width, and actions consistently across Overview / Actions / Entries / Inspections / Statistics / Log / Devices / Settings
- **Keyholder relationships** — a non-admin user can be assigned as keyholder for specific subs, gaining scoped access to their data, photos, and notifications — always active, independent of any flag. The optional `USE_ADMIN_RELATIONSHIPS` flag additionally restricts global admins to only their assigned users. Global admins additionally appear as implicit, read-only keyholders in a sub's keyholder list, so it is always clear who controls whom
- **Separate keyholder overview & user management** — the blue portal splits the **keyholder overview** (`/admin` — sub cards, status, directives, quick actions) from **user management** (`/admin/users` — create / edit / delete users, roles). The portal title is role-aware ("Keyholder portal" for non-admin keyholders, "Admin portal" for global admins)
- **"No own tracker" mode** — a pure keyholder can hide their own green tracker: no "My view" navigation and the green dashboard redirects to the keyholder overview. Purely UI and routing — **no data is deleted**, the switch is fully reversible, and settings / changelog stay reachable
- **Configurable start page** — after login, keyholders and admins land where they choose: the keyholder overview, the user-management page, or straight on a specific sub's detail page
- **User statistics overview** and inspection history with alarm filter

### Optional features (toggleable)

Off-by-default or flag-gated capabilities — enable/disable per instance via
environment variables. Everything above is on by default.

- **AI photo analysis** — reads handwritten inspection codes, detects the seal
  number, and (with per-device reference photos) recognizes which belt is shown.
  The admin chooses the provider in the app (Admin → Settings → Photo checking):
  Anthropic, OpenAI, Google Gemini, Mistral, any OpenAI-compatible service, or a
  fully local setup (Ollama VLM + CLIP embeddings) — with their own API key and a
  test on a sample photo. When photos go to an external provider, all users are
  told. The in-app setting overrides the environment variables below; without it,
  `ANTHROPIC_API_KEY` / `VERIFY_PROVIDER` apply as before. With no provider the app
  degrades gracefully (no suggestion, never a rejection). See
  [Local AI Instance](#local-ai-instance-optional).
- **Multi-category wear tracking** — beyond chastity belts, track wear sessions for
  other device categories via `WEAR_BEGIN` / `WEAR_END` events. Gated by
  `ENABLE_DEVICE_CATEGORIES` (default **on**; set `false` for KG-only behavior).
- **Sealed key-box code photo (Bildersafe)** — store a sealed photo of the key-box
  combination, once per lock. It stays hidden from the wearer for as long as the
  lock runs (even if the wearer is the instance admin) and is shown right after
  the opening is recorded; the keyholder can always see it. Opt-in via `ENABLE_BILDERSAFE`
  (default **off**).
- **Weight tracking** — weigh-ins with a photo of the scale (the configured
  vision provider reads the display and suggests the value), weighing windows per
  weekday, a target weight from wearer and keyholder, a history chart, and an
  optional release condition that ties the next orgasm to the weight trend. Available
  on every instance, but **off per sub by default:** the keyholder enables it per sub under User → Settings. Only then do the
  weigh-in form, the chart, the weighing windows and the "Weight report missed"
  rule show up anywhere, including in the wearer's own rule list. Concept:
  `docs/gewicht-konzept.md`, release condition: `docs/gewicht-freigabe-konzept.md`.
- **LockMeBox over Bluetooth** — pairs a LockMeBox running its factory firmware
  and locks/unlocks it from the phone (iOS app, or Chrome on Android, Chrome/Edge on desktop).
  Needs `BLE_BRIDGE_KEY`. **This is not a secret you generate yourself.** It is the
  AES-128 key the box firmware uses to decrypt commands, the same one the
  manufacturer's app uses. A random key (for example from `openssl rand -hex 16`)
  is accepted by the tracker but the box cannot read the commands and ignores them:
  status queries then work only by accident, and locking/unlocking fails with
  "the box did not answer". The key is not part of this repository and this
  project does not say how to obtain it. Without a key the feature stays off. The
  box accepts one Bluetooth connection at a time, so the manufacturer's app must
  be closed. Details: [docs/lockmebox.md](docs/lockmebox.md).
- **MCP keyholder interface** & **Heimdall physical box** — two larger opt-in
  integrations, documented under [Advanced integrations](#advanced-integrations).

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router, standalone output) |
| Language | TypeScript 5 |
| UI | React 19 + Tailwind CSS v4 |
| Auth | NextAuth.js v5 (Credentials + Passkey/WebAuthn, JWT strategy, bcrypt) |
| Database | Prisma 5 + SQLite |
| AI | Anthropic Claude SDK (inspection photo verification + seal detection) |
| Images | Sharp (processing) + Exifr (EXIF extraction) |
| Email | Nodemailer (SMTP) |
| Push | web-push (VAPID) + native APNs (Capacitor iOS) + FCM HTTP v1 (Capacitor Android) |
| Telegram | Bot API (webhook-based, optional third notification channel) |
| i18n | next-intl v4 |
| Mobile | Capacitor wrappers (iOS via TestFlight, Android via signed APK, see `ANDROID.md`) |
| Icons | Lucide React |
| Testing | Vitest (unit) |
| Runtime | Node.js 26 Alpine (Docker) |

## Architecture

> This section describes the **hosted deployment** at chastitytracker.ch (multi-instance with the self-service portal). For a **single-instance self-hosted setup**, see the [Self-Hosting](#self-hosting) section below — a simpler topology with one container per install.

The tracker runs as one container per user instance, orchestrated by a separate portal application behind Traefik:

```
Internet
   |
Traefik (TLS reverse proxy)
   |-- portal.chastitytracker.ch  -> tracker-portal container
   |-- chastitytracker.ch         -> marketing site (standalone container)
   |-- alice.trublue.ch           -> kg-alice (chastitytracker instance)
   +-- bob.chastitytracker.ch     -> kg-bob  (chastitytracker instance)
```

Each tracker instance is an independent container with its own SQLite database. The portal handles user registration, email verification, subdomain selection, and automated container deployment via the Docker API.

**Base domains:** `trublue.ch`, `chastitytracker.ch`, `chastity-tracker.com`

## Getting Started

### Prerequisites

- Node.js 26+
- npm 10+
- An SMTP server for email delivery (password reset, notifications)
- *Optional:* an Anthropic API key, or a local vision provider, for AI-powered inspection verification — without either, the app runs and simply skips the photo checks (see [Optional features](#optional-features-toggleable))

### Install

```bash
git clone <repository-url>
cd chastitytracker
npm install
```

### Environment

Create `.env.local`:

```env
NEXTAUTH_SECRET=<random-string>
NEXTAUTH_URL=http://localhost:3000
DATABASE_URL="file:./dev.db"

# SMTP
SMTP_HOST=<host>
SMTP_PORT=587
SMTP_USER=<user>
SMTP_PASS=<password>
SMTP_FROM=<from-address>

# Initial admin (created on first start if no admin exists)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=<password>
ADMIN_EMAIL=<email>
ADMIN_LOCALE=de          # de | en — UI and notification language of that account (default: de)

# AI verification — optional. The in-app setting (Admin → Settings → Photo checking) overrides this.
# Omit it and leave the in-app setting off to disable AI photo checks.
ANTHROPIC_API_KEY=<key>

# AI verification — local instead of cloud (optional; intimate photos stay on your infra).
# See docs/local-vision.md for the full local-AI-box setup.
# VERIFY_PROVIDER=local
# LOCAL_VISION_BASE_URL=http://<mac-tailscale-name>:11434/v1   # Ollama (VLM)
# LOCAL_VISION_MODEL=qwen2.5vl:7b
# Fast device recognition via CLIP embeddings (optional; needs clip-embed-service/ running):
# EMBED_BASE_URL=http://<mac-tailscale-name>:11435
# EMBED_MODEL=clip-ViT-L-14

# Push notifications (VAPID) — generate with:
#   node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log(c.getPublicKey('base64url'));console.log(c.getPrivateKey('base64url'))"
VAPID_PUBLIC_KEY=<generated-public-key>
VAPID_PRIVATE_KEY=<generated-private-key>
VAPID_SUBJECT=mailto:admin@yourdomain.com

# Telegram notifications (optional third channel, alongside email and push).
# Skipped silently when unset (like email without SMTP). One bot per instance.
# Setup: 1) create a bot via @BotFather -> token + bot name; 2) fill these in;
#        3) register the webhook once (the secret guards the endpoint):
#    curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-domain>/api/telegram/webhook&secret_token=<SECRET>"
TELEGRAM_BOT_TOKEN=<token>         # bot token from BotFather; without it no Telegram is sent
TELEGRAM_BOT_USERNAME=<botname>    # bot name without @ (for the t.me/<botname>?start=... deep link); without it users can't connect
TELEGRAM_WEBHOOK_SECRET=<random>   # required once the webhook is live; checked against the X-Telegram-Bot-Api-Secret-Token header

# Webhooks (optional, self-hosted only): every notification as JSON, e.g. to Home Assistant. See docs/webhook.md.
# WEBHOOK_URL=<url>                # instance-wide, all users; may point into your LAN
# WEBHOOK_LEVEL=important          # all | important (default) | off
# WEBHOOK_ALLOW_USER_URLS=true     # let each user set their own URL in the settings (default off)
# WEBHOOK_ALLOW_PRIVATE_URLS=true  # let those personal URLs point into your network (default off)
# WEBHOOK_SECRET=<random>          # optional: HMAC-SHA256 signature header on every request

# Passkey / WebAuthn (optional — defaults to localhost for dev)
WEBAUTHN_RP_ID=yourdomain.com
WEBAUTHN_RP_ORIGIN=https://yourdomain.com

# MCP keyholder interface (optional — virtual keyholder over the Model Context Protocol; see docs/mcp.md)
ENABLE_MCP=true                    # master switch; without it the /api/[transport] endpoint returns 404
MCP_USERNAME=<username>            # the single user whose data the MCP server exposes
MCP_TOKEN=<static-bearer-token>    # optional static bearer token (alternative to the OAuth 2.0 flow)
MCP_IMAGE_KEY=<user-id>            # optional: must equal the User.id of MCP_USERNAME, otherwise the MCP serves no photos (fail-closed)
MCP_IMAGE_MAX_PX=1400              # optional: longest edge photos are downscaled to for the MCP (default 1400, min 256)

# Vision tuning (optional; fewer/smaller images = faster, more/larger = more accurate)
VISION_MAX_IMAGE_PX=1024           # longest edge for code/seal checks (default 1024, min 256)
VISION_DEVICE_MAX_IMAGE_PX=768     # longest edge for device detection (default 768, min 256)
VISION_MAX_REFS_PER_DEVICE=2       # reference photos per device in the prompt (default 2, min 1)
VISION_MAX_TOTAL_REFS=6            # cap across all devices (default 6, min 1; exceeded if there are more devices, each needs its base photo)
BILDERSAFE_SHARPNESS_MIN=20        # local sharpness threshold (Laplacian variance) for the key-box code photo (default 20)

# Feature flags
ENABLE_DEVICE_CATEGORIES=false     # multi-category wear tracking (default on; false = KG only)
ENABLE_BILDERSAFE=true             # sealed key-box code photo (default off)
BLE_BRIDGE_KEY=<32 hex chars>      # LockMeBox: the box firmware's own AES key, NOT a random value (see "LockMeBox over Bluetooth")

# Optional integrations
PORTAL_SHARED_SECRET=<secret>      # JWT secret for the self-service portal's login flow
USE_ADMIN_RELATIONSHIPS=true       # enable n:m admin-user supervision
ALLOW_ENTRY_GAP=true               # allow keyholders (and the MCP tools add_missed_break / add_missed_session) to backfill a forgotten break or locked period in the past; off by default
DISABLE_FEEDBACK=true              # hide the in-app feedback button (disables upstream forwarding)
DISABLE_UPDATE_CENSUS=true         # opt out of the deployment and usage census (see docs/update-check.md)
UPSTREAM_CHANGELOG_URL=<url>       # override the changelog source (a self-set value also disables the census)
BUILD_DATE=<iso-date>              # optional: shown in footer; set at build time
```

### Database

```bash
# Apply migrations
npx prisma migrate deploy

# (Optional) Open database browser
DATABASE_URL="file:./dev.db" npx prisma studio
```

### Run

```bash
npm run dev
```

The app starts at `http://localhost:3000`. Default port is 3000 — override with `PORT=<port>`.

## Docker

### Build

```bash
docker build \
  --build-arg BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
  -t kg-tracker .
```

### Run

```bash
docker run -d \
  --name kg-tracker \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  --env-file .env \
  kg-tracker
```

The container starts as `root` to fix volume ownership, then drops to `www-data` via `su-exec`. Uses a multi-stage build (Node.js 26 Alpine) with standalone Next.js output. The `/app/data` volume persists the SQLite database and uploaded photos.

At startup, the entrypoint script automatically runs Prisma migrations and creates the initial admin user (if none exists). See the [Self-Hosting](#self-hosting) section below for a sample `docker-compose.yml` and a complete `.env` template.

### Pre-built images

Published to `ghcr.io/trublue-2/chastitytracker` on three rolling channels, `:feature` → `:portal` → `:latest`:

| Tag | Purpose |
| --- | --- |
| `:latest` | Official release. Only moved by an explicit promotion — **use this one** |
| `:portal` | Every build from `main`. Not release-gated |
| `:feature` | Feature branches and pre-release builds |

Immutable tags are also published for the current build: `v<version>` (from `main` only) and `sha-<commit>`. Pin one of those if you need a fixed target — but note the removal below.

> **Older image versions were removed from the registry on 2026-07-29.** Everything published before that date is gone, including all `v3.x` and earlier `v4.x` version tags — they contained files that have since been removed from the repository. If you pinned a specific version tag, switch to `:latest`; a pull of a removed tag will fail. Running containers are unaffected until their next pull.

## Self-Hosting

You are free to run the tracker on your own server for **any noncommercial purpose** — personal use, hobby projects, non-profit communities, and the like — under the terms of the [PolyForm Noncommercial License 1.0.0](./LICENSE.md). Commercial use (e.g. running it as a paid service for others) is not covered by this license.

The core dependencies (Node, SMTP, Anthropic API key, VAPID keys) are already listed under [Prerequisites](#prerequisites) — the infrastructure pieces a production deployment adds on top are:

- A public domain with TLS (Let's Encrypt or your own certificate)
- A reverse proxy with TLS termination — e.g. [Traefik](https://traefik.io/), Caddy, or nginx
- Persistent storage for the `/app/data` volume (SQLite database + uploaded photos)

Minimal production deployment:

1. Point a domain / subdomain (e.g. `tracker.example.com`) at your server.
2. Set up your reverse proxy with HTTPS and route to port `3000` of the container.
3. Create a production `.env` file (see below) alongside the `docker-compose.yml`.
4. `docker compose up -d --build`.
5. Back up the `kg-data` volume regularly — it holds the entire SQLite database and all uploads.

### Sample `docker-compose.yml`

The repository already ships a basic `docker-compose.yml`. Below is an example expanded with a Traefik-style reverse proxy label set — adapt to your own proxy (Caddy, nginx, etc.):

```yaml
services:
  kg-tracker:
    build: .
    # Or use a pre-built image:
    # image: ghcr.io/<your-org>/kg-tracker:latest
    container_name: kg-tracker
    init: true
    restart: unless-stopped
    env_file:
      - .env                       # see "Sample .env" below
    volumes:
      - kg-data:/app/data          # SQLite DB + uploads (persistent)
    # If you terminate TLS inside Docker with Traefik:
    # (requires a 'letsencrypt' certresolver + 'websecure' entrypoint in your Traefik config)
    # labels:
    #   - "traefik.enable=true"
    #   - "traefik.http.routers.kg-tracker.rule=Host(`tracker.example.com`)"
    #   - "traefik.http.routers.kg-tracker.entrypoints=websecure"
    #   - "traefik.http.routers.kg-tracker.tls.certresolver=letsencrypt"
    #   - "traefik.http.services.kg-tracker.loadbalancer.server.port=3000"
    # networks:
    #   - traefik-public

    # If you terminate TLS upstream (system nginx, Caddy, Cloudflare Tunnel, …):
    ports:
      - "127.0.0.1:3000:3000"

volumes:
  kg-data:

# networks:
#   traefik-public:
#     external: true
```

### Sample `.env`

Create a `.env` next to `docker-compose.yml` (add it to `.gitignore`, never commit):

```env
# --- Required ---
NEXTAUTH_SECRET=<generate with: openssl rand -base64 48>
NEXTAUTH_URL=https://tracker.example.com

# SMTP for password reset + notifications
SMTP_HOST=smtp.example.com
SMTP_PORT=587
# Leave SMTP_USER/SMTP_PASS unset for an IP-authorised relay (no AUTH is attempted then)
SMTP_USER=<smtp-user>
SMTP_PASS=<smtp-password>
SMTP_FROM="KG Tracker <no-reply@example.com>"

# Initial admin (only used on first container start if no admin exists).
# NOTE: If you omit ADMIN_PASSWORD, a strong RANDOM password is generated and printed ONCE in the
# startup logs — note it and change it after the first login. Set your own to avoid that.
ADMIN_USERNAME=admin
ADMIN_PASSWORD=<strong-password>
ADMIN_EMAIL=admin@example.com
ADMIN_LOCALE=de          # de | en — UI and notification language of that account (default: de)

# Passkey / WebAuthn — must match your public domain
WEBAUTHN_RP_ID=tracker.example.com
WEBAUTHN_RP_ORIGIN=https://tracker.example.com

# --- Strongly recommended ---
# AI inspection verification (Claude Vision). Omit to disable AI features.
ANTHROPIC_API_KEY=<key>

# Local AI instead of the cloud (optional). Routes vision to your own Mac box over
# Tailscale — intimate photos never leave your infrastructure. Full setup:
# docs/local-vision.md. Set per instance:
# VERIFY_PROVIDER=local
# LOCAL_VISION_BASE_URL=http://<mac-tailscale-name>:11434/v1   # Ollama (VLM: code/seal/device-check)
# LOCAL_VISION_MODEL=qwen2.5vl:7b
# EMBED_BASE_URL=http://<mac-tailscale-name>:11435            # CLIP service: fast device recognition
# EMBED_MODEL=clip-ViT-L-14

# Web-push (VAPID). Generate once with:
#   node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log(c.getPublicKey('base64url'));console.log(c.getPrivateKey('base64url'))"
VAPID_PUBLIC_KEY=<generated-public-key>
VAPID_PRIVATE_KEY=<generated-private-key>
VAPID_SUBJECT=mailto:admin@example.com

# Native push for the Capacitor iOS and Android apps (optional — only for the native app builds; the
# PWA uses VAPID above). Without these the app falls back to no native push (web push still works).
# iOS (APNs):
# APNS_KEY_CONTENT=<.p8 key file content>   # or APNS_KEY_PATH=/app/data/apns.p8
# APNS_KEY_ID=<key id>
# APNS_TEAM_ID=<team id>
# APNS_BUNDLE_ID=ch.chastitytracker.app
# APNS_SANDBOX=true                          # Xcode/dev builds → sandbox; unset for TestFlight/App Store
# Android (FCM HTTP v1) — only for an APK you build yourself against your own Firebase project
# (the official APK's push project is not shared), see ANDROID.md:
# FCM_SERVICE_ACCOUNT_PATH=/app/data/fcm.json  # or FCM_SERVICE_ACCOUNT_JSON=<file content>
# Android passkeys (/.well-known/assetlinks.json) — fingerprint(s) of the APK's signing cert:
# ANDROID_CERT_SHA256=AA:BB:...                # comma-separated; empty list without it
# ANDROID_PACKAGE=ch.chastitytracker.app      # only for a different package name

# Telegram (optional third notification channel, alongside email + push). One bot per instance;
# skipped silently when unset. Setup: create a bot via @BotFather, then register the webhook once:
#   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://tracker.example.com/api/telegram/webhook&secret_token=<SECRET>"
# TELEGRAM_BOT_TOKEN=<token>          # bot token from BotFather; without it no Telegram is sent
# TELEGRAM_BOT_USERNAME=<botname>     # bot name without @ (for the t.me/<botname>?start=... connect link)
# TELEGRAM_WEBHOOK_SECRET=<random>    # required once the webhook is live; checked against the request header

# Webhooks (optional): every notification as JSON, e.g. to Home Assistant — see docs/webhook.md
# WEBHOOK_URL=http://homeassistant.local:8123/api/webhook/<id>   # instance-wide, all users
# WEBHOOK_LEVEL=important             # all | important (default) | off
# WEBHOOK_ALLOW_USER_URLS=true        # personal URL per user in the settings (default off)
# WEBHOOK_ALLOW_PRIVATE_URLS=true     # personal URLs may point into your LAN (default off)
# WEBHOOK_SECRET=<random>             # optional request signature

# --- Optional ---
# USE_ADMIN_RELATIONSHIPS=true      # enable n:m admin↔user supervision
# ALLOW_ENTRY_GAP=true              # let keyholders backfill a forgotten break or locked period in the past; off by default
# ENABLE_BILDERSAFE=true            # enable the sealed key-box code photo feature (default off)
# DISABLE_FEEDBACK=true             # hide the in-app feedback button entirely
# FEEDBACK_UPSTREAM_URL=<url>       # send in-app feedback to your own inbox instead of the project portal
# DISABLE_UPDATE_CENSUS=true        # opt out of the deployment and usage census (see docs/update-check.md)
# UPSTREAM_CHANGELOG_URL=<url>      # override the changelog source (a self-set value also disables the census)
```

### Local AI Instance (optional)

By default the tracker sends inspection photos to the **Anthropic API** (Claude Vision) for
code/seal reading and device recognition. You can instead run the vision models **on your own
hardware** — so intimate photos never leave your infrastructure, and explicit photos aren't
subject to a cloud provider's content policy.

The local AI lives on a single **Mac box** (Apple Silicon / Metal) and serves all tracker
instances over **Tailscale** (no router ports exposed). Two independent services:

```
                                     ┌─ Ollama (:11434)  qwen2.5vl    → VLM: code / seal / device-check
[tracker container]  ──Tailscale──→  │
   VERIFY_PROVIDER=local             └─ CLIP   (:11435)  clip-ViT-L-14 → embeddings: fast device recognition
   LOCAL_VISION_BASE_URL=…:11434/v1
   EMBED_BASE_URL=…:11435
```

- **Ollama** runs the VLM (`VERIFY_PROVIDER=local`, `LOCAL_VISION_BASE_URL`). Drop-in for the
  Anthropic API across all vision tasks.
- **CLIP embedding service** ([`clip-embed-service/`](clip-embed-service/), `EMBED_BASE_URL`)
  makes device recognition near-instant: each reference photo becomes a vector once, and a new
  photo is matched to the nearest device by cosine similarity (ms vs. seconds of VLM inference).

Both are optional and independent. If a service is unreachable the tracker degrades gracefully —
no suggestion / "not verified", **never a rejection or a failed submission**. Full step-by-step
setup (Mac install, Tailscale, launchd, env reference, benchmark): **[`docs/local-vision.md`](docs/local-vision.md)**.

Because a silent outage would otherwise only show up as inspections quietly going unverified, the
tracker pings the configured local backends periodically and logs the result under `[health]`:

```env
# HEALTHCHECK_INTERVAL_MIN=5      # probe interval in minutes (default 5)
# HEALTHCHECK_ALERT_EMAIL=<email> # also email on outage (unset = log only). With several instances
#                                 #   on the same AI box, set this on ONE of them — otherwise every
#                                 #   instance mails you about the same outage
# HEALTHCHECK_VISION=false        # skip the vision probe (default: on when vision is local)
# HEALTHCHECK_EMBED=false         # skip the embedding probe (default: on when EMBED_BASE_URL is set)
# HEALTHCHECK_TIMEOUT_MS=20000    # timeout per probe (default 20s)
```

### In-App Feedback

By default the tracker shows a feedback button in the header that lets users
send bug reports, ideas, or thanks to the project maintainer. Submissions are
POSTed to `https://portal.chastitytracker.ch/api/app-feedback` (override with
`FEEDBACK_UPSTREAM_URL` to send them to your own inbox) — only the message text,
the contact email you type, page path, app version, platform, and locale
are transmitted. Username, IP, and any user identifier stay on your server.

The form shows users exactly what gets shared before they submit.

The contact email is required (see the warning at the top). On a self-hosted
instance that sends to the project portal (no `PORTAL_SHARED_SECRET`, no
`FEEDBACK_UPSTREAM_URL`), the form also shows a notice with a link to the GitHub
issues and rejects `noreply@…`, `no-reply@…`, `donotreply@…` and reserved test
domains such as `example.com`.

If you'd prefer to disable this entirely (no button, no forwarding):

```env
DISABLE_FEEDBACK=true
```

`BUILD_DATE` is a build-time variable (baked in at image build, not read from `.env`) — see the `--build-arg` in the [Docker Build](#build) section.

**Do not** include `DATABASE_URL` in `.env` — the Docker entrypoint hard-sets it to `file:/app/data/prod.db` inside the volume. Overriding it is a good way to lose data.

> **Don't want to self-host?**
> A hosted version is available at [chastitytracker.ch](https://chastitytracker.ch) — a hobby-run, no-fee portal that registers your account and automatically provisions a tracker instance on a shared server. No SLA. Good fit for users who don't want to run their own server. See the website for details and terms.

## Advanced integrations

Optional, opt-in integrations are documented separately. All are off by
default and not required for a standard install:

- **[Webhooks](docs/webhook.md)** — send every notification as JSON to a URL, e.g.
  a Home Assistant webhook trigger. Instance-wide (`WEBHOOK_URL`) and, if enabled,
  one URL per user. Stable event names, optional HMAC signature. Self-hosted only.

- **[MCP Keyholder Interface](docs/mcp.md)** — expose an instance as a *virtual
  keyholder* over the Model Context Protocol so an AI client can read the tracker
  state and issue keyholder directives. Covers enabling (`ENABLE_MCP`,
  `MCP_USERNAME`, `MCP_TOKEN`), the OAuth 2.0 flow, the available tools (V2 reads
  + directive writes; the legacy V1 reads and their `ENABLE_LEGACY_MCP` flag were
  removed in v4.50.37), and the data model.
  For the domain model the agent reasons over, see
  [`docs/mcp-keyholder-guide.md`](docs/mcp-keyholder-guide.md).
- **[Heimdall Box Integration](docs/heimdall-box.md)** — connect a physical
  electronic key box that *physically enforces* lock periods (`hardwareEnforced`).
  Covers the Heimdall-server bridge, the integration endpoints, `HEIMDALL_SYNC_SECRET`,
  the command/status lifecycle, and current limitations.
- **[Der Riegel entscheidet](docs/riegel-konzept.md)** — optional per wearer: a
  `VERSCHLUSS` entry becomes the *call* to close the box, and only the bolt report
  makes it count. Covers the decisions, the two chokepoints it hangs on, and the
  keyholder's switch (which doubles as the way out of a dead box).
- **[Tagesspezifische Fenster](docs/tagesfenster-konzept.md)** — cleaning windows and
  automatic-inspection windows can differ per weekday. Covers why a weekday without a
  cleaning window is a *closed* day, why the inspection planner stayed untouched, and
  what a rest day does not switch off.

## Project Structure

```
src/
  app/
    api/                    # REST API routes
      admin/                # User management, training goals, inspections, lock requests
      auth/                 # Password reset + passkey registration/authentication
      entries/              # Lock/unlock/inspection/orgasm/wear CRUD
      devices/              # Device (KG) CRUD + reference photos
      categories/           # Device categories (multi-category wear tracking)
      bildersafe/           # Seal a key-box code photo onto the active lock
      messages/             # In-app inbox (list, read state, delete)
      tasks/                # Wearer side of tasks: self-report + proof submission
      upload/               # Photo upload
      uploads/              # Auth-protected photo serving
      verify-kontrolle/     # AI inspection verification
      detect-seal/          # AI seal-number detection
      detect-device/        # AI device recognition
      push/                 # Push notification subscription
    dashboard/              # User-facing pages (entries, devices, stats, tasks, inbox, rules, settings)
    admin/                  # Admin pages with shared user-detail layout
    entries/                # Shared entry-form cores (used by both user and admin)
    components/             # Shared React components
    hooks/                  # Custom hooks (photo upload, entries cache, offline queue,
                            #               useTick, useEntrySubmit, etc.)
  lib/
    auth.ts                 # NextAuth configuration
    prisma.ts               # Prisma client singleton
    constants.ts            # Validation constants, enums, shared payload validator
    queries.ts              # Shared server queries (getIsLocked, getUserDeviceOptions,
                            #   validateDeviceOwnership, getActiveVorgabe)
    kontrollen.ts           # Inspection row pipeline (shared by admin list views)
    utils.ts                # Duration formatting, wear-pair calculation
    mail.ts                 # Nodemailer wrapper
    notify.ts               # Notification dispatch (inbox entry + mail/push/Telegram per level)
    deliveryChannels.ts     # Which channels deliver: recipient levels, deadline fallback
    telegram.ts             # Telegram bot: send, connect link, blocked-bot detection
    authGuards.ts           # API route auth helpers
    webauthn.ts             # WebAuthn/Passkey configuration and token store
    haptics.ts              # Vibration API helpers (Android)
    idb.ts                  # IndexedDB helpers (offline cache + queue)
  i18n/
    request.ts              # next-intl request configuration
  proxy.ts                  # Route protection (replaces middleware.ts in Next.js 16)
prisma/
  schema.prisma             # Database schema
  migrations/               # Migration history
messages/
  de.json                   # German translations
  en.json                   # English translations
data/
  uploads/                  # User-uploaded photos (volume mount)
  logs/                     # Access logs
```

## API Reference

### Entries

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/entries` | List entries for current user |
| `POST` | `/api/entries` | Create entry (lock, unlock, inspection, orgasm) |
| `PATCH` | `/api/entries/[id]` | Update entry |
| `DELETE` | `/api/entries/[id]` | Delete entry (keyholder/admin; the wearer only withdraws a lock call still waiting for the bolt) |
| `POST` | `/api/admin/entries` | Admin: create entry for another user |

### Devices

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/devices` | List current user's devices (or `?userId=` for admin) |
| `POST` | `/api/devices` | Create device |
| `PATCH` | `/api/devices/[id]` | Update device (name, description, photo, price, archivedAt) |
| `DELETE` | `/api/devices/[id]` | Delete device (only if no entries reference it) |
| `GET/POST` | `/api/devices/[id]/references` | List / add reference photos used for automatic device recognition |
| `DELETE` | `/api/devices/[id]/references/[refId]` | Remove a reference photo |
| `POST` | `/api/devices/[id]/references/import-recent` | Seed reference photos from the device's recent entry photos |

### Device Categories

Multi-category wear tracking (`ENABLE_DEVICE_CATEGORIES`, default on).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET/POST` | `/api/categories` | List / create device categories |
| `PATCH/DELETE` | `/api/categories/[id]` | Update / delete a category |

### Photos

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/upload` | Upload photo (extension whitelist + magic-byte check, 10 MB limit) |
| `GET` | `/api/uploads/[...path]` | Serve photo (auth-protected; sealed key-box photos stay locked to the wearer until an opening is recorded) |
| `POST` | `/api/detect-seal` | Detect seal-number presence in photo |
| `POST` | `/api/detect-device` | Identify which registered device is shown in a photo |
| `POST` | `/api/bildersafe/seal` | Seal a key-box code photo onto the active lock (Bildersafe) |

### Inspections

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/verify-kontrolle` | AI verification of handwritten code in photo |
| `POST` | `/api/admin/kontrolle` | Request inspection (sends 5-digit code via email) |
| `GET` | `/api/admin/kontrollen` | List all inspections (admin) |
| `PATCH` | `/api/admin/kontrollen/[id]` | Withdraw or manually verify inspection (admin) |
| `GET` | `/api/admin/inspection-targets` | Targets an inspection can currently be requested for (`?userId=`) |

### Lock Requests & Sperrzeiten

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/admin/verschluss-anforderung` | Create lock request or lock period (admin). Supports `minDurationHours` (min wear), `deviceId` (required device), `cleaningAllowed` (allow cleaning openings) |
| `PATCH` | `/api/admin/verschluss-anforderung/[id]` | Withdraw a lock request or period (admin) |
| `POST` | `/api/admin/orgasmus-anforderung` | Create an orgasm requirement / window for a user (admin) |
| `PATCH` | `/api/admin/orgasmus-anforderung/[id]` | Withdraw an orgasm requirement (admin) |

### Tasks

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/admin/tasks` | Create a task (conditions, deadline, proofs; optionally as a penalty for an offense) |
| `PATCH/DELETE` | `/api/admin/tasks/[id]` | Edit or withdraw a task / delete a withdrawn one with its proof photos |
| `PATCH` | `/api/admin/tasks/proofs/[id]` | Accept or reject a submitted proof |
| `PATCH` | `/api/tasks/[id]` | Wearer reports the task done |
| `PATCH` | `/api/tasks/proofs/[id]` | Wearer submits a proof photo |

### Weight

Gated by the per-sub switch: without it every route answers `403` (`WEIGHT_TRACKING_DISABLED`).

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/weight` | Log a weigh-in — for yourself (photo of the scale or a note required) or as keyholder for a sub |
| `PATCH` | `/api/weight/[id]` | Keyholder: correct value or note of a weigh-in (photo, EXIF time and detected value stay) |
| `DELETE` | `/api/weight/[id]` | Keyholder: delete a weigh-in |
| `POST` | `/api/detect-weight` | Read the scale display from a photo — a suggestion for the form, nothing is stored |
| `PATCH` | `/api/settings/weight` | Own height, unit system and own target weight |
| `POST/DELETE` | `/api/admin/weight-release` | Keyholder: set / withdraw the release condition tying the next orgasm to weight |

> The keyholder's own weight settings (enable per sub, weighing windows, her target weight) go
> through `PATCH /api/admin/users/[id]` like the rest of the per-sub settings.

### Offenses & Penalties

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST/PATCH/DELETE` | `/api/admin/strafe` | Judge an offense (offense type + refId) / mark the penalty done or open again / undo the judgment |
| `POST/DELETE` | `/api/admin/offense` | Record an offense by hand / withdraw it |
| `PATCH` | `/api/admin/offense-rules` | Switch one kind of offense on or off for a sub (append-only history, applies from now on) |
| `POST` | `/api/offense-statement` | Wearer's own side: write, change or withdraw his statement on one offense. Refused once the offense has been judged (`409`) or where statements are switched off for him (`403`) |
| `PATCH` | `/api/penalty-done` | Wearer reports an imposed penalty as done (closing it stays with the keyholder) |

### Inbox

Scope always comes from the session — never from a query parameter. The three mutating routes return the new unread count, so the bell and app badge update without a second request.

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/messages` | One page of own messages (`?cursor=`) |
| `DELETE` | `/api/messages/[id]` | Delete a message (the underlying record stays) |
| `POST/DELETE` | `/api/messages/[id]/read` | Mark a single message read / unread |
| `POST` | `/api/messages/read-all` | Acknowledge all messages at once |
| `POST` | `/api/messages/bulk` | Read / unread / delete a selection at once |

The keyholder inbox mirrors these under `/api/admin/messages` (`GET`, `[id]`, `[id]/read`, `read-all`, `bulk`) — same five endpoints, scope from the keyholder's assigned subs.

### Admin

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/admin/users` | List users |
| `POST` | `/api/admin/users` | Create user |
| `PATCH` | `/api/admin/users/[id]` | Update user |
| `DELETE` | `/api/admin/users/[id]` | Delete user |
| `POST/DELETE` | `/api/admin/users/[id]/keyholders` | Assign / remove a keyholder for a user |
| `GET/POST` | `/api/admin/vorgaben` | List / create training goals |
| `PATCH/DELETE` | `/api/admin/vorgaben/[id]` | Update / delete training goal |

### Auth, Passkeys & Settings

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/forgot-password` | Send password reset email |
| `POST` | `/api/auth/reset-password` | Reset password with token |
| `POST` | `/api/auth/passkey/register` | Generate passkey registration options |
| `PUT` | `/api/auth/passkey/register` | Verify and store new passkey |
| `POST` | `/api/auth/passkey/authenticate` | Generate passkey authentication challenge |
| `PUT` | `/api/auth/passkey/authenticate` | Verify passkey and return session token |
| `GET` | `/api/auth/passkey/list` | List user's passkeys |
| `DELETE` | `/api/auth/passkey/list` | Remove a passkey |
| `POST` | `/api/auth/lockout` | Check login lockout status |
| `PATCH` | `/api/settings/password` | Change own password |
| `GET/PATCH` | `/api/settings/email` | Read / change own email |
| `PATCH` | `/api/settings/locale` | Change own account language (drives UI + notifications) |
| `PATCH` | `/api/settings/timezone` | Change own timezone |
| `PATCH` | `/api/settings/notify-levels` | Set the level of one own channel: everything, important only, or off |
| `PATCH` | `/api/settings/notifications` | Change own mail / push / Telegram switch for the weigh-in reminder |
| `GET/POST/DELETE` | `/api/settings/telegram` | Own Telegram connection status / create a connect link / disconnect |
| `PATCH` | `/api/settings/start-page` | Change own landing page after login |
| `PATCH` | `/api/settings/hide-own-tracker` | Toggle "no own tracker" mode |

### Misc

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/version` | Returns `{ version, buildDate }` |
| `GET` | `/api/heartbeat` | Consolidated client heartbeat |
| `GET` | `/api/kontrollen/open` | Own open inspections with code and deadline (`{ inspections: [{ id, code, deadline, categoryId, deviceId }] }`; session cookie, for devices/scripts; overdue ones stay listed until fulfilled or withdrawn) |
| `GET` | `/api/upstream-changelog` | Proxied upstream changelog (1 h cache) |
| `POST` | `/api/feedback` | Submit in-app feedback (forwarded unless `DISABLE_FEEDBACK`) |
| `GET` | `/api/push/vapid-public-key` | VAPID public key for web-push subscription |
| `POST/DELETE` | `/api/push/subscribe` | Register / remove web-push subscription |
| `POST/DELETE` | `/api/push/native-subscribe` | Register / remove native iOS/Android push token (Capacitor) |
| `POST` | `/api/telegram/webhook` | Telegram bot webhook — connects a chat via `/start <token>` and disconnects a user who blocks the bot (requires `TELEGRAM_WEBHOOK_SECRET`) |
| `GET` | `/api/portal-login` | JWT-based portal login via `?token=` (requires `PORTAL_SHARED_SECRET`) |
| `GET` | `/api/apple-app-site-association` | iOS Universal Links manifest |
| `GET` | `/api/assetlinks` | Android App Links manifest (`/.well-known/assetlinks.json`, requires `ANDROID_CERT_SHA256`) |

## Database Schema

| Model | Purpose |
|-------|---------|
| `User` | Accounts with username, email, role (`user` / `admin`), account language (`locale`), timezone, cleaning-policy settings, and per-user customizable orgasm-type / opening-reason lists |
| `Entry` | Events: lock, unlock, inspection, orgasm, wear-begin/end (with photo, EXIF, notes, device, optional sealed key-box code photo, AI-verification reason for unconfirmed inspections) |
| `Device` | Chastity belts (and other category devices) per user — name, description, photo, purchase price, archived state |
| `DeviceCategory` | Device categories for multi-category wear tracking |
| `DeviceReferenceImage` | Reference photos per device for automatic recognition |
| `TrainingVorgabe` | Admin-set wear-time goals per user per period |
| `KontrollAnforderung` | Inspection requests with 5-digit code and deadline |
| `VerschlussAnforderung` | Lock requests (`ANFORDERUNG`) and lock periods (`SPERRZEIT`); optional device requirement and `cleaningAllowed` flag |
| `OrgasmusAnforderung` | Orgasm requirement / window for a user (optional required type, permitted opening) |
| `Task` / `TaskRequirement` / `TaskProof` | Tasks with their conditions and proof photos (own due time, review state, capture time from EXIF) |
| `WeightEntry` | Weigh-ins: value (always stored metric), day key in the wearer's timezone, optional scale photo with EXIF time and the value read from the display |
| `WeightRelease` | Release condition — threshold, averaging window and lead time that turn a weight trend into an orgasm window |
| `HeightChange` | History of the wearer's height entries |
| `StrafeRecord` | Verdicts on offenses — the offense itself is derived live from the entries; this record holds what the keyholder decided (punished, dismissed, done), optionally with a penalty task |
| `ManualOffense` | Offenses recorded by hand — the only kind not derived from entries |
| `OffenseRuleChange` | Append-only history of which kinds of offense count for a sub, with `effectiveFrom` |
| `CleaningRuleChange` | Append-only history of the cleaning rules (allowed, max minutes, daily quota, windows) — so a past opening keeps being judged by the rules in force back then |
| `AdminPasswordChange` | Password changes on admin accounts (an offense while a lock period is running) |
| `Message` / `MessageRead` | In-app inbox entries and their per-user read state |
| `NotificationPreference` | The one remaining per-event switch: mail/push/Telegram for the weigh-in reminder. The general levels live on the account (`User.notifyMail` / `notifyPush` / `notifyTelegram`) |
| `PushSubscription` / `NativePushToken` | Web Push endpoints and native iOS/Android tokens |
| `Passkey` | WebAuthn credentials for biometric login |
| `AdminUserRelationship` | Many-to-many admin-user supervision mapping |
| `PortalTokenUsed` | Replay protection for portal-login JWTs |
| `PasswordResetToken` | Time-limited password reset tokens (1h validity) |
| `RateLimit` | DB-backed rate-limiting (login attempts, etc.) |
| `AppMeta` | Key-value metadata store (last-seen version, etc.) |

> The hosted deployment adds further models for the virtual-keyholder interface (notes, action log, appointments, recurring context, health holds), its OAuth 2.0 server, and the optional physical-box integration. These are not needed for a standard self-hosted install — they are documented separately under [Advanced integrations](#advanced-integrations).

## Contributing

Contributions are welcome. By submitting a pull request you agree that your contribution is licensed under the same terms as the project (PolyForm Noncommercial 1.0.0).

1. Create a feature branch from `main`.
2. Follow the existing code conventions — shared UI primitives (see `src/app/components/`), i18n for all visible strings (`next-intl`, both `de.json` and `en.json`), and the form / API conventions already used throughout the codebase.
3. When changing `prisma/schema.prisma`, create a migration: `DATABASE_URL="file:./dev.db" npx prisma migrate dev --name <name>`.
4. `npm run build` must pass cleanly before opening a pull request.
5. Not every commit gets its own version. Versions are bumped in bundles, once a coherent state is finished — several commits share one version, and a commit without a bump gets no changelog entry either (its details belong in the commit message). **When** you do bump, the version in `package.json` and the entry in `src/data/changelog.json` belong in the same commit as the change itself. Allowed entry types: `feat`, `fix`, `security`, `perf`, `chore`, `ui`.

## License

Licensed under the [PolyForm Noncommercial License 1.0.0](./LICENSE.md).

In plain terms:
- **You may** use, copy, modify, and self-host this software for any noncommercial purpose (personal use, hobby projects, non-profit communities, research, education).
- **You may not** use the software to run a commercial service for others, re-sell it, or offer paid hosting of it.
- **No warranty.** The software is provided as-is.

> The above is an informal summary for orientation. The binding terms — including the definition of "noncommercial" — are in [LICENSE.md](./LICENSE.md).

The copyright holder retains the right to operate [chastitytracker.ch](https://chastitytracker.ch) and to offer commercial licenses or services on separate terms.

Copyright © 2026–present trublue-2 &lt;info@trublue.ch&gt;.
