import { useMemo } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { QueryState } from "@/components/shared/QueryState";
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
import { Badge } from "@/components/ui/badge";
import { useDrivers } from "@/features/drivers/api";
import { useAuth } from "@/features/auth/AuthProvider";
import type { AppRole } from "@/types/database";

import { useProfiles, useUpdateProfile } from "./api";
import { AddUserDialog } from "./AddUserDialog";

const ROLES: AppRole[] = ["Admin", "Accountant", "Worker", "Driver"];

const NO_DRIVER = "__none__";

export function UsersAdminPage() {
  const { profile: me } = useAuth();
  const profiles = useProfiles();
  const drivers = useDrivers();
  const update = useUpdateProfile();

  const driverById = useMemo(
    () => new Map((drivers.data ?? []).map((d) => [d.id, d])),
    [drivers.data],
  );

  async function setRole(id: string, role: AppRole) {
    try {
      const patch: { id: string; role: AppRole; driver_id?: null } = { id, role };
      // Clear driver linkage when leaving the Driver role.
      if (role !== "Driver") patch.driver_id = null;
      await update.mutateAsync(patch);
      toast.success("Role updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to update role");
    }
  }

  async function setDriver(id: string, driver_id: string | null) {
    try {
      await update.mutateAsync({ id, driver_id });
      toast.success(driver_id ? "Driver linked" : "Driver unlinked");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to link driver");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">User accounts</h1>
          <p className="text-sm text-muted-foreground">
            Create accounts, assign roles, and link Driver-role accounts to a driver record.
          </p>
        </div>
        <AddUserDialog />
      </div>

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={profiles.isLoading}
            isError={profiles.isError}
            error={profiles.error}
            isEmpty={(profiles.data ?? []).length === 0}
            emptyMessage="No accounts yet."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Driver record</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(profiles.data ?? []).map((p) => {
                  const isMe = me?.id === p.id;
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{p.full_name ?? "—"}</span>
                          {isMe ? (
                            <Badge variant="secondary" className="gap-1">
                              <ShieldCheck className="h-3 w-3" /> you
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.email}</TableCell>
                      <TableCell>
                        <Select
                          value={p.role}
                          onValueChange={(v) => setRole(p.id, v as AppRole)}
                          disabled={isMe || update.isPending}
                        >
                          <SelectTrigger className="h-8 w-[140px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ROLES.map((r) => (
                              <SelectItem key={r} value={r}>{r}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        {p.role === "Driver" ? (
                          <Select
                            value={p.driver_id ?? NO_DRIVER}
                            onValueChange={(v) => setDriver(p.id, v === NO_DRIVER ? null : v)}
                            disabled={update.isPending}
                          >
                            <SelectTrigger className="h-8 w-[220px]">
                              <SelectValue placeholder="Link to driver…" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_DRIVER}>— Not linked —</SelectItem>
                              {(drivers.data ?? []).map((d) => (
                                <SelectItem key={d.id} value={d.id}>
                                  {d.code} · {d.full_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {p.driver_id ? driverById.get(p.driver_id)?.full_name ?? "—" : "—"}
                          </span>
                        )}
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
