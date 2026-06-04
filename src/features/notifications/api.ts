import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { DriverReminderRow, NotificationDismissalRow } from "@/types/database";

export const notificationKeys = {
  dismissals: ["notification_dismissals"] as const,
  reminders: ["driver_reminders"] as const,
};

// ---------- dismissals ----------

async function fetchDismissals(): Promise<NotificationDismissalRow[]> {
  const { data, error } = await supabase
    .from("notification_dismissals")
    .select("*")
    .order("dismissed_at", { ascending: false });
  // Degrade gracefully if the migration hasn't been pushed yet \u2014 the rest
  // of the notifications centre still renders with zero dismissals.
  if (error) {
    console.warn("[notifications] notification_dismissals unavailable:", error.message);
    return [];
  }
  return data ?? [];
}

export function useNotificationDismissals() {
  return useQuery({
    queryKey: notificationKeys.dismissals,
    queryFn: fetchDismissals,
    retry: false,
  });
}

export function useDismissNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notification_key: string) => {
      const { error } = await supabase
        .from("notification_dismissals")
        .upsert({ notification_key }, { onConflict: "notification_key" });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.dismissals });
    },
  });
}

export function useUndoDismiss() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notification_key: string) => {
      const { error } = await supabase
        .from("notification_dismissals")
        .delete()
        .eq("notification_key", notification_key);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.dismissals });
    },
  });
}

// ---------- driver reminder queue ----------

async function fetchReminders(): Promise<DriverReminderRow[]> {
  const { data, error } = await supabase
    .from("driver_reminder_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.warn("[notifications] driver_reminder_queue unavailable:", error.message);
    return [];
  }
  return data ?? [];
}

export function useDriverReminders() {
  return useQuery({
    queryKey: notificationKeys.reminders,
    queryFn: fetchReminders,
    retry: false,
  });
}

export interface EnqueueReminderInput {
  driver_id: string;
  kind: string;
  /** Optional override; defaults to the driver's current phone at send time. */
  phone?: string | null;
  template_name?: string | null;
  payload?: Record<string, unknown>;
  /** Future-dated `due_at` lets you schedule; defaults to now. */
  due_at?: string;
}

export function useEnqueueReminder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: EnqueueReminderInput) => {
      const { error } = await supabase.from("driver_reminder_queue").insert({
        driver_id: input.driver_id,
        kind: input.kind,
        phone: input.phone ?? null,
        template_name: input.template_name ?? null,
        payload: input.payload ?? {},
        due_at: input.due_at ?? new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.reminders });
    },
  });
}

/** Enqueues a reminder for every driver in `driverIds`. All succeed or all fail. */
export function useEnqueueRemindersBulk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      driverIds,
      kind,
      phonesById,
      payload,
      template_name,
    }: {
      driverIds: string[];
      kind: string;
      /** Optional: snapshot a specific phone per driver (else null \u2192 provider uses driver's current). */
      phonesById?: Record<string, string | null>;
      payload?: Record<string, unknown>;
      template_name?: string | null;
    }) => {
      if (driverIds.length === 0) return;
      const rows = driverIds.map((id) => ({
        driver_id: id,
        kind,
        phone: phonesById?.[id] ?? null,
        template_name: template_name ?? null,
        payload: payload ?? {},
      }));
      const { error } = await supabase.from("driver_reminder_queue").insert(rows);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.reminders });
    },
  });
}

export function useCancelReminder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("driver_reminder_queue")
        .update({ status: "cancelled" })
        .eq("id", id)
        .eq("status", "queued");
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: notificationKeys.reminders });
    },
  });
}
