import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { VehicleType, VehicleUseType } from "@/types/database";
import { Button } from "@/components/ui/button";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MetricCard } from "@/components/shared/MetricCard";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { money } from "@/lib/format";
import { useDrivers } from "@/features/drivers/api";
import { useIssues } from "@/features/issues/api";
import { useMaintenance } from "@/features/maintenance/api";
import { useTransactions } from "@/features/transactions/api";
import { useVehicles } from "@/features/vehicles/api";

import {
  driverEarnings,
  driverIssueStats,
  monthlyVehicleIncome,
  subcategoryCounts,
  topN,
  vehicleEarnings,
  vehicleIssueStats,
  WINDOW_LABELS,
  type AnalyticsWindow,
  type VehicleTrend,
} from "./aggregation";

const WINDOW_OPTIONS: AnalyticsWindow[] = ["this-month", "last-month", "ytd", "all-time"];
const BAR_COLOR = "#0f172a";
const INCOME_COLOR = "#059669";
const EXPENSE_COLOR = "#dc2626";

// Car vs Bike tint so the reader can spot the split on the fly.
const VEHICLE_TYPE_COLOR: Record<VehicleType, string> = {
  Car: "#0f172a",   // slate-900
  Bike: "#0ea5e9",  // sky-500
};

// Neutral palette for categorical donuts (subcategory distribution).
const DONUT_PALETTE = [
  "#0f172a", "#0ea5e9", "#059669", "#f59e0b", "#dc2626",
  "#7c3aed", "#db2777", "#14b8a6", "#84cc16", "#ea580c",
  "#64748b",
];

export function AnalyticsPage() {
  const [window, setWindow] = useState<AnalyticsWindow>("this-month");
  const [scope, setScope] = useState<VehicleUseType>("Rental");
  const [drillVehicleId, setDrillVehicleId] = useState<string>("");

  const transactions = useTransactions();
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const issues = useIssues();
  const maintenance = useMaintenance();

  const isLoading =
    transactions.isLoading || vehicles.isLoading || drivers.isLoading ||
    issues.isLoading || maintenance.isLoading;
  const isError =
    transactions.isError || vehicles.isError || drivers.isError ||
    issues.isError || maintenance.isError;

  // Keep Pool/Rental subsets handy. Rankings run against the current `scope`;
  // the headline "Fleet gross income" tile stays fleet-wide by design — pool
  // cars earn and cost money too, so aggregate cashflow spans both.
  const scopedVehicles = useMemo(
    () => (vehicles.data ?? []).filter((v) => v.use_type === scope),
    [vehicles.data, scope],
  );
  const scopedDrivers = useMemo(
    () => (drivers.data ?? []).filter((d) =>
      scope === "Rental" ? d.type === "Rental" : d.type === "Salaried",
    ),
    [drivers.data, scope],
  );
  const hasPool = useMemo(
    () => (vehicles.data ?? []).some((v) => v.use_type === "Pool"),
    [vehicles.data],
  );

  const vehAll = useMemo(
    () => vehicleEarnings(transactions.data ?? [], vehicles.data ?? [], window),
    [transactions.data, vehicles.data, window],
  );
  const veh = useMemo(
    () => vehicleEarnings(transactions.data ?? [], scopedVehicles, window),
    [transactions.data, scopedVehicles, window],
  );
  const drv = useMemo(
    () => driverEarnings(transactions.data ?? [], scopedDrivers, window),
    [transactions.data, scopedDrivers, window],
  );
  const topIncomeV = useMemo(() => topN(veh, 10, (r) => r.income), [veh]);
  const topNetV = useMemo(() => topN(veh, 10, (r) => r.net), [veh]);
  const topIncomeD = useMemo(() => topN(drv, 10, (r) => r.income), [drv]);

  // Worst net (most negative). Only include vehicles with any activity.
  const worstNetV = useMemo(
    () => veh
      .filter((r) => r.income !== 0 || r.expenses !== 0)
      .sort((a, b) => a.net - b.net)
      .slice(0, 5),
    [veh],
  );
  // "Least earning" = vehicles that earned the least but still earned
  // something — excludes the completely idle ones so the list is useful.
  const leastIncomeV = useMemo(
    () => veh
      .filter((r) => r.income > 0)
      .sort((a, b) => a.income - b.income)
      .slice(0, 5),
    [veh],
  );

  // Last 6 months of income per vehicle, independent of the window picker.
  // Used to show spark-line trends for the top / bottom performers so you
  // can tell whether a leader is coasting or ramping up.
  const trends = useMemo(
    () => monthlyVehicleIncome(transactions.data ?? [], scopedVehicles, 6),
    [transactions.data, scopedVehicles],
  );
  const topTrend = useMemo(
    () => trends.filter((r) => r.total > 0).sort((a, b) => b.total - a.total).slice(0, 3),
    [trends],
  );
  const bottomTrend = useMemo(
    () => trends.filter((r) => r.total > 0).sort((a, b) => a.total - b.total).slice(0, 3),
    [trends],
  );

  // Fleet-wide issue stats feed the top MetricCards and the components tab;
  // `scopedStats` narrows to the current Rental/Pool rankings.
  const statsAll = useMemo(
    () => vehicleIssueStats(
      issues.data ?? [], vehicles.data ?? [], maintenance.data ?? [], transactions.data ?? [],
    ),
    [issues.data, vehicles.data, maintenance.data, transactions.data],
  );
  const stats = useMemo(
    () => vehicleIssueStats(
      issues.data ?? [], scopedVehicles, maintenance.data ?? [], transactions.data ?? [],
    ),
    [issues.data, scopedVehicles, maintenance.data, transactions.data],
  );
  const worstOffenders = useMemo(() => topN(stats, 10, (r) => r.total), [stats]);
  const mostExpensive = useMemo(() => topN(stats, 10, (r) => r.cost), [stats]);
  const avgResolution = useMemo(() => {
    const withDays = statsAll.filter((s) => s.avgResolutionDays !== null);
    if (withDays.length === 0) return null;
    const sum = withDays.reduce((a, s) => a + (s.avgResolutionDays ?? 0), 0);
    return sum / withDays.length;
  }, [statsAll]);

  const driverIssues = useMemo(
    () => driverIssueStats(issues.data ?? [], scopedVehicles, scopedDrivers),
    [issues.data, scopedVehicles, scopedDrivers],
  );
  const problemDrivers = useMemo(
    () => topN(driverIssues, 10, (r) => r.total),
    [driverIssues],
  );

  const subcatAll = useMemo(() => subcategoryCounts(issues.data ?? []), [issues.data]);
  const subcatForVehicle = useMemo(
    () => subcategoryCounts(issues.data ?? [], drillVehicleId || undefined),
    [issues.data, drillVehicleId],
  );

  const topVehicleNet = topNetV[0];
  const topDriverIncome = topIncomeD[0];
  // Combined fleet income (all vehicles) drives the headline MetricCard.
  // Rank-share percentages inside the scoped tables use `fleetGrossScoped`
  // so "25% of fleet" means "25% of the scope you're currently viewing".
  const fleetGross = vehAll.reduce((a, r) => a + r.income, 0);
  const fleetGrossScoped = veh.reduce((a, r) => a + r.income, 0);
  const totalDriverIncome = drv.reduce((a, r) => a + r.income, 0);
  const totalOpenIssues = statsAll.reduce((a, r) => a + r.open, 0);

  // Plain-English bullets at the top of each tab. Kept as strings so the
  // layout stays simple — richer elements can come later if needed.
  const performerHeadlines = buildPerformerHeadlines({
    topIncomeV, worstNetV, leastIncomeV, topIncomeD,
    fleetGross: fleetGrossScoped, totalDriverIncome, window, scope,
  });
  const issueHeadlines = buildIssueHeadlines({
    worstOffenders, mostExpensive, problemDrivers,
    totalOpenIssues, avgResolution,
  });

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Analytics"
        description="Who makes the money, which cars break the most, and what they break."
      />

      <Tabs defaultValue="performers" className="space-y-4">
        <TabsList>
          <TabsTrigger value="performers">Top performers</TabsTrigger>
          <TabsTrigger value="issues">Issue insights</TabsTrigger>
          <TabsTrigger value="components">Component drill-down</TabsTrigger>
        </TabsList>

        <TabsContent value="performers" className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Window</span>
              <Select value={window} onValueChange={(v) => setWindow(v as AnalyticsWindow)}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {WINDOW_OPTIONS.map((w) => (
                    <SelectItem key={w} value={w}>{WINDOW_LABELS[w]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ScopeToggle scope={scope} onChange={setScope} hasPool={hasPool} />
          </div>

          <HeadlinesCard
            title={`Highlights — ${WINDOW_LABELS[window]} · ${scope}`}
            bullets={performerHeadlines}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard title="Fleet gross income" value={money(fleetGross)} subtitle={`${WINDOW_LABELS[window]} · all vehicles`} />
            <MetricCard
              title={`#1 ${scope === "Rental" ? "rental" : "pool"} vehicle (net)`}
              value={topVehicleNet ? topVehicleNet.registration : "—"}
              subtitle={topVehicleNet ? `${topVehicleNet.vehicle_code} · ${money(topVehicleNet.net)}` : "No data"}
            />
            <MetricCard
              title={`#1 ${scope === "Rental" ? "rental" : "salaried"} driver (income)`}
              value={topDriverIncome ? topDriverIncome.driver_name : "—"}
              subtitle={topDriverIncome ? `${topDriverIncome.driver_code} · ${money(topDriverIncome.income)}` : "No data"}
            />
            <MetricCard title="Vehicles earning" value={String(topIncomeV.length)} subtitle={`of ${veh.length} ${scope.toLowerCase()} vehicles`} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <TrendStripCard
              title={`Top 3 ${scope.toLowerCase()} vehicles — 6-month income trend`}
              rows={topTrend}
              color={INCOME_COLOR}
              emptyMessage="No vehicle income in the last 6 months."
            />
            <TrendStripCard
              title={`Bottom 3 ${scope.toLowerCase()} vehicles — 6-month income trend`}
              rows={bottomTrend}
              color={EXPENSE_COLOR}
              emptyMessage="Not enough vehicles with income to rank."
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <RankedTableCard
              title={`Top earning ${scope.toLowerCase()} vehicles`}
              columns={["Reg", "Code", "Income", "Expenses", "Net", "Share"]}
              rows={topIncomeV.map((r, i) => [
                `${i + 1}. ${r.registration}`,
                r.vehicle_code,
                money(r.income),
                money(r.expenses),
                money(r.net),
                pct(r.income, fleetGrossScoped),
              ])}
              emptyMessage="No vehicle income in this window."
            />
            <RankedTableCard
              title="Least earning vehicles (still active)"
              columns={["Reg", "Code", "Income", "Expenses", "Net"]}
              rows={leastIncomeV.map((r, i) => [
                `${i + 1}. ${r.registration}`,
                r.vehicle_code,
                money(r.income),
                money(r.expenses),
                money(r.net),
              ])}
              emptyMessage="No vehicles with income to rank."
            />
            <RankedTableCard
              title="Worst net — losing money"
              columns={["Reg", "Code", "Income", "Expenses", "Net"]}
              rows={worstNetV.map((r, i) => [
                `${i + 1}. ${r.registration}`,
                r.vehicle_code,
                money(r.income),
                money(r.expenses),
                money(r.net),
              ])}
              emptyMessage="Every active vehicle is in the black."
            />
            <RankedTableCard
              title="Top earning drivers"
              columns={["Driver", "Code", "Income", "Expenses", "Net", "Share"]}
              rows={topIncomeD.map((r, i) => [
                `${i + 1}. ${r.driver_name}`,
                r.driver_code,
                money(r.income),
                money(r.expenses),
                money(r.net),
                pct(r.income, totalDriverIncome),
              ])}
              emptyMessage="No driver-linked transactions in this window."
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard
              title="Top earning vehicles"
              isLoading={isLoading} isError={isError} empty={topIncomeV.length === 0}
              footer={<VehicleTypeLegend />}
            >
              <HorizontalBar
                data={topIncomeV} labelKey="registration" valueKey="income"
                formatter={money}
                colorOf={(r) => VEHICLE_TYPE_COLOR[r.type]}
              />
            </ChartCard>
            <ChartCard
              title="Top net vehicles (income − expenses)"
              isLoading={isLoading} isError={isError} empty={topNetV.length === 0}
              footer={<VehicleTypeLegend />}
            >
              <HorizontalBar
                data={topNetV} labelKey="registration" valueKey="net"
                formatter={money}
                colorOf={(r) => VEHICLE_TYPE_COLOR[r.type]}
              />
            </ChartCard>
            <ChartCard title="Top earning drivers" isLoading={isLoading} isError={isError} empty={topIncomeD.length === 0}>
              <HorizontalBar data={topIncomeD} labelKey="driver_name" valueKey="income" color={INCOME_COLOR} formatter={money} />
            </ChartCard>
            <ChartCard title="Vehicle income vs expenses" isLoading={isLoading} isError={isError} empty={topIncomeV.length === 0}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topIncomeV}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="registration" />
                  <YAxis />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Bar dataKey="income"   name="Income"   fill={INCOME_COLOR}  radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill={EXPENSE_COLOR} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </TabsContent>

        <TabsContent value="issues" className="space-y-4">
          <div className="flex items-center gap-4">
            <ScopeToggle scope={scope} onChange={setScope} hasPool={hasPool} />
          </div>
          <HeadlinesCard title={`Highlights — issues · ${scope}`} bullets={issueHeadlines} />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <MetricCard
              title={`Worst offender (${scope.toLowerCase()})`}
              value={worstOffenders[0]?.registration ?? "—"}
              subtitle={worstOffenders[0] ? `${worstOffenders[0].total} issues · ${worstOffenders[0].open} open` : "No issues logged"}
            />
            <MetricCard
              title={`Most expensive (${scope.toLowerCase()})`}
              value={mostExpensive[0]?.registration ?? "—"}
              subtitle={mostExpensive[0] ? `${money(mostExpensive[0].cost)} in linked costs` : "No linked costs yet"}
            />
            <MetricCard
              title={`Problem ${scope === "Rental" ? "rental" : "salaried"} driver`}
              value={problemDrivers[0]?.driver_name ?? "—"}
              subtitle={problemDrivers[0] ? `${problemDrivers[0].total} issues across ${problemDrivers[0].vehiclesDriven} vehicle(s)` : "No assigned-vehicle issues"}
            />
            <MetricCard
              title="Avg time to resolve"
              value={avgResolution === null ? "—" : `${avgResolution.toFixed(1)} d`}
              subtitle="Reported → Resolved, fleet-wide"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <RankedTableCard
              title="Worst offenders — most issues logged"
              columns={["Reg", "Code", "Total", "Open", "Resolved"]}
              rows={worstOffenders.map((r, i) => [
                `${i + 1}. ${r.registration}`,
                r.vehicle_code,
                String(r.total),
                String(r.open),
                String(r.resolved),
              ])}
              emptyMessage="No issues logged yet."
            />
            <RankedTableCard
              title="Most expensive issues by vehicle"
              columns={["Reg", "Code", "Total cost", "Issues", "Avg / issue"]}
              rows={mostExpensive.map((r, i) => [
                `${i + 1}. ${r.registration}`,
                r.vehicle_code,
                money(r.cost),
                String(r.total),
                money(r.total > 0 ? r.cost / r.total : 0),
              ])}
              emptyMessage="No linked maintenance or expense costs yet."
            />
            <RankedTableCard
              title="Problem drivers — most issues (current assignments)"
              columns={["Driver", "Code", "Total", "Open", "Vehicles"]}
              rows={problemDrivers.map((r, i) => [
                `${i + 1}. ${r.driver_name}`,
                r.driver_code,
                String(r.total),
                String(r.open),
                String(r.vehiclesDriven),
              ])}
              hint="Counts are based on who is currently assigned to each vehicle, so recent reassignments will reshuffle history."
              emptyMessage="No issues tied to an assigned driver yet."
            />
            <ChartCard
              title="Worst offenders (chart)"
              isLoading={isLoading} isError={isError} empty={worstOffenders.length === 0}
              footer={<VehicleTypeLegend />}
            >
              <HorizontalBar
                data={worstOffenders} labelKey="registration" valueKey="total"
                colorOf={(r) => VEHICLE_TYPE_COLOR[r.type]}
              />
            </ChartCard>
          </div>
        </TabsContent>

        <TabsContent value="components" className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Vehicle</span>
            <Select value={drillVehicleId || "__all__"} onValueChange={(v) => setDrillVehicleId(v === "__all__" ? "" : v)}>
              <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All vehicles</SelectItem>
                {(vehicles.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.code} · {v.registration}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title="Issues by component — fleet-wide" isLoading={isLoading} isError={isError} empty={subcatAll.length === 0}>
              <ComponentDonut data={subcatAll} />
            </ChartCard>
            <RankedTableCard
              title="Component counts — fleet-wide"
              columns={["Component", "Count", "Share"]}
              rows={subcatAll.map((r, i) => [
                `${i + 1}. ${r.subcategory}`,
                String(r.count),
                pct(r.count, subcatAll.reduce((a, x) => a + x.count, 0)),
              ])}
              emptyMessage="No issues logged yet."
            />
            <ChartCard
              title={drillVehicleId ? "Issues by component — selected vehicle" : "Select a vehicle to drill in"}
              isLoading={isLoading}
              isError={isError}
              empty={subcatForVehicle.length === 0}
            >
              <ComponentDonut data={subcatForVehicle} />
            </ChartCard>
            <RankedTableCard
              title={drillVehicleId ? "Component counts — selected vehicle" : "Pick a vehicle to see its component counts"}
              columns={["Component", "Count", "Share"]}
              rows={subcatForVehicle.map((r, i) => [
                `${i + 1}. ${r.subcategory}`,
                String(r.count),
                pct(r.count, subcatForVehicle.reduce((a, x) => a + x.count, 0)),
              ])}
              emptyMessage={drillVehicleId ? "No issues for this vehicle." : "Pick a vehicle above."}
            />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function pct(part: number, total: number): string {
  if (total <= 0) return "—";
  return `${Math.round((part / total) * 100)}%`;
}

interface HeadlinesCardProps {
  title: string;
  bullets: string[];
}

function HeadlinesCard({ title, bullets }: HeadlinesCardProps) {
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        {bullets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not enough data yet to call a winner.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {bullets.map((b, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-primary/70" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface RankedTableCardProps {
  title: string;
  columns: string[];
  rows: string[][];
  emptyMessage: string;
  hint?: string;
}

function RankedTableCard({ title, columns, rows, emptyMessage, hint }: RankedTableCardProps) {
  const onExport = () => downloadCsv(`${slugify(title)}.csv`, columns, rows);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{title}</CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={onExport}
          disabled={rows.length === 0}
          className="h-8"
        >
          <Download className="mr-1.5 h-3.5 w-3.5" />
          CSV
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <div className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c, i) => (
                    <TableHead key={c} className={i === 0 ? "" : "text-right"}>{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    {r.map((cell, j) => (
                      <TableCell
                        key={j}
                        className={j === 0 ? "font-medium" : "text-right tabular-nums"}
                      >
                        {cell}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {hint ? <div className="px-6 pb-4 text-xs text-muted-foreground">{hint}</div> : null}
    </Card>
  );
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function escapeCsvCell(s: string): string {
  if (s.includes(",") || s.includes("\"") || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Builds a CSV blob from rectangular data and triggers a download. No
 * dependency: `URL.createObjectURL` + an anchor element is all you need. */
function downloadCsv(filename: string, columns: string[], rows: string[][]): void {
  const lines = [columns, ...rows].map((r) => r.map(escapeCsvCell).join(","));
  // BOM helps Excel open UTF-8 CSVs without mangling the first column.
  const blob = new Blob(["\uFEFF", lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface TrendStripCardProps {
  title: string;
  rows: VehicleTrend[];
  color: string;
  emptyMessage: string;
}

function TrendStripCard({ title, rows, color, emptyMessage }: TrendStripCardProps) {
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <ul className="divide-y">
            {rows.map((r, i) => {
              const latest = r.points.at(-1)?.income ?? 0;
              const prior = r.points.length >= 2 ? r.points[r.points.length - 2]!.income : 0;
              const delta = latest - prior;
              return (
                <li key={r.vehicle_id} className="flex items-center gap-3 py-3">
                  <span className="w-6 text-sm text-muted-foreground tabular-nums">#{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.registration}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.vehicle_code} · {r.vehicle_name}</p>
                  </div>
                  <Sparkline points={r.points} color={color} />
                  <div className="w-28 text-right">
                    <p className="text-sm font-medium tabular-nums">{money(r.total)}</p>
                    <p className={`text-xs tabular-nums ${delta >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {delta >= 0 ? "▲" : "▼"} {money(Math.abs(delta))}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface SparklineProps {
  points: { label: string; income: number }[];
  color: string;
}

function Sparkline({ points, color }: SparklineProps) {
  return (
    <div className="h-10 w-32 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <Tooltip
            formatter={(v: number) => money(v)}
            labelFormatter={(l: string) => l}
            contentStyle={{ fontSize: 11, padding: "4px 8px" }}
          />
          <Line
            type="monotone"
            dataKey="income"
            stroke={color}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---- Narrative headline builders --------------------------------------------

interface PerformerInput {
  topIncomeV: { registration: string; vehicle_code: string; income: number }[];
  worstNetV: { registration: string; vehicle_code: string; net: number }[];
  leastIncomeV: { registration: string; vehicle_code: string; income: number }[];
  topIncomeD: { driver_name: string; driver_code: string; income: number }[];
  fleetGross: number;
  totalDriverIncome: number;
  window: AnalyticsWindow;
  scope: VehicleUseType;
}

function buildPerformerHeadlines(x: PerformerInput): string[] {
  const out: string[] = [];
  const win = WINDOW_LABELS[x.window].toLowerCase();
  const scopeLabel = x.scope === "Rental" ? "rental" : "pool";

  if (x.topIncomeV[0]) {
    const v = x.topIncomeV[0];
    const share = pct(v.income, x.fleetGross);
    const gap = x.topIncomeV[1] ? v.income - x.topIncomeV[1].income : 0;
    const gapStr = x.topIncomeV[1] ? ` (${money(gap)} ahead of #2)` : "";
    out.push(`Top earning ${scopeLabel} vehicle (${win}): ${v.registration} (${v.vehicle_code}) — ${money(v.income)}, ${share} of ${scopeLabel} income${gapStr}.`);
  }
  if (x.leastIncomeV[0] && x.topIncomeV[0] && x.leastIncomeV[0].vehicle_code !== x.topIncomeV[0].vehicle_code) {
    const v = x.leastIncomeV[0];
    out.push(`Least earning active ${scopeLabel} vehicle: ${v.registration} (${v.vehicle_code}) — only ${money(v.income)}.`);
  }
  if (x.worstNetV[0] && x.worstNetV[0].net < 0) {
    const v = x.worstNetV[0];
    out.push(`Losing money: ${v.registration} (${v.vehicle_code}) is ${money(Math.abs(v.net))} in the red.`);
  }
  if (x.topIncomeD[0]) {
    const d = x.topIncomeD[0];
    const share = pct(d.income, x.totalDriverIncome);
    const driverLabel = x.scope === "Rental" ? "rental" : "salaried";
    out.push(`Top earning ${driverLabel} driver: ${d.driver_name} (${d.driver_code}) — ${money(d.income)}, ${share} of ${driverLabel}-driver income.`);
  }
  return out;
}

interface IssueInput {
  worstOffenders: { registration: string; vehicle_code: string; total: number; open: number }[];
  mostExpensive: { registration: string; vehicle_code: string; cost: number; total: number }[];
  problemDrivers: { driver_name: string; driver_code: string; total: number; open: number; vehiclesDriven: number }[];
  totalOpenIssues: number;
  avgResolution: number | null;
}

function buildIssueHeadlines(x: IssueInput): string[] {
  const out: string[] = [];
  if (x.worstOffenders[0]) {
    const v = x.worstOffenders[0];
    out.push(`Worst offender: ${v.registration} (${v.vehicle_code}) — ${v.total} issues logged, ${v.open} still open.`);
  }
  if (x.mostExpensive[0] && x.mostExpensive[0].cost > 0) {
    const v = x.mostExpensive[0];
    out.push(`Most expensive to run: ${v.registration} (${v.vehicle_code}) — ${money(v.cost)} in linked maintenance/expenses across ${v.total} issue(s).`);
  }
  if (x.problemDrivers[0]) {
    const d = x.problemDrivers[0];
    out.push(`Problem driver: ${d.driver_name} (${d.driver_code}) — ${d.total} issues across ${d.vehiclesDriven} vehicle(s), ${d.open} open.`);
  }
  out.push(`Fleet health: ${x.totalOpenIssues} open issue(s) right now${x.avgResolution !== null ? `, avg resolution ${x.avgResolution.toFixed(1)} day(s)` : ""}.`);
  return out;
}


interface ChartCardProps {
  title: string;
  isLoading: boolean;
  isError: boolean;
  empty: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

function ChartCard({ title, isLoading, isError, empty, footer, children }: ChartCardProps) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent className={footer ? "h-72" : "h-80"}>
        <QueryState
          isLoading={isLoading}
          isError={isError}
          isEmpty={!isLoading && empty}
          emptyMessage="No data in this period."
        >
          {children}
        </QueryState>
      </CardContent>
      {footer ? <div className="px-6 pb-4 text-xs text-muted-foreground">{footer}</div> : null}
    </Card>
  );
}

interface HorizontalBarProps<T> {
  data: T[];
  labelKey: keyof T & string;
  valueKey: keyof T & string;
  /** Single fill colour. Ignored when `colorOf` is provided. */
  color?: string;
  /** Per-row fill colour (e.g. tint by vehicle type). Takes precedence. */
  colorOf?: (row: T) => string;
  formatter?: (v: number) => string;
}

interface ScopeToggleProps {
  scope: VehicleUseType;
  onChange: (s: VehicleUseType) => void;
  /** Pool button is still clickable when false; we just grey it. The DB
   *  constraint makes pool-empty fleets common, so the default hint is
   *  useful for new users. */
  hasPool: boolean;
}

function ScopeToggle({ scope, onChange, hasPool }: ScopeToggleProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Scope</span>
      <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
        <Button
          type="button"
          variant={scope === "Rental" ? "default" : "ghost"}
          size="sm"
          className="h-7 px-3"
          onClick={() => onChange("Rental")}
        >
          Rental
        </Button>
        <Button
          type="button"
          variant={scope === "Pool" ? "default" : "ghost"}
          size="sm"
          className="h-7 px-3"
          onClick={() => onChange("Pool")}
          title={hasPool ? undefined : "No pool vehicles yet"}
        >
          Pool
        </Button>
      </div>
    </div>
  );
}

function HorizontalBar<T>({ data, labelKey, valueKey, color, colorOf, formatter }: HorizontalBarProps<T>) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ left: 24 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis type="number" tickFormatter={formatter} />
        <YAxis type="category" dataKey={labelKey} width={90} />
        <Tooltip formatter={(v: number) => (formatter ? formatter(v) : String(v))} />
        <Bar dataKey={valueKey} radius={[0, 6, 6, 0]}>
          {data.map((row, i) => (
            <Cell key={i} fill={colorOf ? colorOf(row) : (color ?? BAR_COLOR)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function VehicleTypeLegend() {
  return (
    <span className="inline-flex items-center gap-3">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: VEHICLE_TYPE_COLOR.Car }} />
        Car
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: VEHICLE_TYPE_COLOR.Bike }} />
        Bike
      </span>
    </span>
  );
}

interface ComponentDonutProps {
  data: { subcategory: string; count: number }[];
}

function ComponentDonut({ data }: ComponentDonutProps) {
  const total = data.reduce((a, r) => a + r.count, 0);
  const pct = (v: number) => (total === 0 ? "0%" : `${Math.round((v / total) * 100)}%`);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="count"
          nameKey="subcategory"
          innerRadius="55%"
          outerRadius="85%"
          paddingAngle={1}
          label={(e: { percent?: number }) =>
            e.percent !== undefined && e.percent >= 0.05 ? `${Math.round(e.percent * 100)}%` : ""
          }
          labelLine={false}
        >
          {data.map((_, i) => <Cell key={i} fill={DONUT_PALETTE[i % DONUT_PALETTE.length]} />)}
        </Pie>
        <Tooltip
          formatter={(v: number, name: string) => [`${v} (${pct(v)})`, name]}
        />
        <Legend verticalAlign="bottom" height={36} />
      </PieChart>
    </ResponsiveContainer>
  );
}
