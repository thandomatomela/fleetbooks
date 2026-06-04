# Fleet Books — Code Guide

This file explains **how the code is organised and what each piece does**.
For setup/deployment see `README.md`; for the WhatsApp pipeline specifically
see `supabase/functions/send-driver-reminder/README.md`. This guide is
intended for someone who wants to read, modify or extend the source.

Table of contents:
1. [App composition (how the app boots)](#1-app-composition)
2. [Routing](#2-routing)
3. [Library layer (`src/lib`)](#3-library-layer)
4. [Type layer (`src/types/database.ts`)](#4-type-layer)
5. [Feature folders — the repeating pattern](#5-feature-folders--pattern)
6. [Deep dive: drivers & payment logic](#6-drivers--payment-logic)
7. [Deep dive: notifications](#7-notifications)
8. [Deep dive: WhatsApp reminder pipeline](#8-whatsapp-reminder-pipeline)
9. [Deep dive: transactions & the cashbook](#9-transactions)
10. [Deep dive: payroll](#10-payroll)
11. [Deep dive: dashboard & analytics](#11-dashboard--analytics)
12. [Deep dive: import (bank statements)](#12-import)
13. [Data flow: from click to database](#13-data-flow)
14. [Extending the app (common recipes)](#14-extending)

---

## 1. App composition

Boot order — **every piece of the frontend is wired up in three files**:

```
src/main.tsx          ← entry point (hooked by index.html via <script type="module">)
src/App.tsx           ← thin wrapper: <AppRoutes />
src/routes.tsx        ← route map
```

### `src/main.tsx`

```tsx
<StrictMode>
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
</StrictMode>
```

Five providers, in order:

| Provider | Why it's there |
|---|---|
| `StrictMode` | Double-invokes effects in dev to surface side-effect bugs. No effect in prod. |
| `QueryClientProvider` | Shares the TanStack `queryClient` (defined in `src/lib/queryClient.ts`) across every `useQuery`/`useMutation` in the tree. |
| `BrowserRouter` | React-Router v6 history API. All routes are declared inside. |
| `AuthProvider` | Loads the Supabase session + matching `profiles` row, exposes `useAuth()` (`session`, `profile`, `role`, `permissions`, `signOut`). Lives below the router so guards can `useNavigate`/`useLocation`. |
| `<Toaster />` | `sonner` toast host — every feature can call `toast.success(...)` / `toast.error(...)` and it lands top-right. |

### `src/App.tsx`

Trivial — just renders `<AppRoutes />`. Kept as a separate file so the shape
of the composition root is obvious (and so you can add error boundaries /
auth gates here later without touching `main.tsx`).

### `src/routes.tsx`

Declares every URL the app responds to. The shape is **public auth routes
+ one authenticated layout route (`AppShell`) wrapped in `RequireAuth`,
each protected page wrapped in a `<Gate permission=...>`**:

```tsx
<Routes>
  <Route path="/login"           element={<LoginPage />} />
  <Route path="/signup"          element={<SignupPage />} />
  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
  <Route path="/reset-password"  element={<ResetPasswordPage />} />
  <Route path="/forbidden"       element={<ForbiddenPage />} />

  <Route element={<RequireAuth><AppShell /></RequireAuth>}>
    <Route index element={<DashboardPage />} />
    <Route path="vehicles"     element={<Gate permission="canViewVehicles"><VehiclesPage /></Gate>} />
    <Route path="transactions" element={<Gate permission="canViewFinance"><TransactionsPage /></Gate>} />
    ...
    <Route path="admin/users"  element={<Gate permission="canManageUsers"><UsersAdminPage /></Gate>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route>
</Routes>
```

- `RequireAuth` redirects to `/login` when there's no session and renders a
  spinner while the profile is loading.
- `Gate` is a thin wrapper around `RequireRole` that checks a single
  permission flag from `src/lib/permissions.ts`; failures redirect to
  `/forbidden`.
- `AppShell` renders the header/nav and a React-Router `<Outlet />`. Every
  page slots into that outlet.
- The catch-all `*` redirects any unknown URL to `/`. Important: the
  production host must also serve `index.html` for unknown URLs (the
  "SPA fallback").

#### Auth & permissions

- `src/features/auth/AuthProvider.tsx` \u2014 loads the Supabase session and the
  user's `public.profiles` row on mount and on every `onAuthStateChange`.
  Exposes `useAuth()` returning `{ session, profile, role, permissions,
  isLoading, signOut, refreshProfile }`.
- `src/features/auth/guards.tsx` \u2014 `RequireAuth` and `RequireRole`. Use
  `RequireRole` either with `roles={[\"Admin\", ...]}` or
  `permission=\"canSeeMoney\"`.
- `src/lib/permissions.ts` \u2014 pure `permissionsFor(role)` returning the flag
  set used by routes, the nav, and individual components (e.g. the
  Dashboard hides money tiles when `canSeeMoney` is `false`). The 4-role
  matrix is unit-tested in `src/lib/permissions.test.ts`.
- The first signup is auto-promoted to **Admin** by the
  `on_auth_user_created` trigger in
  `supabase/migrations/20260427000001_rbac_profiles.sql`. All subsequent
  signups default to **Worker** until an Admin promotes them from
  `/admin/users`.

### `AppShell` (`src/components/layout/AppShell.tsx`)

Renders three things:
- A sticky top header with the brand block.
- A nav of top-level links and dropdown groups (Fleet / People / Finance),
  built from a declarative `navEntries` array — add a link by adding an
  entry, not by editing JSX.
- A `<NotificationsBell />` that reads `useNotificationCount()` (see
  §7) and shows a red badge if any critical alerts exist.

`leafIsActive(to, pathname)` handles the `/vehicles` → `/vehicles/:id`
highlighting so the group stays "active" on detail pages.

---

## 2. Routing

- All URLs live in `src/routes.tsx`. Treat it as the single source of truth.
- Routes are **flat**: every page is a sibling under `AppShell`. No nested
  layouts (yet) — keeps the mental model simple.
- `VehicleDetailPage` is the only page that reads a route param (`:id`).
  It uses `useParams()` and fetches the specific vehicle via TanStack Query.
- The `/admin/reminders` route hosts the WhatsApp send history
  (`RemindersPage`) and is intentionally not in the main nav — treat it as
  an admin/debug surface.

---

## 3. Library layer

`src/lib/` holds **pure utilities** that have no feature-specific knowledge.
Every feature imports from here; nothing in `lib/` imports from features.

| File | Exports | When to use |
|---|---|---|
| `supabase.ts` | `supabase` client | Only inside `api.ts` files. Never import directly from a component. |
| `queryClient.ts` | `queryClient` | Configured once. Default `staleTime: 30s`, `retry: 1`, no refetch on window focus. |
| `format.ts` | `money()`, `km()`, `formatDate()` | All currency is `en-ZA` ZAR. All dates are short `en-ZA`. Never hand-format money in a component — call `money()`. |
| `date.ts` | `MonthCursor`, `currentMonth`, `startOfMonth`, `endOfMonth`, `addMonths`, `daysInMonth`, `dateInMonth`, `daysUntil`, `formatMonthLabel`, `formatClock`, `formatLongDate` | **All month math.** Payroll + analytics + dashboard rely on `MonthCursor` being `{year, month}` where month is 1-12. Dates are treated as local-time to match what the user sees. |
| `sa-tax.ts` | SA PAYE / UIF calculators | Used only by payroll. |
| `branding.ts` | Company name constant(s) | Centralises brand strings. |
| `utils.ts` | `cn()` | `tailwind-merge` + `clsx`. Always use `cn()` to combine Tailwind class strings so conflicts resolve correctly. |


### Why `supabase` is wrapped in `useQuery` everywhere

The app never awaits Supabase calls inside components directly. The pattern
is always:

1. `api.ts` defines `async function fetchX(): Promise<Row[]>` calling
   `supabase.from(...)`.
2. `api.ts` exports a hook `useX()` wrapping that fetch in `useQuery`.
3. Components call `useX()` and get `{ data, isLoading, isError }`.

Benefits: caching, deduping, automatic refetch on mutation, retry handling.
Every feature follows the same shape.

### The `queryKeys` convention

Each feature's `api.ts` exports a `xxxKeys` object:

```ts
export const driverKeys = {
  all: ["drivers"] as const,
  list: () => [...driverKeys.all, "list"] as const,
};
```

All queries under that feature use keys derived from it, so
`qc.invalidateQueries({ queryKey: driverKeys.all })` invalidates every
driver-related cache entry in one line.

---

## 4. Type layer

`src/types/database.ts` is **hand-written** to match the SQL migrations.

It exports:
- Enums as string-literal unions — `DriverStatus`, `DriverType`,
  `PayFrequency`, `ReminderStatus`, etc.
- One `XxxRow` interface per table — `DriverRow`, `VehicleRow`,
  `TransactionRow`, `NotificationDismissalRow`, `DriverReminderRow`, …

Two things to know:

1. **`DriverRow.type` is `'Rental' | 'Salaried'`**, not `driver_type`. The
   SQL column is `type`. The rental-payment engine filters with
   `d.type !== "Rental"`.
2. **Rental schedule fields** live directly on `DriverRow`:
   `payment_frequency`, `payment_day`, `payment_amount`, `grace_hours`.
   `payment_day` semantics change with `payment_frequency`:
   - `Weekly` / `Fortnightly` → ISO weekday, Mon=1 … Sun=7.
   - `Monthly` → day-of-month (1-31), clamped to month length.

Keep this file in sync after migrations. Run `npm run supabase:types` to
regenerate from the live schema when you want a machine-checked version —
but most of the current code imports from the hand-written types.

---

## 5. Feature folders — pattern

Every folder under `src/features/<name>/` follows the same shape:

```
<name>/
  <Name>Page.tsx        ← top-level page component (default exported route target)
  Add<Name>Dialog.tsx   ← create/edit modal (forms live here, not on the page)
  api.ts                ← Supabase calls + query keys + typed hooks
  *-logic.ts            ← pure helpers, unit-tested (where useful)
  *.test.ts             ← Vitest tests for the pure helpers
```

The contract between these files:

- **Pages** render layout + call `useXxx()` hooks from `api.ts`. They do
  **not** touch Supabase directly.
- **Dialogs** use `react-hook-form` + `zod`, call `useCreateXxx()` /
  `useUpdateXxx()` mutations, and `toast` on success/failure.
- **`api.ts`** is the only place that imports from `@/lib/supabase`. It
  exports strictly-typed hooks.
- **`*-logic.ts`** contains pure functions. No React, no network, no
  Supabase. These are the files that get test coverage.

Why this matters: when you want to **change business logic** you usually
only touch a `*-logic.ts` file (and its test). When you want to **change
the UI** you touch the Page or Dialog. When you want to **change a
query/mutation** you touch `api.ts`. No cross-cutting edits.

---

## 6. Drivers & payment logic

This is the most complex domain in the app. Four files cover it:

- `src/features/drivers/payment-logic.ts` — pure math
- `src/features/drivers/payment-logic.test.ts` — its tests
- `src/features/drivers/DriversPage.tsx` — renders driver cards
- `src/features/drivers/AddDriverDialog.tsx` — create/edit form + status banner

### `payment-logic.ts` — the anchor

Every rental driver has a **billing period**. The period has a `start` and
a `dueDate`; you're "covered" if you've paid at least `payment_amount`
inside that window.

Key exports (all pure, no side effects):

| Function | Returns | Used by |
|---|---|---|
| `currentPeriodStart(driver, asOf)` | `Date \| null` | Sum payments, compute status |
| `lastDueDate(driver, asOf)` | `Date \| null` | Deadline of the current period |
| `nextDueDate(driver, asOf)` | `Date \| null` | UI countdown (strictly future) |
| `computeOverdue(driver, paid, now)` | `OverdueResult \| null` | Raw numbers (covered / partial / overdue / outstanding) |
| `paidInCurrentPeriod(driver, txs, now)` | `number` | Sum of "Rental Payment" income in this period |
| `paidInCurrentPeriodByDriver(drivers, txs, now)` | `Map<id, number>` | Bulk variant — one pass over txs |
| `paymentStatus(driver, paid, now)` | `PaymentStatus` | **The single function the UI consumes** — tone + label + detail |
| `formatDueRelative(dueAt, now)` | `string` | e.g. "2 days overdue" |

### Period anchors (exactly as implemented)

- **Weekly**: period starts on the Monday of `asOf`'s ISO week. The due
  date inside that week is `start + (payment_day - 1)` days. Consequence:
  `payment_day` determines the **deadline within the week**, not when the
  period starts.
- **Fortnightly**: period anchor is the Monday of `join_date`'s ISO week;
  the app then walks forward in 14-day blocks until it passes `asOf`,
  then steps one block back. So two fortnightly drivers with different
  `join_date`s may legitimately be in different 14-day windows.
- **Monthly**: period starts on the 1st of `asOf`'s calendar month; due
  date is `payment_day` clamped to the last valid day of that month
  (e.g. `payment_day = 31` in February → 28th/29th).

### Due-time anchor (12:00) and the grace clock

`lastDueDate` returns **12:00 (noon) on the due day**, not midnight. The
`grace_hours` clock is measured from that noon anchor:

```
hoursOverdue = (now - dueAtNoon) / 1h
pastGrace    = hoursOverdue > (grace_hours ?? 12)
```

With the default `grace_hours = 12`, a driver becomes overdue at **midnight
at the end of the due day** (noon + 12h). If you set `grace_hours = 0`,
they're overdue as soon as 12:00 passes without payment. If you set
`grace_hours = 24`, they're overdue at noon the day *after* the due day.

`formatDueRelative` compares `startOfDay(dueAt)` to `startOfDay(now)` so the
noon anchor doesn't shift the calendar-day label ("due today" stays "due
today" until midnight rolls over).


### `paymentStatus` decision ladder (first match wins)

```
expected = driver.payment_amount  (or null)
covered  = expected != null ? paid >= expected : paid > 0
partial  = !covered && paid > 0 && expected != null
pastGrace= hoursOverdue > (driver.grace_hours ?? 12)
overdue  = !covered && !partial && pastGrace
```

| Condition | `tone` | Typical label |
|---|---|---|
| `covered` | `paid` | "Paid this period" |
| `partial` (any time) | `partial` | "Owes R 600" |
| `overdue` | `overdue` | "Overdue" (+ hours past due + outstanding) |
| within 24h of `dueAt`, nothing paid | `due-soon` | "Due Fri 17 Apr" |
| future `dueAt`, nothing paid | `upcoming` | "Due Fri 17 Apr" |
| no schedule configured | `none` | "No schedule" |

Note: `partial` does **not** become `overdue` in `computeOverdue` — it keeps
its own tone. The notification engine, however, will emit a warning for
`partial` once it's past grace (see §7).

### `DriversPage.tsx`

Card grid. Each card reads `paymentStatus(d, paid, now)` and renders:
- **Badge** in the top-right with the status tone.
- **Rent status row** with `status.detail`.
- **WhatsApp quick-send button** that calls `useEnqueueReminder()` with
  `kind: "rental_payment_overdue"` and the current `paid/expected/outstanding`
  in `payload`.
- **Edit button** that opens `AddDriverDialog` pre-filled.

### `AddDriverDialog.tsx`

- React-hook-form + zod schema. `type` field is a segmented `Rental /
  Salaried` switch.
- Salaried drivers are linked to an existing `employees` row via
  `employee_id` and show a reduced field set.
- Rental drivers expose `payment_frequency`, `payment_day`,
  `payment_amount`, `grace_hours`.
- In **edit mode** (when a `driver` prop is passed), the dialog computes
  `paidInCurrentPeriod` + `paymentStatus` and renders a
  `<PeriodStatusBanner>` above the form (colour-coded border/bg by tone).
  This is how the banner you asked for is wired up — the banner function
  is a local component at the bottom of the same file.

---

## 7. Notifications

Three files:

- `engine.ts` — pure computation
- `api.ts` — Supabase hooks for `notification_dismissals` and
  `driver_reminder_queue`
- `useNotifications.ts` — React hook that glues them together
- `NotificationsPage.tsx` / `RemindersPage.tsx` — UI
- `AppShell.tsx` (indirectly) — shows the bell badge

### `engine.ts` — `computeNotifications(input)`

Inputs: `{ vehicles, drivers, issues, transactions, now? }`. Output: a
sorted `Notification[]` ranked by severity (critical > warning > info),
then oldest-first within a tier.

It emits these kinds:

| Kind | Severity | Rule |
|---|---|---|
| `service_due` | critical/warning | odometer past (or within 500 km of) `next_service_km` |
| `license_expiring` | critical/warning | `license_due` in the past / within 30 days |
| `insurance_expiring` | critical/warning | `insurance_due` in the past / within 30 days |
| `issue_critical_open` | critical | issue with `priority === "Critical"` and status in `{Open, In Progress}` |
| `issue_overdue` | critical/warning | issue past its `due_date` (severity follows issue priority) |
| `rental_overdue` | critical | rental driver whose `computeOverdue().overdue === true` |
| `rental_partial` | warning | rental driver with `partial === true` **and** past grace |

Rental checks skip drivers where `type !== "Rental"` or `status !==
"Active"` so suspended/inactive drivers never raise alerts.

### `api.ts` — dismissals

- **`notification_dismissals`** has a single column `notification_key`
  (plus timestamps). A dismissal is "remembered" by that key.
- **`dismissalKeyFor(n)`** (in `useNotifications.ts`) builds the key as
  `` `${n.id}@${n.timestamp}` ``. Because `timestamp` moves forward as
  the driver moves into a new period (new `dueAt`) or the issue crosses
  another due-date threshold, dismissals naturally expire — a new period
  produces a new key and the notification reappears.
- Both `useNotificationDismissals` and `useDriverReminders` tolerate a
  missing table (warn and return `[]`) so the app still renders if the
  migration hasn't been pushed yet.

### `useNotifications.ts`

Single hook that:
1. Pulls vehicles + drivers + issues + transactions from their existing
   TanStack caches (so there's no extra network call when the bell opens).
2. Runs `computeNotifications`.
3. Filters out anything whose `dismissalKeyFor` is in
   `notification_dismissals`.
4. Returns `{ notifications, dismissedKeys, isLoading, isError, error }`.

`useNotificationCount()` is a thin wrapper used by the bell badge.

### Pages

- **`NotificationsPage`** renders grouped lists (critical first) with
  dismiss buttons. Dismissing calls `useDismissNotification()` which
  upserts into `notification_dismissals`.
- **`RemindersPage`** (route `/admin/reminders`) shows the last 500 rows
  from `driver_reminder_queue` with their status (`queued`/`sent`/
  `failed`/`cancelled`), `provider_msg_id`, and any error — useful for
  debugging the WhatsApp pipeline.

---

## 8. WhatsApp reminder pipeline

Two Deno Edge Functions (`supabase/functions/`), one table
(`driver_reminder_queue`), one cron schedule. They work together but are
independent — if one fails the other still works.

### `enqueue-overdue-reminders/index.ts` (every 15 min)

1. Loads all `Rental` + `Active` drivers with a schedule.
2. Loads rental-payment transactions from the past 90 days.
3. **Reimplements the same period math** as `payment-logic.ts` in Deno
   (startOfDay, isoWeekday, mostRecentWeekday, clampMonthDay). When you
   change the frontend logic, you must mirror it here.
4. For each overdue-past-grace driver without a recent queued/sent
   reminder of the same `kind`, inserts a row into
   `driver_reminder_queue` with the payload:
   ```json
   {
     "driver_name": "…",
     "due_at": "2026-04-17T14:00:00Z",
     "hours_overdue": 37,
     "paid": 400,
     "expected": 1000,
     "outstanding": 600
   }
   ```
5. `REMIND_COOLDOWN_HOURS` (default 24) guards against re-queueing the
   same driver repeatedly inside one period.


### `send-driver-reminder/index.ts` (every 5 min)

1. Selects up to N rows from `driver_reminder_queue` where
   `status = 'queued'` and `due_at <= now()`.
2. For each row:
   - Builds the **recipient list**: primary `phone` + any
     `payload.recipients[]` + `OFFICE_WHATSAPP_BCC` secret, deduped and
     normalised to E.164.
   - Builds the **message body** from `kind + payload` via the local
     `buildMessage()` function. For `rental_payment_overdue`, the body
     includes the outstanding balance when `payload.outstanding > 0`,
     otherwise falls back to the full expected amount.
   - POSTs to Twilio's REST API (`/Messages.json`) with `Body`,
     `From=whatsapp:+<num>`, `To=whatsapp:+<num>`. For production
     Business senders you switch to `ContentSid` + `ContentVariables`
     (see the function's README).
3. Flips the row to `sent` (storing Twilio SID(s) in `provider_msg_id`)
   or `failed` (storing the error in `error`). Partial success (some
   recipients ok, some not) still marks `sent` but records the last
   error.

### Why two functions

Separation of concerns. The detector is cheap; the sender is the only
thing that can hit Twilio rate limits or fail due to Twilio outages.
Decoupling them via the queue means a Twilio blip doesn't stop detection,
and a cron hiccup on one schedule doesn't break the other.

---

## 9. Transactions

`src/features/transactions/`

- **`api.ts`** exposes `useTransactions`, `useCreateTransaction`, etc. The
  table is `transactions` with columns: `tx_date`, `type` (`Income`/
  `Expense`), `category`, `amount`, `method`, optional `vehicle_id`,
  optional `driver_id`, plus `description` and `account_id`.
- **`categories.ts`** is the single source of truth for category names.
  Income and expense categories are split; `Rental Payment` is the magic
  string the rental engine looks for. Changing it here breaks the driver
  status engine — do it in both places or change the filter in
  `payment-logic.ts`/`engine.ts`.
- **`TransactionsPage.tsx`** is a filterable month-scoped table driven by
  `MonthCursor` helpers from `@/lib/date`.
- **`AddTransactionDialog.tsx`** is a zod-validated form. When
  `type === Income` and `category === Rental Payment` the form also
  requires `driver_id` — that's what keeps the engine's sum logic correct.

---

## 10. Payroll

`src/features/payroll/`

- **`aggregation.ts`** groups payslips/employees by month. Used by
  `PayrollPage` and the year-end summary.
- **`sa-tax.ts`** (in `src/lib/`) computes PAYE and UIF for a given gross
  and period. Pure math, fully unit-tested.
- **`pdf.ts`** renders a single payslip PDF via `jsPDF` +
  `jspdf-autotable`. `year-end-pdf.ts` does the annual IRP5-style summary.
- **`bank-csv.ts`** turns a pay-run into a bank-upload CSV.
- **`BulkPayRunDialog.tsx`** pays every active employee for a selected
  month. `PayNowDialog.tsx` pays one. Both insert `payslips` rows and
  upload the generated PDF to the `payslips` Storage bucket.

Payroll is self-contained — it reads `employees` and writes `payslips` +
`transactions` (as the "Salaries" expense). Nothing in the rental-payment
world touches it.

---

## 11. Dashboard & analytics

### Dashboard (`src/features/dashboard/`)

- **`DashboardPage.tsx`** composes KPIs and charts.
- **`aggregation.ts`** computes the KPIs (income / expense / net, rental
  payment split paid/partial/overdue, counts). Tested in
  `aggregation.test.ts`.
- **`CashflowChart.tsx`** and **`DailyCashflowChart.tsx`** are Recharts
  wrappers; they take already-shaped data.
- **`ExpenseSplitChart.tsx`** renders the expense pie.
- **`UpcomingAttention.tsx`** surfaces vehicles needing service and
  overdue issues — a light re-run of notification data focused on ops.

### Analytics (`src/features/analytics/`)

- **`aggregation.ts`** does heavier rollups (profitability per vehicle,
  per category, 12-month trend) driven by the SQL views created in
  `supabase/migrations/20260419000002_views_and_functions.sql`.

---

## 12. Import (bank statements)

`src/features/import/` is the CSV/PDF bank-statement ingestion pipeline.

- **`parser.ts`** reads a raw file and produces an array of candidate
  transactions (date, description, amount, direction).
- **`categorize.ts`** applies rules (built-in + learned) to each candidate
  to guess category, vehicle, driver, account.
- **`matcher.ts`** compares candidates against existing transactions so
  duplicates can be flagged.
- **`rulesApi.ts`** persists learned categorisation rules back to the DB
  so next time a similar description auto-matches.
- **`ImportPage.tsx`** is the wizard: upload → review → confirm. On
  confirm, the chosen candidates are bulk-inserted into `transactions`.

---

## 13. Data flow: from click to database

A typical user action — "mark a driver paid" — flows like this:

```
User clicks "Add transaction" on /transactions
        │
        ▼
AddTransactionDialog (form: RHF + zod validation)
        │ on submit
        ▼
useCreateTransaction().mutate(values)    ← from transactions/api.ts
        │
        ▼
supabase.from("transactions").insert(values)
        │ onSuccess
        ▼
queryClient.invalidateQueries({ queryKey: ["transactions"] })
        │ every feature that reads transactions refetches:
        ▼
┌───────────────────────┬──────────────────────┬────────────────────────┐
│ TransactionsPage      │ DriversPage          │ useNotifications       │
│ (list updates)        │ (paymentStatus       │ (engine.ts reruns,     │
│                       │  recomputes tone)    │  overdue notification  │
│                       │                      │  disappears)           │
└───────────────────────┴──────────────────────┴────────────────────────┘
```

Key takeaway: **no component updates state by hand**. Everything is
derived from the server cache; mutations invalidate that cache; React
re-renders. That's also why the "Partial" badge flips to "Paid" the
instant you add the missing transaction.


---

## 14. Extending the app (common recipes)

### Add a new page

1. Create `src/features/<name>/<Name>Page.tsx` with a default named export.
2. Create `src/features/<name>/api.ts` mirroring an existing feature:
   ```ts
   export const xKeys = { all: ["x"] as const };
   async function fetchX() { /* supabase.from("x").select("*") */ }
   export function useX() { return useQuery({ queryKey: xKeys.all, queryFn: fetchX }); }
   ```
3. Register the route in `src/routes.tsx`:
   ```tsx
   <Route path="x" element={<XPage />} />
   ```
4. Add a nav entry in `src/components/layout/AppShell.tsx` (under the
   matching group or at top level).

### Add a new table

1. Create a migration: `supabase/migrations/<YYYYMMDDHHMMSS>_add_x.sql`.
2. `supabase db push` (prod) or `npm run supabase:reset` (local).
3. Add the interface in `src/types/database.ts`.
4. Write `api.ts` hooks for it.

### Change a category label

Edit `src/features/transactions/categories.ts`. If you change the string
`"Rental Payment"`, also update:
- `src/features/drivers/payment-logic.ts` → filter in `paidInCurrentPeriod`
- `src/features/notifications/engine.ts` → filter in `lastRentalPaymentByDriver`
- `supabase/functions/enqueue-overdue-reminders/index.ts` → SQL filter

### Change the WhatsApp message

Only one place: `supabase/functions/send-driver-reminder/index.ts` →
`buildMessage(kind, payload)`. Redeploy with `supabase functions deploy
send-driver-reminder`.

### Change the overdue / partial / grace logic

Exactly **three places** stay in lockstep:
1. `src/features/drivers/payment-logic.ts` (frontend)
2. `src/features/drivers/payment-logic.test.ts` (add a case)
3. `supabase/functions/enqueue-overdue-reminders/index.ts` (Deno mirror)

If you skip #3, the UI will show the right status but the cron will
enqueue based on the old rules.

### Add a new notification kind

1. Add the kind to `NotificationKind` in
   `src/features/notifications/engine.ts`.
2. Push rows for it inside `computeNotifications`.
3. Add an icon/colour branch in `NotificationsPage.tsx` if the existing
   severity styling isn't enough.
4. Add a test case in `engine.test.ts`.

### Change the dashboard KPI set

- The math: `src/features/dashboard/aggregation.ts`.
- The tiles: `src/features/dashboard/DashboardPage.tsx`.
- The shared tile component: `src/components/shared/MetricCard.tsx`.

### Add fields to the driver dialog

- Schema: add to the zod schema at the top of
  `src/features/drivers/AddDriverDialog.tsx`.
- Form: add a `<FormField>` in the JSX.
- Persistence: add to `CreateDriverInput` in `src/features/drivers/api.ts`
  and include it in the insert/update payload.
- Type: add to `DriverRow` in `src/types/database.ts` + migration.

---

## Appendix A — Cheat sheet

| I want to … | Touch this |
|---|---|
| Change how "paid/partial/overdue" is decided | `src/features/drivers/payment-logic.ts` + `.test.ts` + `supabase/functions/enqueue-overdue-reminders/index.ts` |
| Change the status banner in the edit dialog | `src/features/drivers/AddDriverDialog.tsx` → `PeriodStatusBanner` |
| Change a badge colour | `src/components/ui/badge.tsx` + the `tone` → class map in `DriversPage` / `NotificationsPage` |
| Change the WhatsApp body | `supabase/functions/send-driver-reminder/index.ts` → `buildMessage` |
| Change the cron schedule | SQL block in `supabase/functions/send-driver-reminder/README.md` |
| Change what the bell counts | `src/features/notifications/engine.ts` (what's emitted) or `useNotifications.ts` (what's filtered) |
| Add a new category | `src/features/transactions/categories.ts` |
| Change ZAR formatting | `src/lib/format.ts` |
| Change the default `grace_hours` | `src/features/drivers/payment-logic.ts` (fallback `?? 12`) + `CreateDriverInput` default |

---

## Appendix B — Testing map

Every pure module has a sibling test file. Run `npm test -- --run` to
execute them all.

| Module | Test file | Coverage focus |
|---|---|---|
| `drivers/payment-logic.ts` | `payment-logic.test.ts` | Period math for all three frequencies, `computeOverdue` branches, `paymentStatus` tones incl. partial |
| `notifications/engine.ts` | `engine.test.ts` | Each kind fires under the right conditions; severity ordering |
| `payroll/year-end.ts` | `year-end.test.ts` | 12-month aggregation |
| `payroll/bank-csv.ts` | `bank-csv.test.ts` | CSV formatting |
| `payroll/pdf.ts` | `pdf.test.ts` | Table layout helper |
| `transactions/categories.ts` | `categories.test.ts` | Category list integrity |
| `issues/helpers.ts` | `helpers.test.ts` | Overdue / severity classification |
| `dashboard/aggregation.ts` | `aggregation.test.ts` | KPI math |
| `analytics/aggregation.ts` | `aggregation.test.ts` | Profit-per-vehicle + category rollups |

The test environment is Node (no DOM). React components are **not**
tested directly. If you want RTL-style component tests, add
`@testing-library/react` + `jsdom` to `vitest.config.ts` first.

---

*Last updated after adding the Partial Payments feature and the
`PeriodStatusBanner`. Keep this file close to the code — if you change
the domain logic, update the relevant section here in the same PR.*
