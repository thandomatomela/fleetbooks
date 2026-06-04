import { Siren } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { daysUntil } from "@/lib/date";
import type { VehicleRow } from "@/types/database";
import { AddIssueDialog } from "@/features/issues/AddIssueDialog";

interface UpcomingAttentionProps {
  vehicles: VehicleRow[];
  thresholdKm: number;
  licenseWarnDays: number;
}

type Severity = "ok" | "warn" | "overdue";

function worse(a: Severity, b: Severity): Severity {
  const rank = { ok: 0, warn: 1, overdue: 2 } as const;
  return rank[a] >= rank[b] ? a : b;
}

function serviceSeverity(remaining: number, thresholdKm: number): Severity {
  if (remaining <= 0) return "overdue";
  if (remaining <= thresholdKm) return "warn";
  return "ok";
}

function licenseSeverity(days: number | null, warnDays: number): Severity {
  if (days === null) return "ok";
  if (days < 0) return "overdue";
  if (days <= warnDays) return "warn";
  return "ok";
}

function licenseLabel(days: number | null): string {
  if (days === null) return "No license date set";
  if (days < 0) return `License overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
  if (days === 0) return "License due today";
  return `License due in ${days} day${days === 1 ? "" : "s"}`;
}

function badgeFor(severity: Severity): { label: string; variant: "secondary" | "destructive" } {
  if (severity === "overdue") return { label: "Overdue", variant: "destructive" };
  if (severity === "warn") return { label: "Due Soon", variant: "destructive" };
  return { label: "Healthy", variant: "secondary" };
}

export function UpcomingAttention({ vehicles, thresholdKm, licenseWarnDays }: UpcomingAttentionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Vehicle reminders</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {vehicles.length === 0 ? (
          <p className="text-sm text-muted-foreground md:col-span-2">No vehicles yet. Add one to start tracking service and license reminders.</p>
        ) : null}
        {vehicles.map((v) => {
          const remaining = v.next_service_km - v.odometer_km;
          const progress = v.next_service_km > 0
            ? Math.min(100, Math.max(0, Math.round((v.odometer_km / v.next_service_km) * 100)))
            : 0;
          const svc = serviceSeverity(remaining, thresholdKm);
          const licDays = daysUntil(v.license_due);
          const lic = licenseSeverity(licDays, licenseWarnDays);
          const badge = badgeFor(worse(svc, lic));
          return (
            <div key={v.id} className="rounded-lg border bg-white p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {v.make} {v.model}{" "}
                    <span className="text-muted-foreground">({v.registration})</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {remaining > 0
                      ? `${remaining.toLocaleString()} km to next service`
                      : `Service overdue by ${Math.abs(remaining).toLocaleString()} km`}
                  </p>
                  <p className={`text-sm ${lic === "ok" ? "text-muted-foreground" : "text-destructive"}`}>
                    {licenseLabel(licDays)}
                  </p>
                </div>
                <Badge variant={badge.variant}>{badge.label}</Badge>
              </div>
              <Progress value={progress} className="h-2" />
              <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
                <div className="flex gap-6">
                  <span>Odo: {v.odometer_km.toLocaleString()} km</span>
                  <span>Next service: {v.next_service_km.toLocaleString()} km</span>
                </div>
                {lic !== "ok" || svc !== "ok" ? (
                  <AddIssueDialog
                    defaultVehicleId={v.id}
                    defaultTitle={
                      lic !== "ok"
                        ? `License renewal · ${v.registration}`
                        : `Service due · ${v.registration}`
                    }
                    defaultCategory={lic !== "ok" ? "Compliance" : "Mechanical"}
                    defaultPriority={lic === "overdue" || svc === "overdue" ? "High" : "Medium"}
                    defaultDueDate={lic !== "ok" && v.license_due ? v.license_due : undefined}
                    trigger={
                      <Button size="sm" variant="outline" className="h-7">
                        <Siren className="mr-1 h-3 w-3" /> Log as issue
                      </Button>
                    }
                  />
                ) : null}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
