// Supabase Edge Function: enqueue-overdue-reminders
//
// Scans rental drivers with a payment schedule, computes whether each is
// past due (past grace), and inserts a `rental_payment_overdue` row into
// `driver_reminder_queue` \u2014 skipping drivers who already have a queued or
// recently-sent reminder of the same kind (de-duplicated via
// REMIND_COOLDOWN_HOURS, default 24h).
//
// Pair with `send-driver-reminder` on a pg_cron schedule. Example:
//   */15 * * * *  enqueue-overdue-reminders  (every 15 minutes)
//   */5  * * * *  send-driver-reminder       (every 5  minutes)
//
// The two run independently so a failed Twilio call doesn't stop detection.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const REMIND_COOLDOWN_HOURS = Number(Deno.env.get("REMIND_COOLDOWN_HOURS") ?? "24");

type Freq = "Weekly" | "Fortnightly" | "Monthly";

interface Driver {
  id: string;
  full_name: string;
  phone: string | null;
  status: string;
  type: string;
  join_date: string;
  payment_frequency: Freq | null;
  payment_day: number | null;
  payment_amount: number | null;
  grace_hours: number;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function isoWeekday(d: Date): number {
  const js = d.getDay();
  return js === 0 ? 7 : js;
}
function clampMonthDay(y: number, m: number, day: number): number {
  return Math.min(day, new Date(y, m + 1, 0).getDate());
}
function mostRecentWeekday(asOf: Date, weekday: number): Date {
  const a = startOfDay(asOf);
  a.setDate(a.getDate() - ((isoWeekday(a) - weekday + 7) % 7));
  return a;
}

/** Port of src/features/drivers/payment-logic.ts:currentPeriodStart. */
function currentPeriodStart(d: Driver, asOf: Date): Date | null {
  if (!d.payment_frequency) return null;
  if (d.payment_frequency === "Weekly") return mostRecentWeekday(asOf, 1);
  if (d.payment_frequency === "Fortnightly") {
    const anchor = mostRecentWeekday(new Date(d.join_date), 1);
    const diffDays = Math.floor((startOfDay(asOf).getTime() - anchor.getTime()) / 86_400_000);
    const periods = Math.floor(diffDays / 14);
    const start = new Date(anchor);
    start.setDate(start.getDate() + periods * 14);
    return start;
  }
  return new Date(asOf.getFullYear(), asOf.getMonth(), 1);
}

/** Port of src/features/drivers/payment-logic.ts:lastDueDate.
 * Due time is anchored at 12:00 (noon) on the due day so the grace-hours
 * clock starts at noon — a 12h grace window therefore expires at midnight. */
function lastDueDate(d: Driver, asOf: Date): Date | null {
  if (!d.payment_frequency || d.payment_day == null) return null;
  const start = currentPeriodStart(d, asOf);
  if (!start) return null;
  if (d.payment_frequency === "Weekly" || d.payment_frequency === "Fortnightly") {
    const due = new Date(start);
    due.setDate(due.getDate() + (d.payment_day - 1));
    due.setHours(12, 0, 0, 0);
    return due;
  }
  const y = start.getFullYear(), m = start.getMonth();
  return new Date(y, m, clampMonthDay(y, m, d.payment_day), 12, 0, 0, 0);
}

Deno.serve(async () => {
  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const now = new Date();
  const nowIso = now.toISOString();
  const cooldownCutoff = new Date(now.getTime() - REMIND_COOLDOWN_HOURS * 3_600_000).toISOString();

  // Rental + active drivers with a schedule set.
  const { data: drivers, error: dErr } = await client
    .from("drivers")
    .select("id, full_name, phone, status, type, join_date, payment_frequency, payment_day, payment_amount, grace_hours")
    .eq("type", "Rental")
    .eq("status", "Active")
    .not("payment_frequency", "is", null);
  if (dErr) return new Response(JSON.stringify({ error: dErr.message }), { status: 500 });

  const driverIds = (drivers ?? []).map((d: any) => d.id);
  if (driverIds.length === 0) {
    return new Response(JSON.stringify({ processed: 0, enqueued: 0 }), {
      headers: { "content-type": "application/json" },
    });
  }

  // All rental-payment income per driver (we need to sum for partial-payment detection).
  const { data: payments } = await client
    .from("transactions")
    .select("driver_id, tx_date, amount")
    .eq("type", "Income")
    .eq("category", "Rental Payment")
    .in("driver_id", driverIds);
  const paymentsByDriver = new Map<string, Array<{ tx_date: string; amount: number }>>();
  for (const p of (payments ?? []) as any[]) {
    const arr = paymentsByDriver.get(p.driver_id) ?? [];
    arr.push({ tx_date: p.tx_date, amount: Number(p.amount) || 0 });
    paymentsByDriver.set(p.driver_id, arr);
  }

  // Recent reminders (queued or sent in cooldown window) per driver+kind.
  const { data: recent } = await client
    .from("driver_reminder_queue")
    .select("driver_id, kind, status, created_at")
    .in("kind", ["rental_payment_overdue", "rental_payment_partial"])
    .in("driver_id", driverIds)
    .or(`status.eq.queued,created_at.gte.${cooldownCutoff}`);
  const onCooldown = new Set<string>();
  for (const r of (recent ?? []) as any[]) onCooldown.add(`${r.driver_id}:${r.kind}`);

  const toInsert: any[] = [];
  const results: Array<{ driver_id: string; action: "enqueued" | "cooldown" | "not_overdue" | "no_phone"; kind?: string; dueAt?: string }> = [];

  for (const d of (drivers ?? []) as Driver[]) {
    const dueAt = lastDueDate(d, now);
    const periodStart = currentPeriodStart(d, now);
    if (!dueAt || !periodStart) { results.push({ driver_id: d.id, action: "not_overdue" }); continue; }
    const hoursOverdue = (now.getTime() - dueAt.getTime()) / 3_600_000;
    const pastGrace = hoursOverdue > (d.grace_hours ?? 12);
    // Sum payments in the current billing period.
    const paidInPeriod = (paymentsByDriver.get(d.id) ?? [])
      .filter((p) => new Date(p.tx_date).getTime() >= periodStart.getTime())
      .reduce((a, b) => a + b.amount, 0);
    const expected = d.payment_amount != null && Number(d.payment_amount) > 0 ? Number(d.payment_amount) : null;
    const covered = expected != null ? paidInPeriod >= expected : paidInPeriod > 0;
    const partial = !covered && paidInPeriod > 0 && expected != null;
    const outstanding = expected != null ? Math.max(0, expected - paidInPeriod) : null;
    // Decide notification kind:
    //   - past grace + nothing paid \u2192 rental_payment_overdue (critical)
    //   - past grace + partial payment \u2192 rental_payment_partial (warning)
    //   - otherwise \u2192 skip
    let kind: "rental_payment_overdue" | "rental_payment_partial" | null = null;
    if (pastGrace && !covered) kind = partial ? "rental_payment_partial" : "rental_payment_overdue";
    if (!kind) { results.push({ driver_id: d.id, action: "not_overdue" }); continue; }
    if (onCooldown.has(`${d.id}:${kind}`)) { results.push({ driver_id: d.id, action: "cooldown", kind }); continue; }
    if (!d.phone) { results.push({ driver_id: d.id, action: "no_phone", kind }); continue; }
    toInsert.push({
      driver_id: d.id,
      kind,
      phone: d.phone,
      due_at: nowIso,
      payload: {
        driver_name: d.full_name,
        hours_overdue: Math.round(hoursOverdue),
        due_date: dueAt.toISOString().slice(0, 10),
        amount: expected,
        paid: paidInPeriod,
        outstanding,
      },
    });
    results.push({ driver_id: d.id, action: "enqueued", kind, dueAt: dueAt.toISOString() });
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await client.from("driver_reminder_queue").insert(toInsert);
    if (insErr) return new Response(JSON.stringify({ error: insErr.message, results }), { status: 500 });
  }

  return new Response(JSON.stringify({
    processed: drivers?.length ?? 0,
    enqueued: toInsert.length,
    results,
  }), { headers: { "content-type": "application/json" } });
});
