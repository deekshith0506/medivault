# MediVault — Smart Medicine Management System

A cloud-based web app for pharmacies: live stock, FEFO dispatch, prescription/barcode scanning, role-based access, automated alerts, reports and backups.

**Stack:** React 18 + Vite · Tailwind CSS · **Three.js (React Three Fiber)** · **Framer Motion** · Recharts · Leaflet (OpenStreetMap) · Tesseract.js (OCR) · html5-qrcode · jsPDF · **Supabase** (PostgreSQL, Auth, Realtime, Storage, Edge Functions, pg_cron)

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
| 2 | Medicine / prescription scanning for stock & dispatch | `Scan & Dispatch`: webcam EAN-13 scanner, USB-scanner input. **Handwritten prescriptions are read by Claude vision (AI)**; printed ones by offline OCR. Indian brand names (Dolo, Pan-D, Montek LC…) map to catalog items, dose patterns become quantities (`1-0-1 × 3d` → 6), low-confidence lines are flagged, unknown medicines are listed, and quick-add covers anything missed |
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

## AI prescription reader (handwriting)
Ordinary OCR cannot read doctors' handwriting, so MediVault sends the photo to Claude (`claude-opus-5-5`) with the pharmacy catalog and gets back structured JSON (medicine, dose, days, quantity, confidence).
- **Demo mode:** Scan & Dispatch → Prescription → **AI reader: off — set up**, then paste an Anthropic API key from console.anthropic.com. The key is kept only in that browser. Each read costs a few rupees.
- **Cloud mode:** the key stays on the server: `supabase secrets set ANTHROPIC_API_KEY=...` then `supabase functions deploy read-prescription`.
- Without a key, the offline OCR handles printed prescriptions, and the quick-add search handles the rest.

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
