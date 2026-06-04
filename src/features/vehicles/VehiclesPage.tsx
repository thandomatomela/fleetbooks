import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bike, Car, ChevronRight, Search } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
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
import { QueryState } from "@/components/shared/QueryState";
import { RowActions } from "@/components/shared/RowActions";
import { SectionHeader } from "@/components/shared/SectionHeader";
import type { VehicleRow } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";

import { AddVehicleDialog } from "./AddVehicleDialog";
import { useAssignDriver, useDeleteVehicle, useVehicles } from "./api";
import { workshopLoss } from "./workshop-loss";

const UNASSIGNED = "unassigned";

export function VehiclesPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<VehicleRow | null>(null);
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const assign = useAssignDriver();
  const remove = useDeleteVehicle();

  const filtered = useMemo(() => {
    const list = vehicles.data ?? [];
    if (!search.trim()) return list;
    const needle = search.toLowerCase();
    return list.filter((v) =>
      [v.code, v.make, v.model, v.registration, v.type]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [vehicles.data, search]);

  const handleAssign = (vehicleId: string, value: string) => {
    const driverId = value === UNASSIGNED ? null : value;
    assign.mutate(
      { vehicleId, driverId },
      {
        onSuccess: () => toast.success("Driver assignment updated"),
        onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to update"),
      },
    );
  };

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Fleet register"
        description="Click a row to see maintenance, parts, and money history."
        action={
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search vehicles…"
                className="w-72 pl-9"
              />
            </div>
            <AddVehicleDialog />
          </div>
        }
      />

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={vehicles.isLoading}
            isError={vehicles.isError}
            error={vehicles.error}
            isEmpty={!vehicles.isLoading && filtered.length === 0}
            emptyMessage="No vehicles match your search."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Use</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Odometer</TableHead>
                  <TableHead>Next service</TableHead>
                  <TableHead>Weekly target</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                  <TableHead className="w-8"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((v) => {
                  const loss = workshopLoss(v);
                  return (
                  <TableRow
                    key={v.id}
                    className="cursor-pointer hover:bg-muted/60"
                    onClick={() => navigate(`/vehicles/${v.id}`)}
                  >
                    <TableCell>
                      <div className="font-medium">
                        {v.make} {v.model}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {v.registration} · {v.code}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {v.type === "Car" ? <Car className="h-4 w-4" /> : <Bike className="h-4 w-4" />}
                        {v.type}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={v.use_type === "Pool" ? "secondary" : "outline"}>
                        {v.use_type}
                      </Badge>
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Select
                        value={v.assigned_driver_id ?? UNASSIGNED}
                        onValueChange={(value) => handleAssign(v.id, value)}
                      >
                        <SelectTrigger className="w-56">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                          {(drivers.data ?? [])
                            .filter((d) =>
                              v.use_type === "Rental" ? d.type === "Rental" : d.type === "Salaried",
                            )
                            .map((d) => (
                              <SelectItem
                                key={d.id}
                                value={d.id}
                                className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}
                              >
                                {d.full_name}
                                {isInactiveDriver(d) ? " (inactive)" : ""}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>{v.odometer_km.toLocaleString()} km</TableCell>
                    <TableCell>{v.next_service_km.toLocaleString()} km</TableCell>
                    <TableCell>
                      {Number(v.weekly_target) > 0 ? (
                        <span className="font-medium">{money(v.weekly_target)}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <Badge
                          variant={v.status === "Workshop" ? "destructive" : "secondary"}
                          className="w-fit"
                        >
                          {v.status}
                        </Badge>
                        {loss ? (
                          <span className="text-xs text-destructive">
                            −{money(loss.accruedLoss)} lost
                            {loss.wholeDays > 0 ? ` · ${loss.wholeDays}d` : ""}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <RowActions
                        onEdit={() => setEditing(v)}
                        onDelete={() => remove.mutateAsync(v.id)}
                        deleting={remove.isPending && remove.variables === v.id}
                        confirmMessage={`Delete ${v.make} ${v.model} (${v.registration})? This also removes its maintenance history. Transactions and parts will be kept but unlinked.`}
                      />
                    </TableCell>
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

      {editing ? (
        <AddVehicleDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
