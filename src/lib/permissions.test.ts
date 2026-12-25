import { describe, expect, it } from "vitest";

import { permissionsFor } from "./permissions";

describe("permissionsFor", () => {
  it("Admin has every capability", () => {
    const p = permissionsFor("Admin");
    expect(Object.values(p).every((v) => v === true)).toBe(true);
  });

  it("Accountant sees money but cannot manage operational data", () => {
    const p = permissionsFor("Accountant");
    expect(p.canSeeMoney).toBe(true);
    expect(p.canViewFinance).toBe(true);
    expect(p.canManageFinance).toBe(true);
    expect(p.canViewVehicles).toBe(true);
    expect(p.canViewDrivers).toBe(true);
    expect(p.canManageVehicles).toBe(false);
    expect(p.canManageDrivers).toBe(false);
    expect(p.canManageUsers).toBe(false);
  });

  it("Worker manages fleet but never sees money", () => {
    const p = permissionsFor("Worker");
    expect(p.canManageReminders).toBe(false);
    expect(p.canSeeMoney).toBe(false);
    expect(p.canViewFinance).toBe(false);
    expect(p.canManageFinance).toBe(false);
    expect(p.canViewPayroll).toBe(false);
    expect(p.canViewLoans).toBe(false);
    expect(p.canViewAccounts).toBe(false);
    expect(p.canManageVehicles).toBe(true);
    expect(p.canManageDrivers).toBe(true);
    expect(p.canManageMaintenance).toBe(true);
    expect(p.canManageAllIssues).toBe(true);
    expect(p.canManageUsers).toBe(false);
  });

  it("Driver only sees their own issues", () => {
    const p = permissionsFor("Driver");
    expect(p.canSeeMoney).toBe(false);
    expect(p.canViewIssues).toBe(true);
    expect(p.canManageAllIssues).toBe(false);
    expect(p.canViewVehicles).toBe(false);
    expect(p.canViewDrivers).toBe(false);
    expect(p.canViewFinance).toBe(false);
    expect(p.canViewAnalytics).toBe(false);
    expect(p.canManageUsers).toBe(false);
  });

  it("only Admin can manage users", () => {
    expect(permissionsFor("Admin").canManageUsers).toBe(true);
    expect(permissionsFor("Accountant").canManageUsers).toBe(false);
    expect(permissionsFor("Worker").canManageUsers).toBe(false);
    expect(permissionsFor("Driver").canManageUsers).toBe(false);
  });

  it("only Admin and Accountant see money", () => {
    expect(permissionsFor("Admin").canSeeMoney).toBe(true);
    expect(permissionsFor("Accountant").canSeeMoney).toBe(true);
    expect(permissionsFor("Worker").canSeeMoney).toBe(false);
    expect(permissionsFor("Driver").canSeeMoney).toBe(false);
  });

  it("only Admin can edit organization settings", () => {
    expect(permissionsFor("Admin").canEditSettings).toBe(true);
    expect(permissionsFor("Accountant").canEditSettings).toBe(false);
    expect(permissionsFor("Worker").canEditSettings).toBe(false);
    expect(permissionsFor("Driver").canEditSettings).toBe(false);
  });
});
