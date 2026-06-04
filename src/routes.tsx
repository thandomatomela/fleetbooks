import { Route, Routes, Navigate } from "react-router-dom";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { VehiclesPage } from "@/features/vehicles/VehiclesPage";
import { VehicleDetailPage } from "@/features/vehicles/VehicleDetailPage";
import { DriversPage } from "@/features/drivers/DriversPage";
import { TransactionsPage } from "@/features/transactions/TransactionsPage";
import { MaintenancePage } from "@/features/maintenance/MaintenancePage";
import { LoansPage } from "@/features/loans/LoansPage";
import { PartsPage } from "@/features/parts/PartsPage";
import { AnalyticsPage } from "@/features/analytics/AnalyticsPage";
import { AccountsPage } from "@/features/accounts/AccountsPage";
import { ReconcilePage } from "@/features/reconciliation/ReconcilePage";
import { ImportPage } from "@/features/import/ImportPage";
import { IssuesPage } from "@/features/issues/IssuesPage";
import { EmployeesPage } from "@/features/employees/EmployeesPage";
import { PayrollPage } from "@/features/payroll/PayrollPage";
import { NotificationsPage } from "@/features/notifications/NotificationsPage";
import { RemindersPage } from "@/features/notifications/RemindersPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { SignupPage } from "@/features/auth/SignupPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { ForbiddenPage } from "@/features/auth/ForbiddenPage";
import { RequireAuth, RequireRole } from "@/features/auth/guards";
import { UsersAdminPage } from "@/features/admin/UsersAdminPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import type { Permissions } from "@/lib/permissions";

function Gate({ permission, children }: { permission: keyof Permissions; children: ReactNode }) {
  return <RequireRole permission={permission}>{children}</RequireRole>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/forbidden" element={<ForbiddenPage />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="vehicles" element={<Gate permission="canViewVehicles"><VehiclesPage /></Gate>} />
        <Route path="vehicles/:id" element={<Gate permission="canViewVehicles"><VehicleDetailPage /></Gate>} />
        <Route path="drivers" element={<Gate permission="canViewDrivers"><DriversPage /></Gate>} />
        <Route path="employees" element={<Gate permission="canViewEmployees"><EmployeesPage /></Gate>} />
        <Route path="payroll" element={<Gate permission="canViewPayroll"><PayrollPage /></Gate>} />
        <Route path="transactions" element={<Gate permission="canViewFinance"><TransactionsPage /></Gate>} />
        <Route path="maintenance" element={<Gate permission="canViewMaintenance"><MaintenancePage /></Gate>} />
        <Route path="loans" element={<Gate permission="canViewLoans"><LoansPage /></Gate>} />
        <Route path="parts" element={<Gate permission="canViewParts"><PartsPage /></Gate>} />
        <Route path="accounts" element={<Gate permission="canViewAccounts"><AccountsPage /></Gate>} />
        <Route path="reconcile" element={<Gate permission="canReconcile"><ReconcilePage /></Gate>} />
        <Route path="import" element={<Gate permission="canImport"><ImportPage /></Gate>} />
        <Route path="issues" element={<Gate permission="canViewIssues"><IssuesPage /></Gate>} />
        <Route path="analytics" element={<Gate permission="canViewAnalytics"><AnalyticsPage /></Gate>} />
        <Route path="notifications" element={<Gate permission="canViewNotifications"><NotificationsPage /></Gate>} />
        <Route path="admin/reminders" element={<Gate permission="canManageReminders"><RemindersPage /></Gate>} />
        <Route path="admin/users" element={<Gate permission="canManageUsers"><UsersAdminPage /></Gate>} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
