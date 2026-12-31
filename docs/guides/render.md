# Render setup: the compile service (owner)

The compile service (`apps/compile`, ADR 031) turns Arduino sketches into programs. It runs on
Render's **free** plan from the Blueprint file `render.yaml` in the repository. Claude never signs in
to Render; these steps are yours. Time: about 20 minutes, most of it waiting for the first build.

| What | Value |
|---|---|
| Service | `robosim-compile` (Docker, free, Singapore) |
| Address | `https://robosim-compile.onrender.com` (live since 2026-12-19) |
| Health check | `/health` |
| Allowed sites | `https://robosim-studio-lemon.vercel.app`, `https://robosim-studio-git-develop-shafin14.vercel.app` |

## 0. Check the free hours first

The free plan gives **750 instance hours per month for the whole workspace**. A free service that
sleeps uses none. Your workspace already has 6 services.

1. Open <https://dashboard.render.com> → your workspace → **Billing** (left menu).
2. Look at **Free usage → Instance hours** this month.
   - Well under 750 → continue.
   - Close to 750 → tell Claude before continuing (the service would stop for the rest of the month).

## 1. Create the service from the Blueprint (once)

1. In the Render dashboard click **+ New** (top right) → **Blueprint**.
2. **Connect a repository:** choose **ShafinRME/robosim-studio**. If it is not listed, click
   **Configure account** under GitHub, give Render access to `robosim-studio`, then come back.
3. **Branch:** choose **`feat/day-36-compile-service`** (Day 36 only; step 4 switches it to `develop`).
4. **Blueprint Name:** `robosim-compile`. Blueprint path: leave `render.yaml`.
5. Render shows one service, **robosim-compile** (Web Service, Docker, Free, Singapore) with two
   environment variables (`ALLOWED_ORIGINS`, `TRUST_PROXY_HOPS`). Click **Deploy Blueprint**.
6. Open the service. The first build takes **5–15 minutes** (it downloads the Arduino toolchain).
   Wait until the top shows **Live** (green).
7. Copy the service address shown under its name, for example `https://robosim-compile.onrender.com`,
   and send it to Claude.
8. Open `<address>/health` in Brave. You should see
   `{"status":"ok","toolchain":{"cli":"1.6.0","core":"arduino:avr@1.8.8"}}`.

## 2. Tell Vercel where the service is (once; done 2026-12-19)

Vercel does not allow one variable for both Production and a single preview branch, so it is saved
twice. Open <https://vercel.com> → project **robosim-studio** → **Settings** → **Environment
Variables** → **Add Environment Variable**, and save it once for each row:

| Save | Type | Key | Value | Environments |
|---|---|---|---|---|
| 1 | **Config** | `NEXT_PUBLIC_COMPILE_URL` | `https://robosim-compile.onrender.com` (no `/` at the end) | **Production** only |
| 2 | **Config** | `NEXT_PUBLIC_COMPILE_URL` | the same | Preview → branch **`develop`** only |

- Vercel marks the key red (*NEXT_PUBLIC_ exposes this value to the browser*): click the ⚠ icon →
  **Mark as Safe**. The address is public on purpose; it is not a secret.
- After saving, click **Dismiss**, not Redeploy: the value is used from the next build of each
  branch (develop: the next merge; Production: the next release).
- Pull-request previews get no value on purpose: their addresses change, and the service refuses
  them. Their studio says *The compile service is not set up for this site.*

## 3. Logs and problems

- Service → **Logs**: one JSON line per request (`status`, `cached`, `compileMs`) and, after each
  start, `{"event":"warm-up","ok":true,...}`. No sketch code and no visitor address are logged.
- **"This site may not use the compile service"** in the studio: the site's address is not in
  `ALLOWED_ORIGINS`. Pull-request previews are not allowed on purpose; use the develop preview.
- The first compile after a quiet time takes up to a minute: the free service was asleep. The studio
  says so in the Console.
- Build failed: service → **Events** → the failed deploy → copy the last lines of the log to Claude.

## 4. After Day 36 is merged: deploy from `develop` (done 2026-12-19)

The service is **Blueprint managed**, so the branch is set in two places: the Blueprint reads
`render.yaml` from its branch, the service builds from its own.

1. **Dashboard** → **Blueprints** (left menu) → **robosim-compile** → **Settings** → **Branch** →
   **Edit** → choose **`develop`** → **Save**.
2. Service **robosim-compile** → **Settings** → **Build** → **Branch** → **Edit** → choose
   **`develop`** → **Save Changes** (skip if it already shows `develop` after step 1).
3. Render rebuilds once. From then on it rebuilds only when `apps/compile` changes on `develop`.
4. Check: `https://robosim-compile.onrender.com/health` answers
   `{"status":"ok","toolchain":{"cli":"1.6.0","core":"arduino:avr@1.8.8"}}`.
