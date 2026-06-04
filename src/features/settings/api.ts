import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { AppSettingsRow } from "@/types/database";

export const settingsKeys = {
  all: ["app_settings"] as const,
  singleton: () => [...settingsKeys.all, "singleton"] as const,
};

async function fetchSettings(): Promise<AppSettingsRow | null> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("*")
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  return (data as AppSettingsRow | null) ?? null;
}

export function useAppSettings() {
  return useQuery({ queryKey: settingsKeys.singleton(), queryFn: fetchSettings });
}

export type UpdateAppSettingsInput = Partial<
  Pick<
    AppSettingsRow,
    | "company_name"
    | "company_tagline"
    | "company_address"
    | "company_phone"
    | "company_email"
    | "company_website"
    | "custom_income_categories"
    | "custom_expense_categories"
  >
>;

async function updateSettings(input: UpdateAppSettingsInput): Promise<AppSettingsRow> {
  const { data, error } = await supabase
    .from("app_settings")
    .update(input)
    .eq("id", true)
    .select("*")
    .single();
  if (error) throw error;
  return data as AppSettingsRow;
}

export function useUpdateAppSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateSettings,
    onSuccess: () => qc.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}
