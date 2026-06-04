import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MetricCard } from "@/components/shared/MetricCard";
import { MonthNavigator } from "@/components/shared/MonthNavigator";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { currentMonth, dateInMonth, formatMonthLabel, type MonthCursor } from "@/lib/date";
import { formatDate, money } from "@/lib/format";
import type { MaintenanceRow, PartRow, VehicleRow } from "@/types/database";
import { useParts } from "@/features/parts/api";
import { useVehicles } from "@/features/vehicles/api";

import { useMaintenance } from "./api";

interface VehicleSummary {
  vehicle: VehicleRow;
  lastServiceDate: string | null;
  monthLabour: number;
  monthPartsCost: number;
  monthCost: number;
  monthEntries: number;
  openCount: number;
  kmToNext: number;
}

export function MaintenancePage() {
  const navigate = useNavigate();
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonth());
  const maintenance = useMaintenance();
  const parts = useParts();
  const vehicles = useVehicles();

  const summaries = useMemo<VehicleSummary[]>(() => {
    const byVehicle = new Map<string, MaintenanceRow[]>();
    for (const m of maintenance.data ?? []) {
      const list = byVehicle.get(m.vehicle_id) ?? [];
      list.push(m);
      byVehicle.set(m.vehicle_id, list);
    }
    const partsByVehicle = new Map<string, PartRow[]>();
    for (const p of parts.data ?? []) {
      if (!p.vehicle_id) continue;
      const list = partsByVehicle.get(p.vehicle_id) ?? [];
      list.push(p);
      partsByVehicle.set(p.vehicle_id, list);
    }
    return (vehicles.data ?? []).map((v) => {
      const entries = byVehicle.get(v.id) ?? [];
      const monthEntries = entries.filter((m) => dateInMonth(m.service_date, cursor));
      const monthLabour = monthEntries.reduce((s, m) => s + Number(m.cost), 0);
      const vehicleParts = partsByVehicle.get(v.id) ?? [];
      const monthPartsCost = vehicleParts
        .filter((p) => dateInMonth(p.purchase_date, cursor))
        .reduce((s, p) => s + Number(p.total_cost), 0);
      const openCount = entries.filter(
        (m) => m.status === "Pending" || m.status === "In Progress",
      ).length;
      const lastServiceDate = entries
        .map((m) => m.service_date)
        .sort()
        .at(-1) ?? null;
      return {
        vehicle: v,
        lastServiceDate,
        monthLabour,
        monthPartsCost,
        monthCost: monthLabour + monthPartsCost,
        monthEntries: monthEntries.length,
        openCount,
        kmToNext: v.next_service_km - v.odometer_km,
      };
    });
  }, [maintenance.data, parts.data, vehicles.data, cursor]);

  const fleetMonthCost = summaries.reduce((s, v) => s + v.monthCost, 0);
  const fleetMonthParts = summaries.reduce((s, v) => s + v.monthPartsCost, 0);
  const fleetMonthEntries = summaries.reduce((s, v) => s + v.monthEntries, 0);
  const fleetOpen = summaries.reduce((s, v) => s + v.openCount, 0);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Maintenance"
        description="Pick a vehicle to see its history and add services or repairs."
      />

      <MonthNavigator value={cursor} onChange={setCursor} showClock={false} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <MetricCard
          label={`Fleet cost · ${formatMonthLabel(cursor, "short")}`}
          value={money(fleetMonthCost)}
          subtitle="Labour + parts"
        />
        <MetricCard label="Parts this month" value={money(fleetMonthParts)} />
        <MetricCard label="Entries this month" value={String(fleetMonthEntries)} />
        <MetricCard label="Open jobs (all time)" value={String(fleetOpen)} />
      </div>

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={maintenance.isLoading || vehicles.isLoading}
            isError={maintenance.isError || vehicles.isError}
            error={maintenance.error ?? vehicles.error}
            isEmpty={!maintenance.isLoading && summaries.length === 0}
            emptyMessage="Add a vehicle to start tracking maintenance."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Last service</TableHead>
                  <TableHead>Odometer</TableHead>
                  <TableHead>Next service</TableHead>
                  <TableHead>Km to next</TableHead>
                  <TableHead>Open</TableHead>
                  <TableHead>Entries ({formatMonthLabel(cursor, "short")})</TableHead>
                  <TableHead>Parts ({formatMonthLabel(cursor, "short")})</TableHead>
                  <TableHead>Total ({formatMonthLabel(cursor, "short")})</TableHead>
                  <TableHead className="w-8"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summaries.map((s) => {
                  const overdue = s.kmToNext <= 0;
                  const dueSoon = !overdue && s.kmToNext <= 500;
                  return (
                    <TableRow
                      key={s.vehicle.id}
                      className="cursor-pointer hover:bg-muted/60"
                      onClick={() => navigate(`/vehicles/${s.vehicle.id}`)}
                    >
                      <TableCell>
                        <div className="font-medium">
                          {s.vehicle.make} {s.vehicle.model}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {s.vehicle.registration} · {s.vehicle.code}
                        </div>
                      </TableCell>
                      <TableCell>
                        {s.lastServiceDate ? formatDate(s.lastServiceDate) : "—"}
                      </TableCell>
                      <TableCell>{s.vehicle.odometer_km.toLocaleString()} km</TableCell>
                      <TableCell>{s.vehicle.next_service_km.toLocaleString()} km</TableCell>
                      <TableCell>
                        <Badge variant={overdue ? "destructive" : dueSoon ? "warning" : "secondary"}>
                          {overdue ? `Overdue ${Math.abs(s.kmToNext).toLocaleString()}` : `${s.kmToNext.toLocaleString()} km`}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {s.openCount > 0 ? (
                          <Badge variant="warning">{s.openCount}</Badge>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell>{s.monthEntries}</TableCell>
                      <TableCell>
                        {s.monthPartsCost > 0 ? (
                          money(s.monthPartsCost)
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="font-medium">{money(s.monthCost)}</TableCell>
                      <TableCell>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>
    </div>
  );
}
