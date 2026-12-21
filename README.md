# MediVault — Smart Medicine Management System

**New:** 💊 drug–drug interaction warnings · 📝 sign-up with admin verification for doctors & pharmacists · 📱 installable app (PWA) · 🧾 GST tax invoices · 📈 smart reorder forecasting with purchase orders

**🌐 Live site:** https://deekshith0506.github.io/medivault/ · **📄 Project report:** [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md) (architecture, ER diagram, algorithm, test cases, demo script, viva Q&A)

![tests](https://github.com/deekshith0506/medivault/actions/workflows/deploy.yml/badge.svg)

**Testing:** `npm test` runs 46 unit tests (FEFO, drug-schedule rules, roles, assistant, GST invoice, reorder forecast, sign-up and approval, drug interactions). GitHub Actions runs them and the build on every push, then deploys the site.

A cloud-based web app for pharmacies: live stock, FEFO dispatch, prescription/barcode scanning, role-based access, automated alerts, reports and backups.

**Demo users:** Samanvitha (Admin) · Chethan G H (Pharmacist) · Deeraj (Store Manager) · Dr. Eshan (Doctor) · Deekshith (Patient, PAT-1001)

**Stack:** React 18 + Vite · Tailwind CSS · **Three.js (React Three Fiber)** · **Framer Motion** · **Transformers.js + Florence-2 (on-device AI)** · Recharts · Leaflet (OpenStreetMap) · Tesseract.js (OCR) · html5-qrcode · jsPDF · **Supabase** (PostgreSQL, Auth, Realtime, Storage, Edge Functions, pg_cron)

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

With no `.env` it runs in **Demo mode**: data is kept in the browser and a simulator pushes live stock changes from 9 nearby pharmacies every few seconds. Open two tabs to see one tab's dispatch show up in the other straight away (BroadcastChannel).

## UI & motion
- **Colour system:** four palettes (*Clinical Teal* by default, *Fresh Mint*, *Ocean Blue*, *Royal Violet*) built from full 50–950 colour scales and applied as CSS variables. Pick one with the 🎨 button in the top bar or on the login screen; charts, the map, PDFs and the 3D scene all follow it.
- **Branded intro:** a short logo animation plays once per browser session.
- **Spotlight cards:** every card glows softly and lights its border where the cursor is.
- **About the project page:** an animated architecture diagram, the 10 requirements each linked to their page, the issue-algorithm pipeline and the tech stack. Use it as your viva walkthrough.
- **Responsive:** tested on a 390 px phone with no sideways scrolling.
- **3D hero (Three.js):** glossy capsules and tablets float on the login screen and the patient portal header. They follow the mouse and grow when hovered. The scene loads lazily in its own file and switches off automatically when WebGL is missing or the OS has *reduce motion* enabled.
- **Page transitions:** each page fades and slides in with a slight blur, and a gradient progress bar sweeps across the top on every navigation.
- **Shared-layout animations:** the sidebar highlight, tabs, role picker and command-palette selection slide between items.
- **Micro-interactions:** KPI cards tilt in 3D with a moving glare, numbers count up, modals and toasts spring in and out (toasts show a countdown bar), and progress bars fill on load.
- **Theme switch:** a circular reveal spreads from the toggle button (View Transitions API), with a plain switch on browsers without it.
- **Sign in / sign out:** the screen blurs away before the next one fades in.

## Features → where to find them

| # | Requirement | Implementation |
|---|---|---|
| 1 | Live stock + nearest pharmacies with stock | `Nearby Pharmacies` page: map, Haversine distance sort, live feed. `lib/store.js startLive()` / Supabase Realtime |
| 2 | Medicine / prescription scanning for stock & dispatch | `Scan & Dispatch`: webcam EAN-13 scanner, USB-scanner input. **Handwritten prescriptions are read by a free on-device AI (Florence-2)**, optionally Claude; printed ones by offline OCR. Patients can upload a prescription photo to fill their cart. Indian brand names (Dolo, Pan-D, Montek LC…) map to catalog items, dose patterns become quantities (`1-0-1 × 3d` → 6), low-confidence lines are flagged, unknown medicines are listed, and quick-add covers anything missed |
| + | **Doctor's Desk** | Doctor finds a patient by **Patient ID** (PAT-1001), phone or name, then writes an e-prescription (dose 1-0-1, days, timing; quantity auto-calculated, allergy alerts, stock shown) or uploads a photo of a handwritten one. It goes to the patient's app (with SMS) and the pharmacist queue; photo prescriptions open in Scan & Dispatch for AI reading. Doctors can register walk-in patients |
| 3 | Separate pharmacist dashboard | `Pharmacist Console`: Rx queue, FEFO preview, "dispense these first", alerts |
| 4 | Role-based access control | `lib/rbac.js` matrix (5 roles: Admin, Pharmacist, Store Manager, Doctor, Patient) → menus, route guards, actions, **and** PostgreSQL RLS |
| 5 | First-Expiry-First-Out | `lib/fefo.js allocateFEFO()`; SQL `issue_medicine()` uses `ORDER BY expiry … FOR UPDATE` |
| 6 | Regular cloud backup | `Security & Backup` tab; `supabase/functions/backup-now` + pg_cron daily 02:00 IST, 30-day retention; restore from file |
| 7 | Issue algorithm that rejects unauthorised roles | `lib/issue.js planIssue()`: authenticate → authorise (role + Schedule H/H1/X Rx rule) → validate → FEFO → commit → audit. Denials are logged. Try it in *Security → Issue-algorithm tester* |
| 8 | KPI dashboard + monthly usage/stock/compliance reports | `Overview` (6 KPIs, charts); `Reports` with PDF/CSV export and controlled-drug register |
| 9 | Less wastage through FEFO | Dashboard "FEFO impact" runs `simulateWastage()` FEFO vs FIFO on real stock and consumption rates |
| + | **Patient (purchaser) portal** | `My Pharmacy`: search & shop with live availability, nearest alternative if out of stock, Rx upload/link for Schedule H, Schedule X blocked online, order tracking with pickup code, refill reminders, SMS on ready. Pharmacist accepts orders in the console (runs the same issue algorithm) |
| 10 | Scheduled email/SMS to pharmacist | `Email / SMS Alerts`: cron schedules, run-now, outbox. Event trigger sends SMS as soon as stock drops below reorder level. Cloud: `functions/stock-alerts` (Resend + Twilio) |

## Demo script for judges (about 3 minutes)
1. Sign in as **Administrator** and show the KPIs, FEFO savings and live feed.
2. Go to **Inventory**, expand a row to show batches in FEFO pick order, with expired ones locked.
3. Go to **Scan & Dispatch → Prescription OCR → sample**. Medicines are detected, the FEFO batches are shown, then press **Run issue algorithm**.
4. Sign out, sign in as **Doctor**, then try `#/scan`: **Access denied** (and it is audited).
5. As **Admin**, open **Security → Issue-algorithm tester**. Choose Doctor + Tramadol (H1) to get ACCESS_DENIED, and Pharmacist without an Rx to get denied as well.
6. Sign in as **Patient**: add Paracetamol + Amoxicillin, upload any photo as the prescription, then place the order. Switch to **Pharmacist**, go to Online orders → Accept & pack. Switch back to **Patient**: the order shows *Ready for pickup* with a pickup code.
7. **Reports → Export PDF**, then **Alerts → ▶ Run now** to see the message preview.

## MediVault Assistant (AI helper for every role)
Click **Ask AI** (bottom-right, on every page). The assistant answers from a built-in knowledge base plus the app's **live data**, and only shows what the signed-in role may see:
- **Patient:** stock and price of any product, what a medicine is for and how it's usually taken, order tracking with pickup code, prescriptions, Patient ID, nearest pharmacy with stock, browsing (chocolates, syrups, first aid…), and **Add to cart** straight from the chat.
- **Pharmacist:** dispensing queue, FEFO batch to pick first, expiring and low stock, step-by-step guides.
- **Store manager / Admin:** summary KPIs, sales today, wastage saved by FEFO, compliance, blocked access attempts, last backup.
- **Doctor:** patient lookup by ID, **allergy check** ("Can PAT-1001 take Amoxicillin?"), alternatives, prescription guides.
- **Everyone:** how-to guides for every feature, explanations (FEFO, Schedule H/H1/X, RBAC…), troubleshooting, and an emergency safety reply (call 108 / 112).
It runs fully in the browser: instant, private, no API key. Code: `src/lib/assistant.js` (knowledge + intents) and `src/components/Assistant.jsx` (chat UI).

## AI prescription reader (handwriting) — free, no API key
Doctors' handwriting can't be read by ordinary OCR, so MediVault runs **Microsoft Florence-2**, an open-source vision model, **inside the browser** with Transformers.js in a Web Worker. No server, no API key, no cost.

1. Upload or photograph a prescription (**Scan & Dispatch → Prescription**, or a patient's **Upload prescription**).
2. The model returns each line of text with its position. MediVault groups them into prescription lines, fixes common handwriting misreads in doses (`O→0`, `l→1`, `0-01→0-0-1`), matches Indian brand names (Dolo, Pan-D, Montek LC…) to the catalog, and calculates quantities (`1-0-1 × 5 days → 10`).
3. Medicines go straight into the cart. The pharmacist sees each handwritten line cropped next to what was read, so they can confirm or fix it before dispatching.

- **First use** downloads the model once (about 210 MB) from Hugging Face and caches it in the browser; after that it works offline.
- **Speed:** a few seconds with a GPU (WebGPU in Chrome/Edge), around 20–30 s on CPU only. The site sends cross-origin-isolation headers (see `vite.config.js`) so the model can use every CPU core.
- **Optional upgrade:** the **Claude AI** button uses Anthropic's Claude vision model for very hard handwriting (needs an API key; in cloud mode the key stays on the server in `supabase/functions/read-prescription`).
- **Printed OCR** (Tesseract) is still there for typed prescriptions.

## Connect the cloud database (Supabase, free tier)
1. Create a project at supabase.com. In the SQL editor run `supabase/schema.sql`, then `supabase/seed.sql`.
2. Create the users under Authentication (e.g. `admin@medivault.app`) and add a matching row in `profiles` with their role.
3. `cp .env.example .env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Deploy the functions: `supabase functions deploy stock-alerts backup-now`, set the secrets `RESEND_API_KEY TWILIO_SID TWILIO_TOKEN TWILIO_FROM`, create a Storage bucket `backups`, and set `app.functions_url` / `app.service_key` as described at the bottom of `schema.sql`.

The sidebar badge changes from "Demo mode" to "Cloud DB connected".

## Project layout
```
src/lib/      seed.js · rbac.js · fefo.js · issue.js · store.js · cloud.js · analytics.js
src/pages/    Login, Dashboard, Pharmacist, Inventory, Scan, Network, Reports, Alerts, Security, Users
supabase/     schema.sql (tables, RLS, issue_medicine, triggers, cron) · seed.sql · functions/
```

## 📝 Sign-up in cloud mode
Run `supabase/signup.sql` once in the Supabase SQL Editor (it's already included in `setup.sql` for new projects). For a demo, turn off **Authentication → Sign In / Providers → Email → Confirm email** so new accounts work at once.

## ☁️ Cloud mode (Supabase)

1. Create a free project at supabase.com.
2. Open **SQL Editor → New query**, paste all of `supabase/setup.sql`, and click **Run**. It creates the tables, security rules, the dispense function, the demo data and the demo logins. You should see "MediVault is ready ✅".
3. Create a `.env` file next to `package.json`:
   ```
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_ANON_KEY=<publishable / anon key>
   ```
4. Run `npm run dev`. The sidebar shows **Cloud DB connected**. Every login uses the password **MediVault@123**.

All stock, orders, prescriptions, users, schedules, backups and audit logs are stored in PostgreSQL. Row Level Security enforces each role, and changes reach every open browser in real time.
