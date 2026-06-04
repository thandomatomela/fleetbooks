import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";
import { permissionsFor, type Permissions } from "@/lib/permissions";
import type { AppRole, ProfileRow } from "@/types/database";

interface AuthContextValue {
  session: Session | null;
  profile: ProfileRow | null;
  role: AppRole | null;
  permissions: Permissions | null;
  isLoading: boolean;
  profileError: string | null;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  /** Calls the provision_my_profile RPC to self-heal a missing profile row. */
  provisionProfile: () => Promise<{ ok: boolean; error: string | null }>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function loadProfile(userId: string): Promise<{ profile: ProfileRow | null; error: string | null }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("[auth] Failed to load profile", error);
    return { profile: null, error: error.message ?? String(error) };
  }
  return { profile: (data as ProfileRow | null) ?? null, error: null };
}

/** Resolve `p` or fall back to `fallback` after `ms` milliseconds. Used as a
 *  safety net so a hung `getSession()` (rare, but observed when localStorage is
 *  in a broken state) can't lock the app on the loading spinner forever. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      console.warn(`[auth] timeout after ${ms}ms — proceeding with fallback`);
      resolve(fallback);
    }, ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); console.error("[auth] promise rejected", e); resolve(fallback); },
    );
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        // Read whatever's in localStorage. getSession is supposed to be
        // near-instant; the timeout exists only as a safety net for the very
        // rare case where storage I/O itself stalls. Crucially we do NOT call
        // signOut on timeout — that would wipe the user's stored session and
        // bounce them to /login on every refresh. We let `autoRefreshToken`
        // (configured on the client) handle stale tokens transparently; if a
        // refresh truly fails the SDK emits a SIGNED_OUT event which we pick
        // up via onAuthStateChange below.
        const sessionResult = await withTimeout(
          supabase.auth.getSession(),
          15000,
          { data: { session: null }, error: null } as Awaited<ReturnType<typeof supabase.auth.getSession>>,
        );
        if (!mounted) return;
        const sess = sessionResult.data.session;
        setSession(sess);
        if (sess?.user) {
          const r = await loadProfile(sess.user.id);
          if (mounted) {
            setProfile(r.profile);
            setProfileError(r.error);
          }
        }
      } catch (err) {
        console.error("[auth] bootstrap failed", err);
        if (mounted) setProfileError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, next) => {
      if (!mounted) return;
      setSession(next);
      if (next?.user) {
        const r = await loadProfile(next.user.id);
        if (mounted) {
          setProfile(r.profile);
          setProfileError(r.error);
        }
      } else {
        setProfile(null);
        setProfileError(null);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const role = profile?.role ?? null;
    return {
      session,
      profile,
      role,
      permissions: role ? permissionsFor(role) : null,
      isLoading,
      profileError,
      signOut: async () => {
        await supabase.auth.signOut();
      },
      refreshProfile: async () => {
        if (session?.user) {
          const r = await loadProfile(session.user.id);
          setProfile(r.profile);
          setProfileError(r.error);
        }
      },
      provisionProfile: async () => {
        if (!session?.user) return { ok: false, error: "not authenticated" };
        const { data, error } = await withTimeout(
          (async () => await supabase.rpc("provision_my_profile"))(),
          6000,
          { data: null, error: { message: "provision RPC timed out (likely an expired session — try Hard reset)" } } as unknown as Awaited<ReturnType<typeof supabase.rpc>>,
        );
        if (error) {
          console.error("[auth] provision_my_profile failed", error);
          setProfileError(error.message ?? String(error));
          return { ok: false, error: error.message ?? String(error) };
        }
        const row = (data as ProfileRow | null) ?? null;
        if (row) {
          setProfile(row);
          setProfileError(null);
          return { ok: true, error: null };
        }
        // RPC succeeded but didn't return a row — fall back to a fresh read.
        const r = await loadProfile(session.user.id);
        setProfile(r.profile);
        setProfileError(r.error);
        return { ok: !!r.profile, error: r.error };
      },
    };
  }, [session, profile, profileError, isLoading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
