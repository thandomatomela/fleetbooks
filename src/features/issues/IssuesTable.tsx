import { useMemo, useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, money } from "@/lib/format";
import type { DriverRow, VehicleIssueRow, VehicleRow } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";

import {
  daysUntilDue,
  isOverdue,
  priorityBadgeVariant,
  statusBadgeVariant,
  todayIso,
} from "./helpers";
import { EditIssueDialog } from "./EditIssueDialog";

interface Props {
  issues: VehicleIssueRow[];
  vehicles: VehicleRow[];
}

export function IssuesTable({ issues, vehicles }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const drivers = useDrivers();
  const vehicleById = useMemo(() => {
    const m = new Map<string, VehicleRow>();
    for (const v of vehicles) m.set(v.id, v);
    return m;
  }, [vehicles]);
  const driverById = useMemo(() => {
    const m = new Map<string, DriverRow>();
    for (const d of drivers.data ?? []) m.set(d.id, d);
    return m;
  }, [drivers.data]);

  const today = todayIso();
  const selected = issues.find((i) => i.id === openId) ?? null;

  return (
    <>
      <div className="overflow-hidden rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">Code</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Vehicle</TableHead>
              <TableHead>Driver</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Reported</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {issues.map((i) => {
              const v = vehicleById.get(i.vehicle_id) ?? null;
              const d = v?.assigned_driver_id ? driverById.get(v.assigned_driver_id) : null;
              const overdue = isOverdue(i, today);
              const dd = daysUntilDue(i, today);
              return (
                <TableRow key={i.id} className={overdue ? "bg-amber-50/50" : undefined}>
                  <TableCell className="font-mono text-xs text-muted-foreground">{i.code}</TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => setOpenId(i.id)}
                      className="text-left font-medium hover:underline"
                    >
                      {i.title}
                    </button>
                    {i.description ? (
                      <p className="max-w-md truncate text-xs text-muted-foreground">{i.description}</p>
                    ) : null}
                    {i.cost_estimate !== null ? (
                      <p className="text-xs text-muted-foreground">Est. {money(i.cost_estimate)}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm">
                    {v ? (
                      <span>
                        <span className="font-medium">{v.code}</span>{" "}
                        <span className="text-muted-foreground">{v.registration}</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {d ? (
                      <span className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}>
                        <span className="font-medium">{d.code}</span>{" "}
                        <span className="text-muted-foreground">
                          {d.full_name}
                          {isInactiveDriver(d) ? " (inactive)" : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{i.category}</Badge>
                    {i.subcategory ? (
                      <p className="mt-1 text-xs text-muted-foreground">{i.subcategory}</p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant={priorityBadgeVariant(i.priority)}>{i.priority}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusBadgeVariant(i.status)}>{i.status}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDate(i.reported_date)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {i.due_date ? (
                      <span className={overdue ? "font-medium text-destructive" : "text-muted-foreground"}>
                        {formatDate(i.due_date)}
                        {dd !== null && i.status !== "Resolved" && i.status !== "Cancelled" ? (
                          <span className="ml-1">
                            ({dd < 0 ? `${-dd}d overdue` : dd === 0 ? "today" : `${dd}d`})
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => setOpenId(i.id)}
                      aria-label="Open issue"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <EditIssueDialog
        issue={selected}
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) setOpenId(null);
        }}
      />
    </>
  );
}
