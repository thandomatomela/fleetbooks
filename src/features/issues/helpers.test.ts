import { describe, expect, it } from "vitest";

import type { IssuePriority, IssueStatus, VehicleIssueRow } from "@/types/database";

import {
  daysUntilDue,
  isOpen,
  isOverdue,
  priorityBadgeVariant,
  priorityRank,
  statusBadgeVariant,
} from "./helpers";

function issue(overrides: Partial<VehicleIssueRow> = {}): VehicleIssueRow {
  return {
    id: "i1",
    code: "I001",
    vehicle_id: "v1",
    title: "Test",
    description: null,
    category: "Mechanical",
    subcategory: null,
    priority: "Medium",
    status: "Open",
    reported_date: "2026-04-01",
    due_date: null,
    resolved_date: null,
    resolution_note: null,
    linked_maintenance_id: null,
    linked_transaction_id: null,
    reported_by_driver_id: null,
    cost_estimate: null,
    created_at: "2026-04-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("priorityRank", () => {
  it("orders priorities from Low (0) to Critical (3)", () => {
    const ps: IssuePriority[] = ["Low", "Medium", "High", "Critical"];
    const ranked = [...ps].sort((a, b) => priorityRank(a) - priorityRank(b));
    expect(ranked).toEqual(["Low", "Medium", "High", "Critical"]);
  });
});

describe("isOpen", () => {
  it.each<[IssueStatus, boolean]>([
    ["Open", true],
    ["In Progress", true],
    ["Resolved", false],
    ["Cancelled", false],
  ])("returns %s -> %s", (status, expected) => {
    expect(isOpen({ status })).toBe(expected);
  });
});

describe("isOverdue", () => {
  const today = "2026-04-20";

  it("is overdue when open and due_date is before today", () => {
    expect(isOverdue(issue({ status: "Open", due_date: "2026-04-10" }), today)).toBe(true);
  });

  it("is not overdue when due_date equals today", () => {
    expect(isOverdue(issue({ status: "Open", due_date: "2026-04-20" }), today)).toBe(false);
  });

  it("is not overdue when due_date is in the future", () => {
    expect(isOverdue(issue({ status: "Open", due_date: "2026-04-30" }), today)).toBe(false);
  });

  it("is never overdue when resolved or cancelled, even past due_date", () => {
    expect(isOverdue(issue({ status: "Resolved", due_date: "2026-04-01" }), today)).toBe(false);
    expect(isOverdue(issue({ status: "Cancelled", due_date: "2026-04-01" }), today)).toBe(false);
  });

  it("returns false when due_date is null", () => {
    expect(isOverdue(issue({ status: "Open", due_date: null }), today)).toBe(false);
  });
});

describe("daysUntilDue", () => {
  const today = "2026-04-20";

  it("returns null when due_date is missing", () => {
    expect(daysUntilDue(issue({ due_date: null }), today)).toBeNull();
  });

  it("returns positive days for a future due date", () => {
    expect(daysUntilDue(issue({ due_date: "2026-04-25" }), today)).toBe(5);
  });

  it("returns 0 for today", () => {
    expect(daysUntilDue(issue({ due_date: "2026-04-20" }), today)).toBe(0);
  });

  it("returns negative days for a past due date", () => {
    expect(daysUntilDue(issue({ due_date: "2026-04-15" }), today)).toBe(-5);
  });
});

describe("badge variants", () => {
  it("maps every status to a defined variant", () => {
    const all: IssueStatus[] = ["Open", "In Progress", "Resolved", "Cancelled"];
    for (const s of all) {
      expect(typeof statusBadgeVariant(s)).toBe("string");
    }
  });

  it("Critical priority surfaces the destructive variant", () => {
    expect(priorityBadgeVariant("Critical")).toBe("destructive");
  });
});
