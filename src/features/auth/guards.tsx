import { Navigate, useLocation } from "react-router-dom";
import { useState, type ReactNode } from "react";

import { AppLoadingScreen } from "@/components/shared/AppLoadingScreen";
import { supabase } from "@/lib/supabase";
import { useAuth } from "./AuthProvider";
import type { AppRole } from "@/types/database";
import type { Permissions } from "@/lib/permissions";

function hardReset() {
  try {
    void supabase.auth.signOut();
  } catch {
    // ignore — we're nuking storage anyway
  }
  // Clear every Supabase auth key (covers different storageKey conventions).
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && (key.startsWith("sb-") || key.startsWith("supabase.auth."))) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
  window.location.replace("/login");
}

function FullPageSpinner() {
  return <AppLoadingScreen />;
}

interface MissingProfileScreenProps {
  userId: string;
  email: string | null;
  errorMessage: string | null;
  onSignOut: () => void;
  onRetry: () => void;
  onProvision: () => Promise<{ ok: boolean; error: string | null }>;
}

function MissingProfileScreen({ userId, email, errorMessage, onSignOut, onRetry, onProvision }: MissingProfileScreenProps) {
  const [busy, setBusy] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const btn =
    "inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-60";

  async function handleProvision() {
    setBusy(true);
    setProvisionError(null);
    const res = await onProvision();
    setBusy(false);
    if (!res.ok) setProvisionError(res.error ?? "Provisioning failed");
  }

  return (
    <div className="relative z-50 flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 py-8 text-center">
      <div className="max-w-lg space-y-3">
        <h1 className="text-lg font-semibold text-foreground">Account not set up</h1>
        <p className="text-sm text-muted-foreground">
          We couldn&apos;t find a profile row for your account. Try <strong>Fix my account</strong>{" "}
          first — it asks the server to create the missing profile row. If that fails,
          <strong> Hard reset</strong> clears the cached Supabase session.
        </p>
        <div className="rounded-md border bg-card p-3 text-left font-mono text-xs text-foreground">
          <div><span className="text-muted-foreground">user id:</span> {userId}</div>
          <div><span className="text-muted-foreground">email:</span> {email ?? "(none)"}</div>
          <div className="break-words">
            <span className="text-muted-foreground">db error:</span>{" "}
            {errorMessage ?? "(none — query succeeded but returned no row, likely RLS or expired JWT)"}
          </div>
          {provisionError ? (
            <div className="mt-2 break-words text-destructive">
              <span className="text-muted-foreground">provision error:</span> {provisionError}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" disabled={busy} onClick={handleProvision} className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90`}>
          {busy ? "Fixing…" : "Fix my account"}
        </button>
        <button type="button" onClick={onRetry} className={`${btn} border bg-card text-foreground hover:bg-muted`}>
          Retry
        </button>
        <button type="button" onClick={onSignOut} className={`${btn} border bg-card text-foreground hover:bg-muted`}>
          Sign out
        </button>
        <button type="button" onClick={hardReset} className={`${btn} border bg-card text-foreground hover:bg-muted`}>
          Hard reset
        </button>
      </div>
    </div>
  );
}

/** Blocks rendering until the session is known. Redirects to /login when
 *  there is no session, preserving the requested location for post-login. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, profile, isLoading, profileError, signOut, refreshProfile, provisionProfile } = useAuth();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  // Session exists but profile row never materialised — surface a recoverable
  // error rather than spinning forever (stale session, missing migration, etc.).
  if (!profile) {
    return (
      <MissingProfileScreen
        userId={session.user.id}
        email={session.user.email ?? null}
        errorMessage={profileError}
        onSignOut={signOut}
        onRetry={() => void refreshProfile()}
        onProvision={provisionProfile}
      />
    );
  }
  return <>{children}</>;
}

interface RequireRoleProps {
  /** Allow only these roles. Omit to allow any authenticated role. */
  roles?: AppRole[];
  /** Permission flag the user must have. Evaluated against permissionsFor(role). */
  permission?: keyof Permissions;
  children: ReactNode;
}

/** Wraps a route or sub-tree. Renders children only when the current role
 *  is in `roles` and/or has the required `permission` flag. Otherwise
 *  redirects to /forbidden. */
export function RequireRole({ roles, permission, children }: RequireRoleProps) {
  const { role, permissions, isLoading } = useAuth();
  if (isLoading) return <FullPageSpinner />;
  if (!role || !permissions) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(role)) return <Navigate to="/forbidden" replace />;
  if (permission && !permissions[permission]) return <Navigate to="/forbidden" replace />;
  return <>{children}</>;
}
