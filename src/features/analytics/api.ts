import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type {
  CashflowByCategoryRow,
  VehicleAlertRow,
  VehicleProfitabilityRow,
} from "@/types/database";

export const analyticsKeys = {
  all: ["analytics"] as const,
  cashflow: () => [...analyticsKeys.all, "cashflow"] as const,
  expenses: () => [...analyticsKeys.all, "expenses"] as const,
  profitability: () => [...analyticsKeys.all, "profitability"] as const,
  alerts: () => [...analyticsKeys.all, "alerts"] as const,
};

async function fetchCashflowByCategory(): Promise<CashflowByCategoryRow[]> {
  const { data, error } = await supabase.from("cashflow_by_category").select("*");
  if (error) throw error;
  return data ?? [];
}

async function fetchExpenseBreakdown(): Promise<CashflowByCategoryRow[]> {
  const { data, error } = await supabase.from("expense_breakdown").select("*");
  if (error) throw error;
  return data ?? [];
}

async function fetchVehicleProfitability(): Promise<VehicleProfitabilityRow[]> {
  const { data, error } = await supabase
    .from("vehicle_profitability")
    .select("*")
    .order("net", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

async function fetchVehicleAlerts(): Promise<VehicleAlertRow[]> {
  const { data, error } = await supabase.from("vehicle_alerts").select("*");
  if (error) throw error;
  return data ?? [];
}

export function useCashflowByCategory() {
  return useQuery({ queryKey: analyticsKeys.cashflow(), queryFn: fetchCashflowByCategory });
}

export function useExpenseBreakdown() {
  return useQuery({ queryKey: analyticsKeys.expenses(), queryFn: fetchExpenseBreakdown });
}

export function useVehicleProfitability() {
  return useQuery({
    queryKey: analyticsKeys.profitability(),
    queryFn: fetchVehicleProfitability,
  });
}

export function useVehicleAlerts() {
  return useQuery({ queryKey: analyticsKeys.alerts(), queryFn: fetchVehicleAlerts });
}
