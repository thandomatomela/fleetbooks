// Supabase Edge Function: send-driver-reminder
//
// Drains `public.driver_reminder_queue` rows whose status = 'queued' and
// due_at <= now() and sends each one via Twilio WhatsApp. Supports multiple
// recipients per reminder (primary phone + payload.recipients[] + optional
// office BCC list from env), flipping the row to `sent` / `failed`.
//
// Required secrets (set with `supabase secrets set ...`):
//   TWILIO_ACCOUNT_SID     \u00b7 Twilio account SID (starts with AC\u2026)
//   TWILIO_AUTH_TOKEN      \u00b7 Twilio auth token
//   TWILIO_WHATSAPP_FROM   \u00b7 WhatsApp sender, e.g. +14155238886 (sandbox)
// Optional:
//   OFFICE_WHATSAPP_BCC    \u00b7 comma-separated numbers that get BCC'd on every send
//
// Invoke:
//   curl -X POST "$SUPABASE_URL/functions/v1/send-driver-reminder" \\
//     -H "Authorization: Bearer $SUPABASE_ANON_KEY"
//
// Or schedule via pg_cron every 5 minutes.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
const TWILIO_WHATSAPP_FROM = Deno.env.get("TWILIO_WHATSAPP_FROM") ?? "";
const OFFICE_WHATSAPP_BCC = (Deno.env.get("OFFICE_WHATSAPP_BCC") ?? "")
  .split(",").map((s) => s.trim()).filter(Boolean);

const PROVIDER = "twilio";

interface ReminderRow {
  id: string;
  driver_id: string;
  kind: string;
  phone: string | null;
  template_name: string | null;
  payload: Record<string, any>;
}

interface DriverRow {
  id: string;
  full_name: string;
  phone: string | null;
}

function formatZar(n: number | null | undefined): string | null {
  if (n == null || Number.isNaN(Number(n))) return null;
  return `R ${Math.round(Number(n)).toLocaleString("en-ZA")}`;
}

function buildMessage(r: ReminderRow, d: DriverRow | null): string {
  const name = d?.full_name ?? "driver";
  const p = r.payload ?? {};
  const outstanding = formatZar(p.outstanding);
  const expected = formatZar(p.amount);
  const paid = formatZar(p.paid);
  switch (r.kind) {
    case "rental_payment_overdue": {
      const owed = outstanding ?? expected;
      const owedLine = owed ? ` The outstanding amount is ${owed}.` : "";
      return `Hi ${name}, this is a reminder that your rental payment is overdue.${owedLine} Please settle as soon as possible. \u2014 Lamila Transport and Logistics`;
    }
    case "rental_payment_partial": {
      const parts: string[] = [];
      if (paid && expected) parts.push(`You have paid ${paid} of ${expected}`);
      if (outstanding) parts.push(`${outstanding} is still outstanding`);
      const detail = parts.length > 0 ? ` ${parts.join("; ")}.` : "";
      return `Hi ${name}, your rental payment for this period is incomplete.${detail} Please settle the balance as soon as possible. \u2014 Lamila Transport and Logistics`;
    }
    case "license_expiring":
      return `Hi ${name}, the license disc on your assigned vehicle is expiring soon. Please arrange renewal. \u2014 Lamila Transport and Logistics`;
    case "manual":
      return typeof p.body === "string" ? p.body : `Hi ${name}, this is a reminder from Lamila Transport and Logistics.`;
    default:
      return `Hi ${name}, this is a reminder from Lamila Transport and Logistics.`;
  }
}

/** Normalise phone to E.164 (drop spaces/dashes, prepend + if missing). */
function normalisePhone(raw: string): string {
  const trimmed = raw.replace(/[\s\-()]/g, "");
  if (!trimmed) return trimmed;
  return trimmed.startsWith("+") ? trimmed : `+${trimmed}`;
}

async function sendTwilio(to: string, body: string): Promise<{ sid: string }> {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
  const form = new URLSearchParams();
  form.set("From", `whatsapp:${TWILIO_WHATSAPP_FROM}`);
  form.set("To", `whatsapp:${to}`);
  form.set("Body", body);
  const auth = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = json?.message ?? `Twilio ${res.status}`;
    throw new Error(`${msg} (code ${json?.code ?? "unknown"})`);
  }
  return { sid: json.sid as string };
}

Deno.serve(async () => {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_WHATSAPP_FROM) {
    return new Response(
      JSON.stringify({ error: "Twilio secrets are not configured" }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }

  const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();
  const { data: rows, error } = await client
    .from("driver_reminder_queue")
    .select("id, driver_id, kind, phone, template_name, payload")
    .eq("status", "queued")
    .lte("due_at", nowIso)
    .order("due_at", { ascending: true })
    .limit(50);
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  const results: Array<{ id: string; status: "sent" | "failed"; recipients: number; error?: string }> = [];

  for (const r of (rows ?? []) as ReminderRow[]) {
    const { data: driver } = await client
      .from("drivers").select("id, full_name, phone").eq("id", r.driver_id).maybeSingle();
    const primary = r.phone ?? driver?.phone ?? null;
    const extra: string[] = Array.isArray(r.payload?.recipients) ? r.payload.recipients : [];
    const all = [primary, ...extra, ...OFFICE_WHATSAPP_BCC].filter((p): p is string => !!p)
      .map(normalisePhone);
    const uniq = Array.from(new Set(all));

    if (uniq.length === 0) {
      await client.from("driver_reminder_queue").update({
        status: "failed", provider: PROVIDER, error: "No recipient phone", sent_at: new Date().toISOString(),
      }).eq("id", r.id);
      results.push({ id: r.id, status: "failed", recipients: 0, error: "No recipient phone" });
      continue;
    }

    const body = buildMessage(r, driver as DriverRow | null);
    const sids: string[] = [];
    let lastError: string | null = null;
    for (const to of uniq) {
      try {
        const { sid } = await sendTwilio(to, body);
        sids.push(sid);
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }

    const allOk = sids.length === uniq.length;
    await client.from("driver_reminder_queue").update({
      status: allOk ? "sent" : (sids.length > 0 ? "sent" : "failed"),
      provider: PROVIDER,
      provider_msg_id: sids.join(",") || null,
      sent_at: new Date().toISOString(),
      error: allOk ? null : lastError,
    }).eq("id", r.id);
    results.push({ id: r.id, status: allOk ? "sent" : (sids.length > 0 ? "sent" : "failed"), recipients: uniq.length, error: allOk ? undefined : (lastError ?? undefined) });
  }

  return new Response(JSON.stringify({ processed: results.length, results }), {
    headers: { "content-type": "application/json" },
  });
});
