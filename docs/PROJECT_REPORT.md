# MediVault: Cloud-Based Medicine Management System

**5th Semester Mini Project** · Team: Chethan G H · Deekshith S · Deeraj Chowdry N · Eshan S · Guide: Ms. Harshitha G S

---

## 1. Abstract

Small and medium pharmacies in India still run on paper registers or offline billing software. Typical problems:
- Stock expires on the shelf.
- Prescription-only (Schedule H/H1/X) drugs are sold without a prescription.
- Branches can't see each other's stock.
- There is no record of who did what.

**MediVault** is a cloud-based medicine management system. All data lives in a managed PostgreSQL cloud database (Supabase). Every user signs in with a role, and the database enforces what each role may do. Stock leaves the shelf in **First-Expiry-First-Out (FEFO)** order. Every sale and every blocked attempt is written to an audit log, and dashboards update in real time across all connected devices. Patients can order medicines online and upload prescription photos, which an on-device AI model reads. A built-in assistant answers questions for every role.

## 2. Problem statement

| Problem in pharmacies today | How MediVault solves it |
|---|---|
| Medicines expire unsold (FIFO / random picking) | FEFO allocation always issues the earliest-expiring batch; expiry alerts; disposal workflow |
| Schedule H/H1/X drugs sold without a prescription | Database function `issue_medicine()` refuses them without a prescription reference |
| Anyone with the PC can do anything | 5 roles with Row Level Security (RLS) enforced **inside the database** |
| No accountability | Every action, allowed **and** denied, is written to `audit_log` |
| Data lost when a PC crashes | Cloud database with backups; works from any device |
| Patients don't know if a medicine is in stock | Patient portal: search, order, track, nearby pharmacy map |

## 3. Objectives
1. Store all pharmacy data centrally in a cloud database, accessible from any browser.
2. Enforce role-based access control (Admin, Pharmacist, Manager, Doctor, Patient) on the server.
3. Reduce wastage using FEFO batch allocation and expiry tracking.
4. Enforce Indian drug-schedule rules (OTC / H / H1 / X) at dispense time.
5. Provide realtime dashboards, reports, alerts and an audit trail.
6. Offer patients online ordering and AI-assisted prescription reading.

## 4. Technology stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Framer Motion | Fast, component-based, responsive UI |
| 3D / charts / maps | Three.js, Recharts, Leaflet | Visual dashboards and pharmacy map |
| **Cloud backend** | **Supabase**: PostgreSQL, Auth, Row Level Security, Realtime, RPC | Managed cloud database with built-in auth and live updates |
| AI: prescription reading | Florence-2 (Hugging Face Transformers.js), runs in the browser | Free, private: the image never leaves the device |
| AI: assistant | Intent-based NLP engine over live data | Instant, free, works offline |
| Scanning | html5-qrcode, Tesseract.js | Barcode and text scanning |
| Hosting / CI | GitHub Actions, GitHub Pages | Automatic test → build → deploy on every push |
| Testing | Vitest (unit), Playwright (end-to-end) | Automated verification |

## 5. System architecture

```mermaid
flowchart LR
  subgraph Client["Browser (any device)"]
    UI["React app<br/>role-based pages"]
    AI["On-device AI<br/>Florence-2 OCR + assistant"]
  end
  subgraph Cloud["Supabase cloud (ap-south-1, Mumbai)"]
    AUTH["Auth<br/>(JWT sessions)"]
    API["REST / RPC API"]
    DB[("PostgreSQL<br/>+ Row Level Security")]
    FN["issue_medicine()<br/>FEFO + schedule rules"]
    RT["Realtime<br/>(change stream)"]
  end
  UI -- "sign in" --> AUTH
  UI -- "queries with JWT" --> API --> DB
  UI -- "dispense" --> FN --> DB
  DB -- "row changes" --> RT -- "websocket push" --> UI
  UI <--> AI
```

**Security model:** the browser only holds the *publishable* key. Every request carries the signed-in user's JWT, and PostgreSQL's **Row Level Security** policies decide row by row what that user may read or change. Even someone who edits the frontend code can't bypass the rules, because they are enforced in the database.

## 6. Database design (ER diagram)

```mermaid
erDiagram
  PROFILES ||--o{ PRESCRIPTIONS : "patient / doctor"
  PROFILES ||--o{ ORDERS : places
  PROFILES ||--o{ TRANSACTIONS : performs
  PROFILES ||--o{ AUDIT_LOG : "is logged"
  MEDICINES ||--o{ BATCHES : "stocked as"
  MEDICINES ||--o{ TRANSACTIONS : moves
  MEDICINES ||--o{ NETWORK_STOCK : "held at"
  PHARMACIES ||--o{ NETWORK_STOCK : holds
  PHARMACIES ||--o{ ORDERS : fulfils

  PROFILES { uuid id PK
    text name
    app_role role
    bool active
    text patient_code
    text_array allergies }
  MEDICINES { text id PK
    text name
    text generic
    drug_schedule schedule
    numeric price
    int reorder_level }
  BATCHES { uuid id PK
    text medicine_id FK
    text batch_no
    int qty
    date expiry
    text rack
    bool disposed }
  TRANSACTIONS { uuid id PK
    text type "IN/OUT/DISPOSE"
    text medicine_id FK
    int qty
    numeric value
    uuid by FK
    timestamptz at }
  PRESCRIPTIONS { text id PK
    uuid patient_id FK
    uuid doctor FK
    jsonb items
    text status }
  ORDERS { text id PK
    uuid patient_id FK
    text pharmacy_id FK
    jsonb items
    text status
    jsonb history }
  PHARMACIES { text id PK
    text name
    float lat
    float lng }
  NETWORK_STOCK { text pharmacy_id FK
    text medicine_id FK
    int qty }
  AUDIT_LOG { bigint id PK
    uuid user_id
    text action
    text status "ALLOWED/DENIED"
    text detail }
```

Also: `schedules` (automated email/SMS report jobs) and `backups` (backup history).

## 7. Roles and permissions

| Feature | Admin | Pharmacist | Manager | Doctor | Patient |
|---|:-:|:-:|:-:|:-:|:-:|
| Dashboard, reports, alert schedules | ✅ | – | ✅ | – | – |
| Pharmacist console (Rx + order queue) | ✅ | ✅ | – | – | – |
| View inventory | ✅ | ✅ | ✅ | ✅ | – |
| Dispense medicines (incl. H1 / X with Rx) | ✅ | ✅ | – | – | – |
| Receive stock / dispose expired | ✅ | – | ✅ | – | – |
| Write prescriptions (doctor's desk) | ✅ | – | – | ✅ | – |
| Register patients | ✅ | ✅ | – | ✅ | – |
| Fulfil online orders | ✅ | ✅ | – | – | – |
| Users, audit log, backups | ✅ | – | – | – | – |
| Shop, order, upload prescription | – | – | – | – | ✅ |
| Nearby pharmacies map, AI assistant | ✅ | ✅ | ✅ | ✅ | ✅ |

## 8. Core algorithm: Inventory Issue (dispense)

```
issue_medicine(items, rx_ref):
 1. AUTHENTICATE   user = auth.uid(); reject if missing or deactivated
 2. AUTHORISE      role must be admin or pharmacist
                   for each item: if schedule ≠ OTC and no rx_ref  → DENY
                                  if schedule ∈ {H1, X} and role lacks controlled.issue → DENY
 3. VALIDATE       qty must be a positive integer
 4. FEFO ALLOCATE  sellable = batches where expiry > today and qty > 0
                   sort by expiry ascending; take from each until qty is met
                   if short → INSUFFICIENT_STOCK (transaction rolls back)
 5. COMMIT         decrement batches, insert OUT transaction (atomic)
 6. AUDIT          write ALLOWED or DENIED row to audit_log
```

FEFO vs FIFO: FIFO issues the batch *received* first. If a newer delivery expires sooner, it sits on the shelf and expires. FEFO always issues the batch that *expires* first, so it minimises wastage. The **Reports** page simulates both and shows the rupees saved.

## 9. Modules
1. **Authentication**: Supabase Auth, email + password, JWT sessions.
2. **Dashboard** (admin/manager): KPIs, stock value, expiry buckets, monthly trends, live activity feed.
3. **Inventory (FEFO)**: batches, racks, expiry status, receive stock, dispose expired.
4. **Scan and Dispatch**: barcode scan, prescription photo → AI reads medicines → cart.
5. **Pharmacist console**: prescription queue and online-order queue.
6. **Doctor portal**: patient lookup by ID, allergy check, digital prescriptions.
7. **Patient portal**: shop, cart, orders, prescriptions, nearby pharmacies map.
8. **Reports**: monthly report (PDF/CSV), FEFO vs FIFO wastage analysis.
9. **Automation**: scheduled email/SMS reports, low-stock alerts.
10. **Security and audit**: users, roles, audit log, backups and restore.
11. **AI assistant**: role-aware help for every user.
12. **GST tax invoice**: a PDF bill for every sale and every patient order, with GSTIN, drug licence, batch, expiry, CGST/SGST split (GST backed out of MRP) and the amount in words.
13. **Smart reorder (sales forecasting)**: predicts each medicine's run-out date from its 60-day sales rate and suggests an order quantity (lead time + 30 days of cover + reorder level). Generates a purchase-order PDF in one click.
15. **Self-registration with professional verification**: patients sign up and can order immediately (they get a PAT-xxxx ID). Doctors and pharmacists sign up with their council registration number, council and qualification. Their account is created **locked**, and the admin checks the number against the official register (NMC / Pharmacy Council) before approving or rejecting with a reason. The database never lets anyone sign themselves up as admin or manager.
16. **Drug–drug interaction checker**: every medicine is tagged by its active ingredients (so combination products like Saridon or Dolo Cold are caught), and 12 clinically established rules flag dangerous pairs as Severe, Major, Moderate or Minor. Examples: opioid + benzodiazepine (severe), paracetamol taken twice (major), ibuprofen + aspirin (major), NSAID + losartan (moderate). Warnings appear on the Doctor's Desk (checked against the patient's prescriptions from the last 30 days), in Scan & Dispatch (a severe pair needs the pharmacist's confirmation, which is audited), in the patient's cart, and in the AI assistant ("can I take ibuprofen with disprin?").
14. **Installable app (PWA)**: "Install app" adds MediVault to the phone or desktop home screen. It opens full-screen like a native app, and the app shell loads even offline.

## 10. Testing

| Type | Tool | What is checked |
|---|---|---|
| Unit tests (46) | Vitest: `npm test` | FEFO order, spill-over, expired stock never issued, schedule rules, role denials, invalid quantities, assistant answers, GST maths, reorder forecast, sign-up validation, doctor/pharmacist approval flow, drug–drug interactions |
| Database security | SQL + live Supabase | Pharmacist OTC ✅; amoxicillin without Rx ❌; doctor dispense ❌; patient ordering Schedule X ❌ (RLS); audit rows written |
| End-to-end | Playwright | Every role signs in, pages load, no console errors, phone layout has no overflow |
| CI | GitHub Actions | Tests and build run automatically on every push; the site deploys only if they pass |

Sample test cases:

| # | Input | Expected | Result |
|---|---|---|---|
| 1 | Pharmacist dispenses 2× Paracetamol (OTC), no Rx | Allowed, earliest-expiry batch used | ✅ Pass |
| 2 | Pharmacist dispenses Amoxicillin (Sch. H), no Rx | Denied + audit row | ✅ Pass |
| 3 | Same with Rx RX-7002 | Allowed | ✅ Pass |
| 4 | Doctor tries to dispense | Denied | ✅ Pass |
| 5 | Request 25 units: batches SOON(10), LATE(50) | SOON×10 + LATE×15 | ✅ Pass |
| 6 | Only expired stock available | Insufficient stock, expired batch flagged | ✅ Pass |
| 7 | Patient orders a Schedule X drug online | Blocked by database RLS | ✅ Pass |
| 8 | Patient opens /inventory | Access denied page | ✅ Pass |

## 11. Live demo script (5 minutes)
1. **Login screen**: show the 3D intro and the role picker. Every account uses the password `MediVault@123`.
2. **Hanuman (Admin)**: dashboard KPIs, then the sidebar badge "Cloud DB connected".
3. **Chethan (Pharmacist)**: dispense Paracetamol, and the stock drops. Then try **Amoxicillin without a prescription**: it's **blocked**.
4. **Hanuman → Security & Backup → Audit trail**: the blocked attempt is recorded with name and reason.
5. **Deekshith (Patient)**, in a second browser: place an order. It appears instantly in Chethan's queue (realtime).
6. **Scan**: upload a handwritten prescription, and the AI fills the cart.
7. **Ask AI**: "why is paracetamol used?"
8. **Supabase dashboard → Table Editor**: show the same rows in the cloud database.

## 12. Viva: likely questions
- **Why "cloud"?** All data is in a managed PostgreSQL database on Supabase (AWS Mumbai region), reachable from any device, with auth, backups and realtime handled by the cloud provider.
- **How is security enforced?** Row Level Security policies in PostgreSQL check the JWT's user and role on every query. Dispensing goes through a `SECURITY DEFINER` function that re-checks role and schedule rules.
- **What if someone modifies the frontend?** Nothing changes, because the rules live in the database, not in the browser.
- **Why FEFO?** It minimises expiry wastage. We simulate FEFO vs FIFO in Reports.
- **How does realtime work?** PostgreSQL logical replication → Supabase Realtime → websocket → React store refresh.
- **Is the AI sending data out?** No. Florence-2 runs in the browser via WebAssembly; prescription images never leave the device.
- **How do new users join? Can anyone become a doctor?** Patients sign up freely. Doctors and pharmacists submit their council registration number. A database trigger creates their account locked (`active = false`, `verification = 'pending'`), and since `my_role()` ignores inactive accounts they have zero access until the admin verifies the number and approves. A sign-up request for the admin role is turned into a plain patient account by the database.
- **Do you check drug interactions?** Yes. Medicines are tagged by active ingredient, and rules flag dangerous combinations by severity. A severe combination (e.g. tramadol + alprazolam) blocks dispatch until the pharmacist confirms with the prescriber, and that override is written to the audit trail. It is decision support, not a replacement for clinical judgement.
- **Scalability?** PostgreSQL with indexes, stateless frontend on a CDN, Supabase scales the database tier.

## 13. Limitations and future scope
- Real SMS/email delivery (Twilio / Resend) via Supabase Edge Functions; currently simulated in the app.
- Scheduled cloud backups through pg_cron (the script is included but commented out); manual backup downloads work today.
- Supplier purchase orders and GST billing / invoices.
- Native mobile app (React Native) sharing the same backend.
- Seasonal demand forecasting (monsoon fevers, winter coughs) on top of the current 60-day sales-rate model.

## 14. Conclusion
MediVault meets its goal of a secure, cloud-hosted medicine management system. Data is centralised in the cloud, the database enforces drug-schedule law and role permissions, FEFO cuts expiry wastage, and every action is auditable. Patients get online ordering and AI-assisted prescription reading on top of that.
