# send-driver-reminder (Twilio WhatsApp)

A Supabase Edge Function that drains the `driver_reminder_queue` table and
sends each queued reminder via the Twilio WhatsApp REST API. Rows are
flipped to `sent` or `failed`, with the Twilio message SID(s) stored in
`provider_msg_id`.

## 1. Create a Twilio WhatsApp sender

- **Sandbox (fastest, for testing):**
  [Twilio Console → Messaging → Try it out → Send a WhatsApp message](https://console.twilio.com/us1/develop/sms/try-it-out/whatsapp-learn).
  Each recipient must join the sandbox by sending the join code to
  `+1 415 523 8886`. Use `+14155238886` as `TWILIO_WHATSAPP_FROM`.
- **Production:** register a WhatsApp Business sender and get approved
  message templates (required for business-initiated messages outside the
  24-hour customer-reply window).

## 2. Set secrets

```bash
supabase secrets set \
  TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  TWILIO_AUTH_TOKEN=your_auth_token \
  TWILIO_WHATSAPP_FROM=+14155238886
# optional \u2014 comma-separated numbers BCC'd on every send (e.g. office admin)
supabase secrets set OFFICE_WHATSAPP_BCC="+27820000000,+27830000000"
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.

## 3. Deploy

```bash
supabase functions deploy send-driver-reminder
```

## 4. Invoke

### Manually
```bash
curl -X POST "$SUPABASE_URL/functions/v1/send-driver-reminder" \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY"
```

The response is JSON:
```json
{ "processed": 3, "results": [{"id":"...","status":"sent","recipients":2}] }
```

### On a schedule (recommended \u2014 fully automatic)

Two functions work together for hands-off operation:

- **`enqueue-overdue-reminders`** \u2014 scans rental drivers, detects overdue rent (respecting each driver's `grace_hours`), and inserts queue rows. De-duplicated via `REMIND_COOLDOWN_HOURS` (default 24h) so a single overdue driver isn't spammed.
- **`send-driver-reminder`** \u2014 drains queued rows and sends them via Twilio.

Deploy both and schedule via `pg_cron`:

```bash
supabase functions deploy enqueue-overdue-reminders
supabase functions deploy send-driver-reminder
# Optional \u2014 tune the de-duplication window
supabase secrets set REMIND_COOLDOWN_HOURS=24
```

```sql
-- Enable once per project:
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Detect overdue drivers every 15 minutes.
select cron.schedule(
  'enqueue-overdue-reminders', '*/15 * * * *',
  $$select net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/enqueue-overdue-reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.supabase_anon_key'))
  )$$
);

-- Drain the queue (send via Twilio) every 5 minutes.
select cron.schedule(
  'send-driver-reminders', '*/5 * * * *',
  $$select net.http_post(
    url := current_setting('app.supabase_url') || '/functions/v1/send-driver-reminder',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.supabase_anon_key'))
  )$$
);
```

From this point on, the system reminds overdue drivers on its own. Manual "Send" buttons in the UI are still available for ad-hoc sends.

## How multi-recipient works

Each row in `driver_reminder_queue` sends to every phone in this order,
de-duplicated:

1. `reminder.phone` (snapshotted at enqueue time).
2. `reminder.payload.recipients: string[]` \u2014 any extra numbers you want
   to notify for this specific reminder (e.g. the driver's next-of-kin).
3. `OFFICE_WHATSAPP_BCC` env var \u2014 office/admin numbers BCC'd on **every**
   send.

Phones are normalised to E.164 (leading `+` added if missing, whitespace
stripped). Partial success (some recipients ok, others failed) still marks
the row `sent` but records the last error in `error`.

## Message templates

The function builds the body from `kind` + `payload` in
[`index.ts` \u2192 `buildMessage`](./index.ts). For production WhatsApp
(business-initiated), swap to approved templates by:

1. Creating a Content template in Twilio Console.
2. Storing the `ContentSid` in `reminder.template_name`.
3. In `sendTwilio`, switching from `Body` to `ContentSid` + `ContentVariables`.
