import { useMemo } from "react";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QueryState } from "@/components/shared/QueryState";
import { formatDate } from "@/lib/format";
import { useDrivers } from "@/features/drivers/api";
import type { ReminderStatus } from "@/types/database";

import { useCancelReminder, useDriverReminders } from "./api";

const statusBadge: Record<ReminderStatus, { label: string; variant: "success" | "destructive" | "secondary" }> = {
  queued: { label: "Queued", variant: "secondary" },
  sent: { label: "Sent", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
  cancelled: { label: "Cancelled", variant: "secondary" },
};

export function RemindersPage() {
  const reminders = useDriverReminders();
  const drivers = useDrivers();
  const cancel = useCancelReminder();

  const driverById = useMemo(
    () => new Map((drivers.data ?? []).map((d) => [d.id, d])),
    [drivers.data],
  );

  async function handleCancel(id: string) {
    try {
      await cancel.mutateAsync(id);
      toast.success("Reminder cancelled");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to cancel");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <MessageSquare className="h-6 w-6" /> WhatsApp reminders
        </h1>
        <p className="text-sm text-muted-foreground">
          Queued reminders are picked up by the <code>send-driver-reminder</code> Edge Function and sent via Twilio WhatsApp.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={reminders.isLoading}
            isError={reminders.isError}
            error={reminders.error}
            isEmpty={!reminders.isLoading && (reminders.data?.length ?? 0) === 0}
            emptyMessage="No reminders yet. Queue one from the Notifications page."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead className="w-24 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(reminders.data ?? []).map((r) => {
                  const d = driverById.get(r.driver_id);
                  const badge = statusBadge[r.status];
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap text-sm">
                        {formatDate(r.created_at)}
                      </TableCell>
                      <TableCell>{d ? d.full_name : r.driver_id.slice(0, 8)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {r.phone ?? d?.phone ?? "\u2014"}
                      </TableCell>
                      <TableCell className="text-sm">{r.kind}</TableCell>
                      <TableCell>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{r.provider ?? "\u2014"}</TableCell>
                      <TableCell className="max-w-56 truncate text-sm text-destructive">
                        {r.error ?? ""}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.status === "queued" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCancel(r.id)}
                            disabled={cancel.isPending}
                          >
                            Cancel
                          </Button>
                        ) : null}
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
