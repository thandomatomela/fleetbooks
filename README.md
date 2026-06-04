# Fleet Books — Operator & Developer Handbook

Fleet Books is a single-page web app that runs the back-office for a vehicle
rental business — cars and bikes rented to gig drivers (Uber, Bolt, Uber Eats).
It tracks money in/out, vehicles and maintenance, driver accounts and loans,
payroll for salaried staff, issues/incidents, and rental-payment reminders
(WhatsApp via Twilio).

This file is the single source of truth you can read offline. It covers:
1. Stack & high-level architecture
2. Prerequisites and one-time setup
3. Running **in development** (local stack)
4. Running **in production** (Supabase Cloud + any static host)
5. Environment variables reference
6. Repository layout, folder-by-folder
7. Core domain concepts (drivers, billing periods, notifications, partial
   payments)
8. Data model (tables, views, RLS, migrations)
9. Edge Functions & scheduled jobs (WhatsApp reminders)
10. Feature-by-feature guide (every page explained)
11. Testing, linting, typechecking
12. Troubleshooting

---

## 1. Stack

| Layer | Choice |
|---|---|
| Build tool / dev server | **Vite 5** |
| UI framework | **React 18** + TypeScript (strict) |
| Styling | **Tailwind CSS** + shadcn/ui primitives (Radix under the hood) |
| Routing | **React Router v6** |
| Server state | **TanStack Query v5** (`useQuery` / `useMutation`) |
| Backend client | **`@supabase/supabase-js`** |
| Forms & validation | **react-hook-form** + **zod** |
| Charts | **Recharts** |
| PDFs | **jsPDF** + **jspdf-autotable** (payroll slips, loan statements) |
| Notifications toasts | **sonner** |
| Backend | **Supabase** — Postgres, PostgREST-style auto API, Auth, Storage, Edge Functions (Deno) |
| Scheduled jobs | **pg_cron** + **pg_net** extensions (inside Postgres) |
| Messaging | **Twilio WhatsApp** (Sandbox for dev, Business Sender for prod) |
| Tests | **Vitest** — pure logic only (no DOM tests yet) |

There is **no custom server**. The frontend talks to Supabase directly; the
only server-side code is the two Deno Edge Functions under
`supabase/functions/`.

---

## 2. Prerequisites

Install once per machine:

- **Node.js 20+** (Node 23 also works; you'll see a harmless engine warning)
- **Supabase CLI** — `brew install supabase/tap/supabase` on macOS, or see
  https://supabase.com/docs/guides/local-development/cli/getting-started
- **Docker Desktop** (required by `supabase start`; hosts Postgres, Studio,
  GoTrue, Storage, Inbucket, Edge Runtime locally)
- (Optional, production only) a **Supabase Cloud project** and **Twilio
  account**

Check versions:
```bash
node --version            # v20 or newer
npm --version
supabase --version
docker --version
```

---

## 3. Running in development

### 3.1 First-time setup

```bash
# 1. Install Node dependencies
npm install

# 2. Boot the local Supabase stack (Postgres, Studio, Auth, Storage, Edge runtime)
npm run supabase:start
# \u2192 prints API URL, anon key, service_role key, Studio URL. Keep the output.

# 3. Create your env file (anon key only \u2014 service_role stays server-side)
cp .env.example .env          # then paste VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY

# 4. Reset the DB \u2014 runs every migration in order, then seed.sql
npm run supabase:reset

# 5. (Optional) regenerate strict types from the live schema
npm run supabase:types

# 6. Start Vite
npm run dev
# \u2192 http://localhost:5173
```

### 3.2 Day-to-day

After the first-time setup, your daily routine is just:

```bash
npm run supabase:start   # boot Docker containers (idempotent; skip if running)
npm run dev              # Vite on :5173 with HMR
```

If you pull new migrations:
```bash
npm run supabase:reset   # wipes and re-applies. All seed data returns.
# or, to preserve existing data, apply only new migrations:
supabase db push
```

### 3.3 Edge Functions locally (optional)

You only need these running locally if you want to test the WhatsApp
reminder pipeline end-to-end. They are **not** required for normal dev.

```bash
# Serve both functions on http://127.0.0.1:54321/functions/v1/<name>
supabase functions serve --env-file ./supabase/.env.local
```

Create `supabase/.env.local` (git-ignored) with your Twilio sandbox creds:
```
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_WHATSAPP_FROM=+14155238886
OFFICE_WHATSAPP_BCC=+27820000000
REMIND_COOLDOWN_HOURS=24
```

Trigger manually:
```bash
curl -X POST http://127.0.0.1:54321/functions/v1/enqueue-overdue-reminders \
  -H "Authorization: Bearer <ANON_KEY_FROM_SUPABASE_STATUS>"
curl -X POST http://127.0.0.1:54321/functions/v1/send-driver-reminder \
  -H "Authorization: Bearer <ANON_KEY_FROM_SUPABASE_STATUS>"
```

### 3.4 Stopping everything

```bash
# In the terminal running `npm run dev` \u2014 Ctrl+C
npm run supabase:stop
```

---

## 4. Running in production

There are two deployable pieces: the **static frontend** (any static host) and
the **Supabase project** (database + edge functions + scheduled jobs).

### 4.1 Supabase Cloud project (one-time)

1. Create a project at https://supabase.com/dashboard.
2. Grab the **Project Ref** (looks like `qqylaucpvwvuvlbyfumb`), the **Project
   URL**, the **anon key**, and the **service_role key** from
   *Project Settings \u2192 API*.
3. Link your local repo to the remote project:
   ```bash
   supabase login
   supabase link --project-ref <YOUR_PROJECT_REF>
   ```
4. Push all migrations:
   ```bash
   supabase db push
   ```
   This applies every `supabase/migrations/*.sql` file in order. Safe to rerun;
   migrations are tracked in `supabase_migrations.schema_migrations`.
5. (Optional) seed production data manually via Studio or a one-off SQL script.
   `seed.sql` is intended for local dev only.

### 4.2 Edge Functions (WhatsApp reminders)

```bash
# Set Twilio credentials on the remote project (once)
supabase secrets set \
  TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  TWILIO_AUTH_TOKEN=your_auth_token \
  TWILIO_WHATSAPP_FROM=+14155238886

# Optional \u2014 BCC office admin on every send, de-dupe window in hours
supabase secrets set OFFICE_WHATSAPP_BCC="+27820000000"
supabase secrets set REMIND_COOLDOWN_HOURS=24

# Deploy both functions
supabase functions deploy enqueue-overdue-reminders
supabase functions deploy send-driver-reminder
```

Schedule them with `pg_cron` (run **once** per project, from the SQL editor
in Supabase Studio). See
`supabase/functions/send-driver-reminder/README.md` for the full block; the
essentials are:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Detect overdue/partial drivers every 15 minutes
select cron.schedule(
  'enqueue-overdue-reminders', '*/15 * * * *',
  $$select net.http_post(
    url := current_setting('app.supabase_url')
           || '/functions/v1/enqueue-overdue-reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    )
  )$$
);

-- Drain the queue (send via Twilio) every 5 minutes
select cron.schedule(
  'send-driver-reminders', '*/5 * * * *',
  $$select net.http_post(
    url := current_setting('app.supabase_url')
           || '/functions/v1/send-driver-reminder',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.supabase_anon_key')
    )
  )$$
);
```

Set the two settings once:
```sql
alter database postgres set app.supabase_url       = 'https://<ref>.supabase.co';
alter database postgres set app.supabase_anon_key  = '<anon key>';
```

### 4.3 Frontend build & deploy

```bash
# Produce a static bundle in ./dist
VITE_SUPABASE_URL=https://<ref>.supabase.co \
VITE_SUPABASE_ANON_KEY=<anon key> \
npm run build
```

Deploy `./dist/` to any static host:

- **Vercel**: `vercel --prod` (env vars in project settings)
- **Netlify**: `netlify deploy --prod --dir=dist`
- **Cloudflare Pages**: connect the repo, build command `npm run build`,
  output dir `dist`, environment variables in project settings.
- **Any S3/Nginx**: upload `dist/` and set an SPA fallback so all paths
  serve `index.html`.

Single-Page-App fallback is essential — any unknown URL must return
`index.html` so React Router can take over.

### 4.4 Update the production Auth redirect

In Supabase Dashboard \u2192 *Authentication \u2192 URL Configuration*, set the
**Site URL** to your production domain. The local dev Site URL is already set
to `http://127.0.0.1:5173` in `supabase/config.toml`.

### 4.5 Verify

After deployment:
- Open the site in a browser \u2014 you'll be redirected to `/login`.
- Click **Create one** \u2192 the very first signup is auto-promoted to **Admin**
  (see `supabase/migrations/20260427000001_rbac_profiles.sql`).
- Create a test rental driver with a schedule \u2192 you should see the "Rental
  Payments" tile on the dashboard and a status badge on the card.
- In Studio \u2192 *SQL editor*, run
  `select * from public.driver_reminder_queue order by created_at desc limit 5;`
  \u2014 after the next 15-minute cron tick, overdue drivers show up as rows.

### 4.6 Authentication & roles (RBAC)

Authentication uses Supabase Auth (email + password). Each `auth.users` row
gets a matching `public.profiles` row via the `on_auth_user_created` trigger;
that row carries the user's `role` (`Admin` / `Accountant` / `Worker` /
`Driver`) and an optional link to a `drivers` row.

**Bootstrap.** The first account that signs up is promoted to **Admin**
automatically. All subsequent signups default to **Worker**, and an Admin
promotes them from `/admin/users`.

**Role matrix.**

| Capability                            | Admin | Accountant | Worker | Driver |
|---------------------------------------|:-----:|:----------:|:------:|:------:|
| See money figures                     | yes   | yes        | no     | no     |
| Manage vehicles / drivers / parts     | yes   | no         | yes    | no     |
| Manage transactions / loans / payroll | yes   | yes        | no     | no     |
| Reconcile / Import                    | yes   | yes        | no     | no     |
| Analytics                             | yes   | yes        | no     | no     |
| Notifications & reminders             | yes   | no         | yes    | no     |
| Manage users (`/admin/users`)         | yes   | no         | no     | no     |
| Issues                                | all   | view all   | all    | own    |

The matrix is defined in `src/lib/permissions.ts` and unit-tested in
`src/lib/permissions.test.ts`. UI gating is done by `RequireRole` /
`RequireAuth` (`src/features/auth/guards.tsx`) and by the `permissions`
object surfaced from `useAuth()`.

**Supabase Dashboard configuration.**

1. *Authentication \u2192 Providers \u2192 Email* \u2014 leave Email enabled. If you want
   invite-only access, disable **Allow new users to sign up** after the first
   Admin account is created.
2. *Authentication \u2192 URL Configuration* \u2014 make sure your production domain
   is the **Site URL** and that `https://<domain>/reset-password` is in
   **Redirect URLs** (the password-reset email links here).
3. *Authentication \u2192 Email Templates \u2192 Reset Password* \u2014 the default template
   works; make sure the action URL points to `{{ .SiteURL }}/reset-password`.

> **DB-level RLS note.** The Phase-1 migration leaves the existing
> permissive `anon_dev_policies` on operational tables unchanged \u2014 security
> is enforced at the UI layer via the role matrix above. A follow-up
> migration will tighten per-table RLS using the `current_user_role()`
> helper added in `20260427000001_rbac_profiles.sql`.

---

## 5. Environment variables reference

### Frontend (`.env`, read by Vite at build/dev time)

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | REST & Auth endpoint of the Supabase project |
| `VITE_SUPABASE_ANON_KEY` | yes | Public anon JWT \u2014 safe to ship to browser |

Any additional variable must start with `VITE_` to be exposed to the bundle.

### Edge Functions (set via `supabase secrets set`, never committed)

| Variable | Required | Purpose |
|---|---|---|
| `TWILIO_ACCOUNT_SID` | yes | Twilio SID (starts with `AC`) |
| `TWILIO_AUTH_TOKEN` | yes | Twilio auth token |
| `TWILIO_WHATSAPP_FROM` | yes | WhatsApp sender (E.164), e.g. `+14155238886` |
| `OFFICE_WHATSAPP_BCC` | no | Comma-separated list of office admin numbers, BCC'd on every send |
| `REMIND_COOLDOWN_HOURS` | no | Default `24`. Minimum hours between auto-reminders of the same kind per driver |
| `SUPABASE_URL` | auto | Injected by Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | auto | Injected by Supabase \u2014 needed to write back to `driver_reminder_queue` |

---

## 6. Useful scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server on `:5173` with HMR |
| `npm run build` | Typecheck (`tsc -b`) + production bundle in `./dist` |
| `npm run preview` | Serve the built bundle locally to test prod output |
| `npm run typecheck` | `tsc -b --noEmit` \u2014 full project typecheck |
| `npm run lint` | ESLint |
| `npm run format` | Prettier write |
| `npm test` | Vitest (watch mode). Append `-- --run` for one-shot. |
| `npm run supabase:start` | Boot local Supabase stack (Docker) |
| `npm run supabase:stop` | Tear down local stack |
| `npm run supabase:reset` | Wipe DB, re-apply all migrations, run `seed.sql` |
| `npm run supabase:types` | Regenerate `src/types/database.ts` from the live local schema |

---

## 7. Repository layout

```
.
\u251c\u2500 README.md                            \u2190 this file
\u251c\u2500 package.json                         scripts + dependencies
\u251c\u2500 vite.config.ts                       Vite config (path alias @/ \u2192 src/)
\u251c\u2500 vitest.config.ts                     Vitest (node env, no DOM)
\u251c\u2500 tailwind.config.ts                   Tailwind + shadcn tokens
\u251c\u2500 tsconfig*.json                       TS project references
\u251c\u2500 components.json                      shadcn/ui generator config
\u251c\u2500 index.html                           SPA shell
\u251c\u2500 src/
\u2502  \u251c\u2500 main.tsx                          Entry: renders <App /> into #root
\u2502  \u251c\u2500 App.tsx                           Composition root: QueryClientProvider + Router + Toaster
\u2502  \u251c\u2500 routes.tsx                        Route map (single source of truth for URLs)
\u2502  \u251c\u2500 index.css                         Tailwind base + tokens
\u2502  \u251c\u2500 vite-env.d.ts
\u2502  \u251c\u2500 components/
\u2502  \u2502  \u251c\u2500 ui/                            shadcn primitives (Button, Dialog, Badge, Input \u2026)
\u2502  \u2502  \u251c\u2500 layout/                        AppShell (nav + outlet), Header, NotificationsBell
\u2502  \u2502  \u2514\u2500 shared/                        MetricCard, SectionHeader, QueryState, FormField,
\u2502  \u2502                                      MonthNavigator, RowActions, etc.
\u2502  \u251c\u2500 features/                         one folder per domain (see section 10)
\u2502  \u2502  \u251c\u2500 dashboard/
\u2502  \u2502  \u251c\u2500 vehicles/
\u2502  \u2502  \u251c\u2500 drivers/
\u2502  \u2502  \u251c\u2500 employees/
\u2502  \u2502  \u251c\u2500 payroll/
\u2502  \u2502  \u251c\u2500 transactions/
\u2502  \u2502  \u251c\u2500 accounts/
\u2502  \u2502  \u251c\u2500 reconciliation/
\u2502  \u2502  \u251c\u2500 maintenance/
\u2502  \u2502  \u251c\u2500 parts/
\u2502  \u2502  \u251c\u2500 loans/
\u2502  \u2502  \u251c\u2500 issues/
\u2502  \u2502  \u251c\u2500 import/                        Bank-statement CSV/PDF import + auto-categorisation
\u2502  \u2502  \u251c\u2500 analytics/
\u2502  \u2502  \u2514\u2500 notifications/                 Notification engine + bell + page + reminder history
\u2502  \u251c\u2500 lib/
\u2502  \u2502  \u251c\u2500 supabase.ts                    Supabase client (reads VITE_SUPABASE_* env)
\u2502  \u2502  \u251c\u2500 queryClient.ts                 Shared TanStack QueryClient
\u2502  \u2502  \u251c\u2500 format.ts                      money(), formatDate(), \u2026
\u2502  \u2502  \u251c\u2500 date.ts                        currentMonth(), addMonths(), daysUntil(), MonthCursor
\u2502  \u2502  \u251c\u2500 sa-tax.ts                      SA PAYE/UIF math for payroll
\u2502  \u2502  \u251c\u2500 branding.ts
\u2502  \u2502  \u2514\u2500 utils.ts                       cn() (tailwind-merge + clsx)
\u2502  \u2514\u2500 types/
\u2502     \u2514\u2500 database.ts                    Hand-written row types aligned with the schema
\u2514\u2500 supabase/
   \u251c\u2500 config.toml                       local dev ports & auth config
   \u251c\u2500 seed.sql                          dev seed data (accounts, sample drivers/txs)
   \u251c\u2500 migrations/                       numbered SQL files, applied in order
   \u2514\u2500 functions/
      \u251c\u2500 enqueue-overdue-reminders/     Deno edge function \u2014 detects due/partial and inserts queue rows
      \u2514\u2500 send-driver-reminder/          Deno edge function \u2014 drains queue and calls Twilio
```

Every feature folder uses the same pattern:
- `*.tsx` \u2014 pages and dialogs (React components)
- `api.ts` \u2014 Supabase queries/mutations wrapped in `useQuery` / `useMutation`
- `*.test.ts` \u2014 pure logic tests (no React, no network)
- Occasional `helpers.ts` / `aggregation.ts` / `*-logic.ts` \u2014 pure functions
  extracted for testability

---

## 8. Core domain concepts

### 8.1 Driver types

There are **two kinds of drivers** in the system:

| Kind | Meaning | Key fields |
|---|---|---|
| **Salaried** | An employee who drives company vehicles. Paid via **Payroll**. | `driver_type = 'salaried'`, linked to an `employees` row |
| **Rental** | A gig driver renting a vehicle. Pays the company on a schedule. | `driver_type = 'rental'`, `payment_frequency`, `payment_day`, `payment_amount`, `grace_hours`, `join_date` |

Only **rental** drivers participate in the reminder / overdue pipeline. Salaried
drivers appear in Payroll and Employees only.

### 8.2 Billing periods

A rental driver's "period" is the recurring window in which a single
`payment_amount` is expected:

| `payment_frequency` | Period length | Anchor |
|---|---|---|
| `Weekly` | 7 days | `payment_day` (Mon\u2013Sun), period starts on that weekday |
| `Fortnightly` | 14 days | Monday of the week of `join_date` |
| `Monthly` | 1 calendar month | `payment_day` (1\u201331, clamped to month length) |

All period math lives in `src/features/drivers/payment-logic.ts`:
- `currentPeriodStart(driver, now)` \u2014 start of the period containing `now`
- `nextDueDate(driver, now)` \u2014 end/deadline of the current period
- `periodBounds(driver, now)` \u2014 `{ start, end }` tuple
- `sumPaymentsInPeriod(txs, start, end)` \u2014 total rental income in that window

### 8.3 Payment status (per driver, per period)

`paymentStatus(driver, lastPaidDateISO, now, paidAmount)` returns a single
object the UI can render:

```ts
type PaymentStatus = {
  tone: "paid" | "partial" | "upcoming" | "due-soon" | "overdue" | "none";
  label: string;         // short badge label, e.g. "Paid", "Owes R 600"
  detail: string;        // longer line, e.g. "Next due Fri 17 Apr"
  dueAt: Date | null;    // deadline of the current period
  paid: number;          // sum of rental payments in this period
  expected: number;      // payment_amount
  outstanding: number;   // max(expected - paid, 0)
};
```

Decision table (summary):

| Condition | Tone |
|---|---|
| `paid >= expected` | `paid` (green) |
| `0 < paid < expected` and within grace | `partial` (orange) |
| `0 < paid < expected` and past grace | `overdue` (red) + `outstanding` in message |
| `paid == 0` and within 24h of deadline | `due-soon` (amber) |
| `paid == 0` and before that window | `upcoming` (grey) |
| `paid == 0` and past `deadline + grace_hours` | `overdue` (red) |
| No schedule set | `none` |

The grace period (`grace_hours`) is per-driver. Default is 12h, configurable
in the Add/Edit Driver dialog.

### 8.4 Partial payments

When a driver pays less than `payment_amount` in the current period, they are
flagged as `partial`. The badge is orange and every surface that shows status
(driver card, dashboard, notifications, WhatsApp body) uses the outstanding
amount, not just a boolean.

The Edit Driver dialog shows a `PeriodStatusBanner` that previews the status
live: expected vs paid vs outstanding.

### 8.5 Notifications

Generated by `src/features/notifications/engine.ts` from the raw drivers +
transactions + vehicles + issues dataset. Kinds:

| Kind | Severity | Trigger |
|---|---|---|
| `rental_due_soon` | info | deadline within 24h, nothing paid yet |
| `rental_partial` | warning | some paid, still below `expected`, within grace |
| `rental_overdue` | critical | past deadline + grace OR partial past grace |
| `vehicle_service_soon` | info | odometer or calendar nearing service |
| `vehicle_license_expiring` | warning | license expiry within N days |
| `issue_overdue` | warning/critical | unresolved issues past due date |

Dismissals are persisted in `notification_dismissals` (keyed by
`kind + target_id + period_start`), so a dismissed notification does not
reappear on reload but **does** reappear in the next period.

### 8.6 Automated WhatsApp reminders

Two Edge Functions coordinate via `driver_reminder_queue`:

1. **`enqueue-overdue-reminders`** (every 15 min) \u2014 reimplements
   `paymentStatus` in Deno, scans rental drivers, inserts one queue row per
   due/partial/overdue driver (deduped by `REMIND_COOLDOWN_HOURS`).
2. **`send-driver-reminder`** (every 5 min) \u2014 selects `status='queued'`
   rows, calls Twilio's WhatsApp API, writes back
   `status='sent' | 'failed'` with the SID(s) or error message.

Message body is built from `kind + payload` \u2014 for partial/overdue it
includes the driver's name, amount owing, and deadline.

---

## 9. Data model

Migrations live in `supabase/migrations/` and are applied in filename order.
Key tables (see each `.sql` file for columns and constraints):

| Table | Purpose |
|---|---|
| `drivers` | Both salaried and rental. `driver_type`, `payment_frequency`, `payment_day`, `payment_amount`, `grace_hours`, `join_date`, `phone`, `deposit_balance`, `loan_balance`, `rating`, `status`, `assigned_vehicle`. |
| `employees` | HR master for salaried staff \u2014 salary, tax number, bank details. |
| `vehicles` | Fleet assets \u2014 make/model, registration, odometer, next_service_km / next_service_date, license_expires, status, `assigned_driver`. |
| `transactions` | Cashbook. `date`, `type` (Income/Expense), `category`, `amount`, `method`, optional `vehicle_id` / `driver_id`. Rental payments are `type='Income'` + `category='Rental Payment'` + `driver_id`. |
| `accounts` | Bank / cash accounts used for reconciliation. |
| `maintenance` | Per-vehicle services: provider, cost, odometer at service, parts used. |
| `loans` | Driver advances + repayment schedule. Balance auto-computed by a trigger. |
| `parts` | Parts purchases: supplier, qty, unit cost, running stock. |
| `issues` | Incidents & faults. `due_date`, `status`, linked to vehicle/driver. Has child tables `issue_comments` and `issue_attachments` (Storage). |
| `payslips` | Generated per-employee per-period by Payroll. PDF stored in Storage. |
| `notification_dismissals` | One row per `(user, kind, target_id, period_start)` \u2014 keeps a notification from reappearing within its period. |
| `driver_reminder_queue` | One row per WhatsApp reminder to send. States: `queued`, `sent`, `failed`. |
| `driver_payment_schedule` (optional) | Cached per-driver next-due snapshot, used when cron runs without JS. |

Views (`20260419000002_views_and_functions.sql`):
- `vehicle_profitability` \u2014 income / expenses / net per vehicle
- `cashflow_by_category` \u2014 signed cashflow per category / month
- `expense_breakdown` \u2014 unsigned expense totals per category
- `cashflow_monthly` \u2014 12-month trend used by the dashboard chart
- `vehicle_alerts` \u2014 upcoming service / insurance / license renewals

**RLS** (`20260419000003_rls_policies.sql`): at present, every authenticated
user can read/write every row. This is deliberate for a single-tenant office
install. Tighten per-role when multi-tenant or clerk/manager/admin splits are
introduced.

**Storage buckets**:
- `issue-attachments` \u2014 photos / docs attached to issues
- `payslips` \u2014 generated payroll PDFs

---

## 10. Feature-by-feature guide

Every page below lives under `src/features/<folder>/` and is mounted in
`src/routes.tsx`.

### Dashboard (`/`)
- `DashboardPage.tsx` \u2014 KPIs, cashflow chart, expense split, upcoming items.
- Tile: **"Rental Payments this week"** (paid / partial / overdue counts,
  clickable to `/drivers`).
- Upcoming attention card lists service-due vehicles and issue deadlines.

### Vehicles (`/vehicles`, `/vehicles/:id`)
- List + add dialog. Detail page tabs: **Overview**, **Maintenance**,
  **Issues**, **Profitability**.
- Assigning a driver updates `vehicles.assigned_driver` and mirrors on
  `drivers.assigned_vehicle`.

### Drivers (`/drivers`)
- Card grid of rental + salaried drivers.
- Each rental card shows: status badge, "Rent status" line, outstanding
  amount (if any), next due date, WhatsApp quick-send button.
- `AddDriverDialog` doubles as the edit dialog; shows a `PeriodStatusBanner`
  in edit mode.

### Employees (`/employees`)
- HR master for salaried staff. Drives the Payroll page.

### Payroll (`/payroll`)
- Monthly navigator; generates payslips with SA PAYE/UIF math
  (`src/lib/sa-tax.ts`).
- `BulkPayRunDialog` generates everyone at once; `PayNowDialog` pays a single
  person. `YearEndSummaryDialog` produces an IRP5-style annual summary.
- PDFs built with `jsPDF` + `jspdf-autotable`, saved to the `payslips` bucket.

### Transactions / Cashbook (`/transactions`)
- Add/edit any income or expense. Category dropdown is loaded from
  `features/transactions/categories.ts`.
- Rental payments: `type='Income'`, `category='Rental Payment'`, link to a
  driver \u2014 this is what `paymentStatus` sums.

### Accounts (`/accounts`)
- Bank/cash account master data used by reconciliation.

### Reconciliation (`/reconcile`)
- Match imported bank-statement rows against transactions. Lives next to the
  Import page.

### Maintenance (`/maintenance`)
- Per-vehicle service log. Parts used pull from `parts`.

### Parts (`/parts`)
- Stock log. Each purchase is a row; running total computed in the view.

### Loans (`/loans`)
- Driver advances with repayment schedule. Balance auto-updates on new
  repayment rows.

### Issues (`/issues`)
- Ticketing for incidents/faults. Attachments go to Storage; comments to
  `issue_comments`. Overdue issues surface on the Dashboard banner.

### Import (`/import`)
- Parses bank-statement CSV/PDF, auto-categorises via `categorize.ts` using
  learned rules (`rulesApi.ts`). You confirm; the app inserts `transactions`.

### Analytics (`/analytics`)
- Aggregations over transactions: profit by vehicle, category breakdown,
  monthly trend.

### Notifications (`/notifications`, bell in header)
- Engine runs on every query refresh. The bell shows count; the page shows
  grouped items with dismiss buttons and a per-driver status breakdown.
- `RemindersPage` shows the history of WhatsApp sends (from
  `driver_reminder_queue`).

---

## 11. Testing, linting, typechecking

```bash
npm test              # Vitest watch mode
npm test -- --run     # one-shot
npm run typecheck     # tsc -b --noEmit (fast, no output files)
npm run lint          # ESLint
npm run format        # Prettier write
npm run build         # typecheck + Vite production bundle (catches real errors)
```

Tests are **pure logic only** \u2014 no DOM/RTL setup. Every testable module sits
next to its source as `*.test.ts`. Current coverage highlights:

| File | What it covers |
|---|---|
| `src/features/drivers/payment-logic.test.ts` | period math, `paymentStatus` across all tones, partial payments |
| `src/features/notifications/engine.test.ts` | generation of rental_due_soon / partial / overdue / vehicle / issue alerts |
| `src/features/payroll/year-end.test.ts` | 12-month aggregation for IRP5 summary |
| `src/features/payroll/bank-csv.test.ts` | payout CSV format |
| `src/features/payroll/pdf.test.ts` | payslip table shape |
| `src/features/transactions/categories.test.ts` | category list integrity |
| `src/features/issues/helpers.test.ts` | overdue classification |
| `src/features/dashboard/aggregation.test.ts` | KPI math |
| `src/features/analytics/aggregation.test.ts` | analytics aggregations |

Before pushing:
```bash
npm run typecheck && npm test -- --run && npm run build
```

---

## 12. Troubleshooting

**Dev server crashes with `VITE_SUPABASE_URL is not defined`**
Your `.env` is missing or the vars are not prefixed with `VITE_`. Copy
`.env.example` and paste the output of `supabase status`.

**`supabase start` fails with "port already in use"**
A previous stack is still up. Run `supabase stop` and retry. If that fails,
`docker ps` and kill the dangling container.

**`supabase db reset` wipes my data**
That is its job. Use `supabase db push` to apply new migrations without
wiping. Back up via `supabase db dump -f backup.sql` if needed.

**Driver card shows "Overdue" but the driver paid today**
Check the transaction: it must be `type='Income'`, `category='Rental
Payment'`, `driver_id` pointing to *this* driver, and `date` within the
current period. Mis-categorised payments are invisible to the engine.

**"Partial" badge stuck on after full payment**
`paymentStatus` sums transactions in the current period. If the full
`payment_amount` is reached, the badge flips to "Paid". Hard-reload the
browser to bust React Query cache; otherwise wait for the next poll.

**WhatsApp reminders not sending in production**
1. `supabase functions logs send-driver-reminder --project-ref <ref>` \u2014 look
   for Twilio 4xx errors (unjoined sandbox, unapproved template, bad
   `TWILIO_WHATSAPP_FROM`).
2. Verify `pg_cron` jobs exist:
   `select * from cron.job;`
   `select * from cron.job_run_details order by start_time desc limit 10;`
3. Check queue state in Studio:
   `select status, count(*) from driver_reminder_queue group by status;`

**404 on `notification_dismissals` or `driver_reminder_queue`**
Those tables are created by later migrations. Run `supabase db push` (prod)
or `npm run supabase:reset` (local) to apply them.

**Types drift from schema after a migration**
Run `npm run supabase:types` (with the local stack running) and commit the
updated `src/types/database.ts`.

**"Old notifications keep reappearing after I dismiss them"**
Dismissals are keyed by `(kind, target_id, period_start)`. A new period (new
week / fortnight / month) starts a fresh dismissal scope \u2014 this is
intentional so you see each period's status.

---

## 13. Where to look for \u2026

| Task | File(s) |
|---|---|
| Change period math (weekly / fortnightly / monthly) | `src/features/drivers/payment-logic.ts` |
| Change how "paid" / "partial" / "overdue" is decided | `src/features/drivers/payment-logic.ts` \u2192 `paymentStatus` |
| Change the driver card layout or badges | `src/features/drivers/DriversPage.tsx` |
| Change the edit-driver status banner | `src/features/drivers/AddDriverDialog.tsx` \u2192 `PeriodStatusBanner` |
| Change what the notification bell / page shows | `src/features/notifications/engine.ts`, `NotificationsPage.tsx` |
| Change the WhatsApp message wording | `supabase/functions/send-driver-reminder/index.ts` \u2192 `buildMessage` |
| Change the cron schedule | `supabase/functions/send-driver-reminder/README.md` (SQL block) |
| Change the dashboard KPIs / tiles | `src/features/dashboard/DashboardPage.tsx` |
| Add a new page / route | `src/routes.tsx` + new folder under `src/features/` |
| Add a new category (e.g. expense type) | `src/features/transactions/categories.ts` |
| Add a new table or column | New file `supabase/migrations/<timestamp>_description.sql` + update `src/types/database.ts` |

---

## 14. Company profile

- **Company:** Lamila Transport and Logistics
- **Supabase project ref:** `qqylaucpvwvuvlbyfumb`
- **Default grace period:** 12 hours (per-driver override in the dialog)
- **WhatsApp provider:** Twilio (Sandbox for dev, Business Sender for prod)
# fleetbooks
