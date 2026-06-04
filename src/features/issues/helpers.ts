import type { IssueCategory, IssuePriority, IssueStatus, VehicleIssueRow } from "@/types/database";

export const ISSUE_CATEGORIES = ["Mechanical", "Compliance", "Safety", "Admin", "Other"] as const;
export const ISSUE_PRIORITIES: IssuePriority[] = ["Low", "Medium", "High", "Critical"];
export const ISSUE_STATUSES: IssueStatus[] = ["Open", "In Progress", "Resolved", "Cancelled"];

// Suggested subcategories per top-level category. The UI renders these as a
// datalist so the user can pick one or type something new — keeps data clean
// without forcing an enum migration every time a new component comes up.
export const SUBCATEGORY_OPTIONS: Record<IssueCategory, string[]> = {
  Mechanical: [
    "Engine", "Gearbox", "Suspension", "Brakes", "Tyres", "Electrical",
    "Exhaust", "Cooling", "Steering", "Clutch", "Bodywork", "Other",
  ],
  Compliance: ["License Disc", "Insurance", "Roadworthy", "PDP", "Permit", "Other"],
  Safety: ["Accident", "Near-miss", "Tyre Burst", "Theft / Hijack", "Fire", "Other"],
  Admin: ["Fine", "Registration", "Paperwork", "Driver Dispute", "Other"],
  Other: ["Other"],
};

export const OPEN_STATUSES: IssueStatus[] = ["Open", "In Progress"];

export function isOpen(issue: Pick<VehicleIssueRow, "status">): boolean {
  return issue.status === "Open" || issue.status === "In Progress";
}

/** An issue is overdue when it's still open past its due date. */
export function isOverdue(issue: VehicleIssueRow, today: string = todayIso()): boolean {
  if (!isOpen(issue)) return false;
  if (!issue.due_date) return false;
  return issue.due_date < today;
}

export function daysUntilDue(issue: VehicleIssueRow, today: string = todayIso()): number | null {
  if (!issue.due_date) return null;
  const a = new Date(today + "T00:00:00Z").getTime();
  const b = new Date(issue.due_date + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86_400_000);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function priorityRank(p: IssuePriority): number {
  switch (p) {
    case "Critical":
      return 3;
    case "High":
      return 2;
    case "Medium":
      return 1;
    case "Low":
      return 0;
  }
}

export function statusBadgeVariant(
  s: IssueStatus,
): "secondary" | "warning" | "success" | "outline" {
  switch (s) {
    case "Open":
      return "warning";
    case "In Progress":
      return "secondary";
    case "Resolved":
      return "success";
    case "Cancelled":
      return "outline";
  }
}

export function priorityBadgeVariant(
  p: IssuePriority,
): "secondary" | "warning" | "success" | "outline" | "destructive" {
  switch (p) {
    case "Critical":
      return "destructive";
    case "High":
      return "warning";
    case "Medium":
      return "secondary";
    case "Low":
      return "outline";
  }
}
