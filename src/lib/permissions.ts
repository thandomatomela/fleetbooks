// Pure role → capability mapping. Used by route guards, the nav, and any
// component that needs to hide a money figure or a "Manage" action.
//
// Keep this file free of React and side-effects: the auth provider feeds a
// role into permissionsFor() and the result drives the UI.

import type { AppRole } from "@/types/database";

export interface Permissions {
  /** Money tiles, account balances, P&L charts, payroll amounts. */
  canSeeMoney: boolean;

  // Operational (fleet & people) — read.
  canViewVehicles: boolean;
  canViewDrivers: boolean;
  canViewMaintenance: boolean;
  canViewParts: boolean;
  canViewIssues: boolean;
  canViewEmployees: boolean;

  // Operational — write.
  canManageVehicles: boolean;
  canManageDrivers: boolean;
  canManageMaintenance: boolean;
  canManageParts: boolean;
  canManageEmployees: boolean;

  // Issues: Driver can only see/log issues against their own vehicle.
  canManageAllIssues: boolean;

  // Finance.
  canViewFinance: boolean;
  canManageFinance: boolean;
  canViewPayroll: boolean;
  canManagePayroll: boolean;
  canViewLoans: boolean;
  canManageLoans: boolean;
  canViewAccounts: boolean;
  canManageAccounts: boolean;
  canReconcile: boolean;
  canImport: boolean;

  // Insights & ops tooling.
  canViewAnalytics: boolean;
  canViewNotifications: boolean;
  canManageReminders: boolean;

  // Admin.
  canManageUsers: boolean;
  /** Edit company branding and custom category lists. Admin only. */
  canEditSettings: boolean;
}

const ADMIN: Permissions = {
  canSeeMoney: true,
  canViewVehicles: true,
  canViewDrivers: true,
  canViewMaintenance: true,
  canViewParts: true,
  canViewIssues: true,
  canViewEmployees: true,
  canManageVehicles: true,
  canManageDrivers: true,
  canManageMaintenance: true,
  canManageParts: true,
  canManageEmployees: true,
  canManageAllIssues: true,
  canViewFinance: true,
  canManageFinance: true,
  canViewPayroll: true,
  canManagePayroll: true,
  canViewLoans: true,
  canManageLoans: true,
  canViewAccounts: true,
  canManageAccounts: true,
  canReconcile: true,
  canImport: true,
  canViewAnalytics: true,
  canViewNotifications: true,
  canManageReminders: true,
  canManageUsers: true,
  canEditSettings: true,
};

const ACCOUNTANT: Permissions = {
  ...ADMIN,
  // Read-only on operational data; full control over money.
  canManageVehicles: false,
  canManageDrivers: false,
  canManageMaintenance: false,
  canManageParts: false,
  canManageEmployees: false,
  canManageAllIssues: false,
  canManageReminders: false,
  canManageUsers: false,
  canEditSettings: false,
};

const WORKER: Permissions = {
  canSeeMoney: false,
  canViewVehicles: true,
  canViewDrivers: true,
  canViewMaintenance: true,
  canViewParts: true,
  canViewIssues: true,
  canViewEmployees: true,
  canManageVehicles: true,
  canManageDrivers: true,
  canManageMaintenance: true,
  canManageParts: true,
  canManageEmployees: false,
  canManageAllIssues: true,
  canViewFinance: false,
  canManageFinance: false,
  canViewPayroll: false,
  canManagePayroll: false,
  canViewLoans: false,
  canManageLoans: false,
  canViewAccounts: false,
  canManageAccounts: false,
  canReconcile: false,
  canImport: false,
  canViewAnalytics: false,
  canViewNotifications: true,
  canManageReminders: false,
  canManageUsers: false,
  canEditSettings: false,
};

const DRIVER: Permissions = {
  canSeeMoney: false,
  canViewVehicles: false,
  canViewDrivers: false,
  canViewMaintenance: false,
  canViewParts: false,
  canViewIssues: true,
  canViewEmployees: false,
  canManageVehicles: false,
  canManageDrivers: false,
  canManageMaintenance: false,
  canManageParts: false,
  canManageEmployees: false,
  canManageAllIssues: false,
  canViewFinance: false,
  canManageFinance: false,
  canViewPayroll: false,
  canManagePayroll: false,
  canViewLoans: false,
  canManageLoans: false,
  canViewAccounts: false,
  canManageAccounts: false,
  canReconcile: false,
  canImport: false,
  canViewAnalytics: false,
  canViewNotifications: false,
  canManageReminders: false,
  canManageUsers: false,
  canEditSettings: false,
};

export function permissionsFor(role: AppRole): Permissions {
  switch (role) {
    case "Admin":      return ADMIN;
    case "Accountant": return ACCOUNTANT;
    case "Worker":     return WORKER;
    case "Driver":     return DRIVER;
  }
}
