// Edge Function: admin-create-user.
//
// Creates a Supabase auth user and sets the role / driver linkage on the
// auto-created profile. Only callers whose own profile.role = 'Admin' are
// allowed. Runs with the service role key so the browser never sees it.
//
// Deploy:
//   supabase functions deploy admin-create-user
//
// Env vars required (auto-injected by Supabase):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type AppRole = "Admin" | "Accountant" | "Worker" | "Driver";

interface CreateUserBody {
  email: string;
  password: string;
  full_name?: string | null;
  role: AppRole;
  driver_id?: string | null;
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) {
      return json({ error: "Server misconfigured: missing Supabase env vars" }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return json({ error: "Missing bearer token" }, 401);
    }

    // Verify caller identity & role using their own JWT.
    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userRes, error: userErr } = await caller.auth.getUser();
    if (userErr || !userRes?.user) return json({ error: "Invalid session" }, 401);

    const { data: callerProfile, error: profileErr } = await caller
      .from("profiles")
      .select("role")
      .eq("id", userRes.user.id)
      .maybeSingle();
    if (profileErr) return json({ error: profileErr.message }, 500);
    if (callerProfile?.role !== "Admin") return json({ error: "Admin role required" }, 403);

    let body: CreateUserBody;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
    if (!body.email || !body.password || !body.role) {
      return json({ error: "email, password and role are required" }, 400);
    }
    if (body.password.length < 8) {
      return json({ error: "Password must be at least 8 characters" }, 400);
    }
    const allowed: AppRole[] = ["Admin", "Accountant", "Worker", "Driver"];
    if (!allowed.includes(body.role)) return json({ error: "Invalid role" }, 400);

    // Service-role client for admin operations.
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: body.email,
      password: body.password,
      email_confirm: true,
      user_metadata: body.full_name ? { full_name: body.full_name } : undefined,
    });
    if (createErr || !created.user) {
      return json({ error: createErr?.message ?? "Failed to create user" }, 400);
    }

    // Trigger has just inserted the profile with default 'Worker' role —
    // patch it to the requested values. driver_id is only meaningful for Driver.
    const patch: Record<string, unknown> = {
      role: body.role,
      driver_id: body.role === "Driver" ? body.driver_id ?? null : null,
    };
    if (body.full_name) patch.full_name = body.full_name;

    const { data: profile, error: updErr } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", created.user.id)
      .select("*")
      .single();

    if (updErr) {
      // Best-effort rollback: delete the auth user so the table state is consistent.
      await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
      return json({ error: `Profile update failed: ${updErr.message}` }, 500);
    }

    return json({ profile }, 200);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
