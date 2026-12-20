# Study Sprouts Tutoring

An instructor-first operating platform for small, face-to-face primary tuition (Reception–Year 6) in Rochester, Kent. It covers enquiry → trial → enrolment, the timetable with a hard cap of four children, workbook-led teaching, individual assessment, weekly parent reports, and finance, all with an audit trail.

Built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS 4** and **shadcn/ui** (new-york-v4 components), **Prisma 7** and **PostgreSQL**.

---

## Quick start

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env          # set DATABASE_URL, AUTH_SECRET, CRON_SECRET

# 3. Create schema + demo data (synthetic, fictional people only)
npx prisma migrate deploy
npm run db:seed

# 4. Run
npm run dev                   # http://localhost:3000
```

### Demo accounts (password for all: `Sprouts2026!`)

| Role | Email | What to try |
|---|---|---|
| Owner, instructor and safeguarding lead | `olivia@studysprouts.test` | Today dashboard, session workspace, reports inbox, billing, settings |
| Instructor | `sam@studysprouts.test` | Only their own groups; no finance or settings |
| Finance support | `fiona@studysprouts.test` | Billing and reconciliation only; no health, assessment or incident data |
| Parent (two children) | `jane.clarke@example.test` | Portal: next sessions, reports, invoices, messages, consents |
| Parent (split household, report recipient, not the payer) | `emma.brooks@example.test` | Sees Isla's reports but not invoices |

The public site at `/` offers **Book a £10 trial** with a simulated hosted checkout: no card data is collected, and test buttons succeed or decline the payment.

---

## Using Supabase instead of local Postgres

The app speaks plain PostgreSQL through Prisma, so a Supabase project works by changing the connection string:

1. Create a Supabase project (choose **London / eu-west-2** to keep child data in the UK).
2. Copy the **connection string** (Session pooler for long-lived servers, or Direct) into `DATABASE_URL`.
3. Run `npx prisma migrate deploy` and optionally `npm run db:seed` (demo data only: never seed production).

The integrity guards are installed by the migrations themselves, so they apply on Supabase too: the seat-cap trigger, append-only audit, invoice numbering sequences, and one active seat per child.

---

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit + integration suite (uses `study_sprouts_test` database, see `tests/setup.ts`) |
| `npm run db:seed` | Reset and load synthetic demo data |
| `npm run test:smoke` | Browser smoke test: every page for every role, plus role blocking (needs a running server) |
| `npm run test:journeys` | End-to-end journeys: trial booking and payment, running a session, sending a report, parent paying an invoice. Changes data, so re-seed afterwards |

### Automations

Scheduled jobs: expire unpaid holds, lapse waitlist offers, generate occurrences, session reminders, weekly report drafts after the Friday cutoff, overdue invoice reminders, and outbox delivery. They run from:

- `GET /api/cron` with header `Authorization: Bearer $CRON_SECRET` (call it every 5–15 minutes from your host's scheduler), or
- **Settings → Automations → Run automations now**.

Every job is idempotent, so replays never send duplicate reports, charges or refunds.

---

## How the specification maps to the build

| Spec area | Where |
|---|---|
| Roles and separation of duties (§3, IAM-01..03) | `src/lib/server/auth.ts`: per-request DB re-check, role guards, restricted-field helpers. Session revocation via `sessionVersion`. Lockout after 5 failed logins. TOTP MFA (`/app/account/security`) |
| Enquiry → trial → enrolment (§4, REG-01..07, UC-01) | `/enquire`, `/book-trial`, `/checkout/[id]`, `/app/enquiries` |
| Families and learners (§5, REG-08..10) | `/app/families`, `/app/learners`, `/portal/children/[id]`, change requests and consents |
| Curriculum and resources (§6–9, CUR, RES) | `/app/curriculum`, `/app/resources` (licence-aware, versioned lifecycle, printable packs) |
| Lesson workspace (§10, LES-01..03, UX-02) | `/app/sessions/[id]`: roster ≤4, bulk attendance, collection verification, per-child evidence, autosave |
| Assessment and progress (§12, ASM) | `/app/assessments`: auto and manual marking, *Not assessed* is never zero, corrections keep history |
| Scheduling and capacity (§13–14, SCH) | `src/lib/server/booking.ts`: `SELECT … FOR UPDATE` seat locking plus a DB trigger, holds, reschedule, DST-safe recurrence |
| Payments and invoicing (§15, FIN) | `src/lib/server/finance.ts`: price snapshots, signed idempotent webhooks, refunds capped, credit can't be spent twice, reconciliation queue |
| Parent portal and weekly updates (§17, COM) | `/portal/**`, `/app/reports`: drafts built only from recorded evidence, tutor approval required |
| Safeguarding and privacy (§19–20, SAFE, PRV) | `/app/safeguarding`: restricted incidents, staff checks, readiness, data requests. Consent versioning and withdrawal |
| Automation and outbox (§21, AUT-01) | `src/lib/server/jobs.ts`, `src/lib/server/outbox.ts`, `/api/cron` |
| KPIs (§31) | `/app/analytics`: every rate shows its denominator |
| Acceptance tests (§32) | `tests/integration.test.ts`: T01 (concurrent 4th seat), T02, T03, T04, T05, T07, audit immutability |

### Deliberate simplifications (Release 1)

- **Payment provider is simulated** through a replaceable adapter. To go live, swap `createCheckout` and the webhook handler for Stripe (or similar). The ledger, idempotency and reconciliation logic stay the same.
- **Email/SMS delivery is simulated.** Messages are written to the outbox and visible under Settings → Automations. Plug a transactional email provider into `deliver()` in `src/lib/server/outbox.ts`.
- **Single organisation and location.** The schema has locations and rooms ready for more.
- AI-assisted drafting (R2) is not included. Weekly report drafts are rule-based from recorded evidence only.

### Before taking live bookings (spec §35)

The owner must confirm: venue and insurance, safeguarding policy and designated lead, Ofsted registration applicability, DBS route, phonics programme and workbook licences, the cancellation/refund/make-up policy, tax status with an accountant, privacy notice and DPIA, payment provider, and the weekly report cutoff. The sample terms and privacy text in the seed are **placeholders for legal review**.
