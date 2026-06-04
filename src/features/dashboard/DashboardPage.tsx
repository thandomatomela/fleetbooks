import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Banknote, Car, CreditCard, Gauge, Receipt, Siren, UserRound, Wallet, Wrench } from "lucide-react";

import { MetricCard } from "@/components/shared/MetricCard";
import { MonthNavigator } from "@/components/shared/MonthNavigator";
import { QueryState } from "@/components/shared/QueryState";
import { addMonths, currentMonth, daysUntil, type MonthCursor } from "@/lib/date";
import { money } from "@/lib/format";
import { useTransactions } from "@/features/transactions/api";
import { useVehicles } from "@/features/vehicles/api";
import { useMaintenance } from "@/features/maintenance/api";
import { useLoans } from "@/features/loans/api";
import { useDrivers } from "@/features/drivers/api";
import { paidInCurrentPeriodByDriver, paymentStatus } from "@/features/drivers/payment-logic";
import { useAccountBalances } from "@/features/accounts/api";
import { useIssues } from "@/features/issues/api";
import { isOpen as isIssueOpen, isOverdue as isIssueOverdue, todayIso } from "@/features/issues/helpers";
import { OverdueIssuesBanner } from "@/features/issues/OverdueIssuesBanner";

import { useAuth } from "@/features/auth/AuthProvider";

import { DailyCashflowChart } from "./DailyCashflowChart";
import { ExpenseSplitChart } from "./ExpenseSplitChart";
import { UpcomingAttention } from "./UpcomingAttention";
import { aggregate, expenseSplit, operationalMonthTransactions } from "./aggregation";

const SERVICE_THRESHOLD_KM = 3000;
const LICENSE_THRESHOLD_DAYS = 30;

function deltaLabel(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "No prior activity" : "New this month";
  const diff = current - previous;
  const pct = Math.round((diff / Math.abs(previous)) * 100);
  const sign = diff >= 0 ? "+" : "−";
  return `${sign}${Math.abs(pct)}% vs ${money(previous)}`;
}

export function DashboardPage() {
  const { permissions } = useAuth();
  const canSeeMoney = !!permissions?.canSeeMoney;
  const canViewVehicles = !!permissions?.canViewVehicles;
  const canViewIssues = !!permissions?.canViewIssues;
  const canViewDrivers = !!permissions?.canViewDrivers;

  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonth());
  const previous = useMemo(() => addMonths(cursor, -1), [cursor]);

  const transactions = useTransactions();
  const vehicles = useVehicles();
  const maintenance = useMaintenance();
  const loans = useLoans();
  const drivers = useDrivers();
  const balances = useAccountBalances();
  const issues = useIssues();

  const isLoading =
    transactions.isLoading || vehicles.isLoading || maintenance.isLoading || loans.isLoading;
  const isError =
    transactions.isError || vehicles.isError || maintenance.isError || loans.isError;

  const txList = transactions.data ?? [];
  const vList = vehicles.data ?? [];
  const mList = maintenance.data ?? [];
  const lList = loans.data ?? [];

  const current = useMemo(() => aggregate(txList, mList, cursor), [txList, mList, cursor]);
  const prior = useMemo(() => aggregate(txList, mList, previous), [txList, mList, previous]);
  const monthExpenseSplit = useMemo(() => expenseSplit(txList, cursor), [txList, cursor]);
  const monthTransactions = useMemo(
    () => operationalMonthTransactions(txList, cursor),
    [txList, cursor],
  );

  const openLoanBalance = lList.reduce((a, b) => a + Number(b.balance), 0);
  const activeAssignments = vList.filter((v) => v.assigned_driver_id).length;
  const unassigned = vList.length - activeAssignments;
  const dueSoon = vList.filter((v) => v.next_service_km - v.odometer_km <= SERVICE_THRESHOLD_KM);
  const licenseAlerts = vList.filter((v) => {
    const days = daysUntil(v.license_due);
    return days !== null && days <= LICENSE_THRESHOLD_DAYS;
  });
  const today = todayIso();
  const issuesList = issues.data ?? [];
  const openIssues = issuesList.filter(isIssueOpen).length;
  const overdueIssues = issuesList.filter((i) => isIssueOverdue(i, today)).length;

  // Rental-payment snapshot for the current billing period.
  const rentalPayments = useMemo(() => {
    const rentals = (drivers.data ?? []).filter((d) => d.type === "Rental" && d.status === "Active");
    const scheduled = rentals.filter((d) => d.payment_frequency && d.payment_day != null);
    const now = new Date();
    const paidByDriver = paidInCurrentPeriodByDriver(scheduled, txList, now);
    let paid = 0, overdue = 0, partial = 0, dueSoon = 0;
    for (const d of scheduled) {
      const s = paymentStatus(d, paidByDriver.get(d.id) ?? 0, now);
      if (s.tone === "paid") paid++;
      else if (s.tone === "overdue") overdue++;
      else if (s.tone === "partial") partial++;
      else if (s.tone === "due-soon") dueSoon++;
    }
    return { total: scheduled.length, paid, overdue, partial, dueSoon };
  }, [drivers.data, txList]);

  return (
    <div className="space-y-6">
      <MonthNavigator value={cursor} onChange={setCursor} />
      {canViewIssues ? <OverdueIssuesBanner /> : null}

      <QueryState isLoading={isLoading} isError={isError}>
        {canSeeMoney ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard title="Money In"         value={money(current.income)}      subtitle={deltaLabel(current.income, prior.income)}      icon={Banknote} />
            <MetricCard title="Money Out"        value={money(current.expense)}     subtitle={deltaLabel(current.expense, prior.expense)}    icon={Wallet} />
            <MetricCard title="Net Cashflow"     value={money(current.net)}         subtitle={deltaLabel(current.net, prior.net)}            icon={Receipt} />
            <MetricCard title="Maintenance Cost" value={money(current.maintenance)} subtitle={deltaLabel(current.maintenance, prior.maintenance)} icon={Wrench} />
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {canSeeMoney ? (
            <MetricCard title="Transactions" value={String(current.txCount)} subtitle={`${prior.txCount} last month`} icon={Receipt} />
          ) : null}
          {canSeeMoney ? (
            <MetricCard title="Open Driver Loans" value={money(openLoanBalance)} subtitle="Outstanding (all time)" icon={UserRound} />
          ) : null}
          {canViewVehicles ? (
            <MetricCard title="Assigned Vehicles" value={String(activeAssignments)} subtitle={`${unassigned} not assigned`} icon={Car} />
          ) : null}
          {canViewVehicles ? (
            <MetricCard title="Service Alerts" value={String(dueSoon.length)} subtitle={`Within ${SERVICE_THRESHOLD_KM.toLocaleString()} km of service`} icon={AlertTriangle} />
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {canViewVehicles ? (
            <MetricCard title="License Alerts" value={String(licenseAlerts.length)} subtitle={`Expiring within ${LICENSE_THRESHOLD_DAYS} days`} icon={AlertTriangle} />
          ) : null}
          {canViewIssues ? (
            <MetricCard title="Open Issues" value={String(openIssues)} subtitle={overdueIssues > 0 ? `${overdueIssues} overdue` : "No overdue items"} icon={Siren} />
          ) : null}
          {canViewDrivers && rentalPayments.total > 0 ? (
            <Link to="/drivers" className="block focus:outline-none focus:ring-2 focus:ring-ring rounded-xl">
              <MetricCard
                title="Rental Payments"
                value={`${rentalPayments.paid} / ${rentalPayments.total}`}
                subtitle={
                  rentalPayments.overdue > 0
                    ? `${rentalPayments.overdue} overdue`
                    : rentalPayments.partial > 0
                      ? `${rentalPayments.partial} partially paid`
                      : rentalPayments.dueSoon > 0
                        ? `${rentalPayments.dueSoon} due soon`
                        : "All on track this period"
                }
                icon={CreditCard}
              />
            </Link>
          ) : null}
        </div>

        {canSeeMoney && balances.data.length > 0 ? (
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Expected balances
              </h3>
              <p className="text-xs text-muted-foreground">
                Opening + income − expenses since opening date
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {balances.data
                .filter((b) => b.account.is_active)
                .map((b) => (
                  <MetricCard
                    key={b.account.id}
                    title={`${b.account.name} · ${b.account.kind}`}
                    value={money(b.expectedBalance)}
                    subtitle={`${b.txCount} entries · net ${money(b.netSinceOpening)}`}
                    icon={b.account.kind === "Cash" ? Wallet : Banknote}
                  />
                ))}
            </div>
          </div>
        ) : null}

        {canSeeMoney ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <DailyCashflowChart transactions={monthTransactions} cursor={cursor} />
            <ExpenseSplitChart data={monthExpenseSplit} />
          </div>
        ) : null}

        {canViewVehicles ? (
          <UpcomingAttention
            vehicles={vList}
            thresholdKm={SERVICE_THRESHOLD_KM}
            licenseWarnDays={LICENSE_THRESHOLD_DAYS}
          />
        ) : null}

        {canViewVehicles ? (
          <div className="flex items-center justify-end text-xs text-muted-foreground">
            <Gauge className="mr-1 h-3 w-3" /> Fleet size: {vList.length} vehicles
          </div>
        ) : null}
      </QueryState>
    </div>
  );
}
