import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import { QueryState } from "@/components/shared/QueryState";
import { useAuth } from "@/features/auth/AuthProvider";

import { useAppSettings, useUpdateAppSettings } from "./api";

interface FormState {
  company_name: string;
  company_tagline: string;
  company_address: string;
  company_phone: string;
  company_email: string;
  company_website: string;
}

const EMPTY: FormState = {
  company_name: "",
  company_tagline: "",
  company_address: "",
  company_phone: "",
  company_email: "",
  company_website: "",
};

export function OrganizationTab() {
  const { permissions } = useAuth();
  const settings = useAppSettings();
  const update = useUpdateAppSettings();
  const canEdit = permissions?.canEditSettings ?? false;

  const [form, setForm] = useState<FormState>(EMPTY);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setForm({
      company_name: s.company_name ?? "",
      company_tagline: s.company_tagline ?? "",
      company_address: (s.company_address ?? []).join("\n"),
      company_phone: s.company_phone ?? "",
      company_email: s.company_email ?? "",
      company_website: s.company_website ?? "",
    });
  }, [settings.data]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const address = form.company_address
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      await update.mutateAsync({
        company_name: form.company_name.trim() || null,
        company_tagline: form.company_tagline.trim() || null,
        company_address: address,
        company_phone: form.company_phone.trim() || null,
        company_email: form.company_email.trim() || null,
        company_website: form.company_website.trim() || null,
      });
      toast.success("Organization details saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    }
  }

  function set<K extends keyof FormState>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  return (
    <QueryState
      isLoading={settings.isLoading}
      isError={settings.isError}
      error={settings.error}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Organization</h2>
          <p className="text-sm text-muted-foreground">
            Company details shown across the app.
            {!canEdit ? " Read-only — only Admins can change these." : ""}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <FormField label="Company name">
            <Input
              value={form.company_name}
              disabled={!canEdit}
              onChange={(e) => set("company_name", e.target.value)}
              placeholder="Lamila Transport and Logistics"
            />
          </FormField>
          <FormField label="Tagline">
            <Input
              value={form.company_tagline}
              disabled={!canEdit}
              onChange={(e) => set("company_tagline", e.target.value)}
              placeholder="Bookkeeping & fleet control"
            />
          </FormField>
          <FormField label="Phone">
            <Input
              value={form.company_phone}
              disabled={!canEdit}
              onChange={(e) => set("company_phone", e.target.value)}
            />
          </FormField>
          <FormField label="Email">
            <Input
              type="email"
              value={form.company_email}
              disabled={!canEdit}
              onChange={(e) => set("company_email", e.target.value)}
            />
          </FormField>
          <FormField label="Website" className="md:col-span-2">
            <Input
              value={form.company_website}
              disabled={!canEdit}
              onChange={(e) => set("company_website", e.target.value)}
              placeholder="https://example.com"
            />
          </FormField>
          <FormField
            label="Address"
            hint="One line per row."
            className="md:col-span-2"
          >
            <Textarea
              rows={4}
              value={form.company_address}
              disabled={!canEdit}
              onChange={(e) => set("company_address", e.target.value)}
            />
          </FormField>
        </div>

        {canEdit ? (
          <div className="flex justify-end">
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        ) : null}
      </form>
    </QueryState>
  );
}
