import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { AppRole, ProfileRow } from "@/types/database";

export const profileKeys = {
  all: ["profiles"] as const,
  list: () => [...profileKeys.all, "list"] as const,
};

async function fetchProfiles(): Promise<ProfileRow[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as ProfileRow[]) ?? [];
}

export function useProfiles() {
  return useQuery({ queryKey: profileKeys.list(), queryFn: fetchProfiles });
}

export interface UpdateProfileInput {
  id: string;
  role?: AppRole;
  driver_id?: string | null;
  full_name?: string | null;
}

async function updateProfile(input: UpdateProfileInput): Promise<ProfileRow> {
  const { id, ...patch } = input;
  const { data, error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as ProfileRow;
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateProfile,
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.all }),
  });
}

export interface CreateUserInput {
  email: string;
  password: string;
  full_name: string | null;
  role: AppRole;
  driver_id: string | null;
}

async function createUser(input: CreateUserInput): Promise<ProfileRow> {
  const { data, error } = await supabase.functions.invoke("admin-create-user", {
    body: input,
  });
  if (error) {
    // supabase-js stuffs the response body into error.context for non-2xx
    // responses — pull a useful message out of it when present.
    let message = error.message ?? "Failed to create user";
    try {
      const ctx = (error as unknown as { context?: { body?: unknown } }).context;
      const raw = ctx?.body;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === "object" && "error" in parsed) {
        message = String((parsed as { error: unknown }).error);
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  if (data && typeof data === "object" && "error" in data) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return (data as { profile: ProfileRow }).profile;
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createUser,
    onSuccess: () => qc.invalidateQueries({ queryKey: profileKeys.all }),
  });
}
