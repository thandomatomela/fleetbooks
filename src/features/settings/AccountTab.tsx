import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/features/auth/AuthProvider";

export function AccountTab() {
  const { profile, role, signOut } = useAuth();
  const [sending, setSending] = useState(false);

  if (!profile) return null;

  async function sendReset() {
    if (!profile?.email) return;
    setSending(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(profile.email, { redirectTo });
      if (error) throw error;
      toast.success("Password reset email sent. Check your inbox.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to send reset email");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">Your account</h2>
        <p className="text-sm text-muted-foreground">
          Information stored on your profile. Names and roles are managed by an Admin in the Users
          page.
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Full name" value={profile.full_name ?? "—"} />
        <Field label="Email" value={profile.email} mono />
        <Field
          label="Role"
          value={
            <Badge variant="secondary" className="font-medium">
              {role ?? "—"}
            </Badge>
          }
        />
        <Field label="Account ID" value={profile.id} mono />
      </dl>

      <div className="space-y-3 border-t pt-4">
        <div>
          <h3 className="text-sm font-semibold">Password</h3>
          <p className="text-xs text-muted-foreground">
            Sends a password-reset link to your email. Open the link to set a new password.
          </p>
        </div>
        <Button variant="outline" onClick={sendReset} disabled={sending}>
          {sending ? "Sending…" : "Send password reset email"}
        </Button>
      </div>

      <div className="space-y-3 border-t pt-4">
        <div>
          <h3 className="text-sm font-semibold">Session</h3>
          <p className="text-xs text-muted-foreground">
            Sign out of this browser. You can sign back in any time.
          </p>
        </div>
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-md border bg-card p-3">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={`mt-1 text-sm ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}
