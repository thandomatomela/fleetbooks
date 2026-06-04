import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Bike, Car, ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MetricCard } from "@/components/shared/MetricCard";
import { QueryState } from "@/components/shared/QueryState";
import { RowActions } from "@/components/shared/RowActions";
import { formatDate, money } from "@/lib/format";
import type { MaintenanceRow, PartRow, TransactionRow, VehicleRow } from "@/types/database";
import { useAccounts } from "@/features/accounts/api";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";
import { AddMaintenanceDialog } from "@/features/maintenance/AddMaintenanceDialog";
import { useDeleteMaintenance, useVehicleMaintenance } from "@/features/maintenance/api";
import { AddPartDialog } from "@/features/parts/AddPartDialog";
import { useDeletePart, useVehicleParts } from "@/features/parts/api";
import { AddTransactionDialog } from "@/features/transactions/AddTransactionDialog";
import { useDeleteTransaction, useVehicleTransactions } from "@/features/transactions/api";
import { VehicleIssuesTab } from "@/features/issues/VehicleIssuesTab";

import { AddVehicleDialog } from "./AddVehicleDialog";
import { useDeleteVehicle, useVehicle } from "./api";
import { workshopLoss } from "./workshop-loss";

export function VehicleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [editVehicle, setEditVehicle] = useState(false);
  const vehicle = useVehicle(id);
  const maintenance = useVehicleMaintenance(id);
  const parts = useVehicleParts(id);
  const transactions = useVehicleTransactions(id);
  const drivers = useDrivers();
  const removeVehicle = useDeleteVehicle();

  const driver = useMemo(
    () =>
      vehicle.data && vehicle.data.assigned_driver_id
        ? (drivers.data ?? []).find((d) => d.id === vehicle.data!.assigned_driver_id)
        : null,
    [vehicle.data, drivers.data],
  );

  const totals = useMemo(() => {
    const maintCost = (maintenance.data ?? []).reduce((s, m) => s + Number(m.cost), 0);
    const partsCost = (parts.data ?? []).reduce((s, p) => s + Number(p.total_cost), 0);
    const income = (transactions.data ?? [])
      .filter((t) => t.type === "Income")
      .reduce((s, t) => s + Number(t.amount), 0);
    const expenses = (transactions.data ?? [])
      .filter((t) => t.type === "Expense")
      .reduce((s, t) => s + Number(t.amount), 0);
    return { maintCost, partsCost, income, expenses, net: income - expenses };
  }, [maintenance.data, parts.data, transactions.data]);

  if (vehicle.isLoading) {
    return (
      <QueryState isLoading isError={false}>
        {null}
      </QueryState>
    );
  }
  if (vehicle.isError || !vehicle.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Vehicle not found.
          </CardContent>
        </Card>
      </div>
    );
  }

  const v = vehicle.data;
  const loss = workshopLoss(v);

  return (
    <div className="space-y-4">
      <BackLink />
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-muted p-3">
              {v.type === "Car" ? <Car className="h-6 w-6" /> : <Bike className="h-6 w-6" />}
            </div>
            <div>
              <h2 className="text-xl font-semibold">
                {v.make} {v.model}
              </h2>
              <p className="text-sm text-muted-foreground">
                {v.registration} · {v.code} · {v.type}
              </p>
              <p className="mt-1 text-sm">
                Driver:{" "}
                <span className={`font-medium ${isInactiveDriver(driver) ? INACTIVE_DRIVER_CLASS : ""}`}>
                  {driver?.full_name ?? "Unassigned"}
                  {isInactiveDriver(driver) ? " (inactive)" : ""}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-col items-start gap-2 md:items-end">
            <Badge variant={v.status === "Workshop" ? "destructive" : "secondary"}>
              {v.status}
            </Badge>
            <div className="text-right text-sm text-muted-foreground">
              <div>Odometer: <span className="font-medium text-foreground">{v.odometer_km.toLocaleString()} km</span></div>
              <div>Next service: <span className="font-medium text-foreground">{v.next_service_km.toLocaleString()} km</span></div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button variant="outline" size="sm" className="gap-1" onClick={() => setEditVehicle(true)}>
                <Pencil className="h-3 w-3" /> Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1 text-destructive hover:text-destructive"
                disabled={removeVehicle.isPending}
                onClick={async () => {
                  if (!window.confirm(`Delete ${v.make} ${v.model} (${v.registration})? This also removes its maintenance history.`)) return;
                  try {
                    await removeVehicle.mutateAsync(v.id);
                    toast.success("Vehicle deleted");
                    navigate("/vehicles");
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to delete");
                  }
                }}
              >
                <Trash2 className="h-3 w-3" /> Delete
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <AddVehicleDialog value={v} open={editVehicle} onOpenChange={setEditVehicle} />

      {loss ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-sm font-semibold text-destructive">In workshop — losing money</div>
              <div className="text-xs text-muted-foreground">
                Idle since {formatDate(loss.since.toISOString().slice(0, 10))} ·
                {" "}{loss.wholeDays === 0 ? "<1 day" : `${loss.wholeDays} day${loss.wholeDays === 1 ? "" : "s"}`} ·
                {" "}target {money(v.weekly_target)}/week ({money(loss.dailyTarget)}/day)
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-semibold text-destructive">−{money(loss.accruedLoss)}</div>
              <div className="text-xs text-muted-foreground">accrued loss</div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Income"        value={money(totals.income)} />
        <MetricCard label="Expenses"      value={money(totals.expenses)} />
        <MetricCard label="Net"           value={money(totals.net)} />
        <MetricCard label="Maintenance + parts" value={money(totals.maintCost + totals.partsCost)} />
      </div>

      <Tabs defaultValue="maintenance" className="space-y-3">
        <TabsList>
          <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
          <TabsTrigger value="parts">Parts</TabsTrigger>
          <TabsTrigger value="transactions">Transactions</TabsTrigger>
          <TabsTrigger value="issues">Issues</TabsTrigger>
        </TabsList>
        <TabsContent value="maintenance">
          <MaintenanceTab vehicleId={v.id} vehicle={v} />
        </TabsContent>
        <TabsContent value="parts">
          <PartsTab vehicleId={v.id} />
        </TabsContent>
        <TabsContent value="transactions">
          <TransactionsTab vehicleId={v.id} />
        </TabsContent>
        <TabsContent value="issues">
          <VehicleIssuesTab vehicleId={v.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BackLink() {
  return (
    <Button asChild variant="ghost" size="sm" className="gap-1">
      <Link to="/vehicles">
        <ArrowLeft className="h-4 w-4" /> Back to fleet
      </Link>
    </Button>
  );
}

function MaintenanceTab({ vehicleId, vehicle }: { vehicleId: string; vehicle: VehicleRow }) {
  const q = useVehicleMaintenance(vehicleId);
  const partsQ = useVehicleParts(vehicleId);
  const remove = useDeleteMaintenance();
  const removePart = useDeletePart();
  const [editing, setEditing] = useState<MaintenanceRow | null>(null);
  const [addPartFor, setAddPartFor] = useState<string | null>(null);
  const [editPart, setEditPart] = useState<PartRow | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const partsByJob = useMemo(() => {
    const m = new Map<string, PartRow[]>();
    for (const p of partsQ.data ?? []) {
      if (!p.maintenance_id) continue;
      const list = m.get(p.maintenance_id) ?? [];
      list.push(p);
      m.set(p.maintenance_id, list);
    }
    return m;
  }, [partsQ.data]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Maintenance history</h3>
          <AddMaintenanceDialog
            vehicleId={vehicleId}
            defaultOdometerKm={vehicle.odometer_km}
            defaultNextServiceKm={vehicle.next_service_km}
          />
        </div>
        <QueryState
          isLoading={q.isLoading}
          isError={q.isError}
          error={q.error}
          isEmpty={!q.isLoading && (q.data ?? []).length === 0}
          emptyMessage="No maintenance entries for this vehicle yet."
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"></TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Labour</TableHead>
                <TableHead>Parts</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-28 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(q.data ?? []).map((m) => {
                const jobParts = partsByJob.get(m.id) ?? [];
                const partsCost = jobParts.reduce((s, p) => s + Number(p.total_cost), 0);
                const total = Number(m.cost) + partsCost;
                const isOpen = expanded.has(m.id);
                return (
                  <JobRowPair
                    key={m.id}
                    m={m}
                    jobParts={jobParts}
                    partsCost={partsCost}
                    total={total}
                    isOpen={isOpen}
                    toggle={() => toggle(m.id)}
                    onEdit={() => setEditing(m)}
                    onDelete={async () => {
                      await remove.mutateAsync({ id: m.id, vehicleId });
                    }}
                    deletingId={remove.isPending ? remove.variables?.id : undefined}
                    onAddPart={() => setAddPartFor(m.id)}
                    onEditPart={setEditPart}
                    onRemovePart={async (id) => {
                      await removePart.mutateAsync(id);
                    }}
                    removePartBusyId={removePart.isPending ? removePart.variables : undefined}
                  />
                );
              })}
            </TableBody>
          </Table>
        </QueryState>

        {editing ? (
          <AddMaintenanceDialog
            vehicleId={vehicleId}
            value={editing}
            open={!!editing}
            onOpenChange={(o) => !o && setEditing(null)}
          />
        ) : null}

        {addPartFor ? (
          <AddPartDialog
            vehicleId={vehicleId}
            maintenanceId={addPartFor}
            open={!!addPartFor}
            onOpenChange={(o) => !o && setAddPartFor(null)}
          />
        ) : null}

        {editPart ? (
          <AddPartDialog
            vehicleId={vehicleId}
            value={editPart}
            open={!!editPart}
            onOpenChange={(o) => !o && setEditPart(null)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

interface JobRowPairProps {
  m: MaintenanceRow;
  jobParts: PartRow[];
  partsCost: number;
  total: number;
  isOpen: boolean;
  toggle: () => void;
  onEdit: () => void;
  onDelete: () => Promise<void>;
  deletingId?: string;
  onAddPart: () => void;
  onEditPart: (p: PartRow) => void;
  onRemovePart: (id: string) => Promise<void>;
  removePartBusyId?: string;
}

function JobRowPair({
  m,
  jobParts,
  partsCost,
  total,
  isOpen,
  toggle,
  onEdit,
  onDelete,
  deletingId,
  onAddPart,
  onEditPart,
  onRemovePart,
  removePartBusyId,
}: JobRowPairProps) {
  return (
    <>
      <TableRow>
        <TableCell className="w-8 p-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={toggle} aria-label={isOpen ? "Collapse" : "Expand"}>
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </TableCell>
        <TableCell>{formatDate(m.service_date)}</TableCell>
        <TableCell>{m.type}</TableCell>
        <TableCell>{m.provider ?? "—"}</TableCell>
        <TableCell>{money(m.cost)}</TableCell>
        <TableCell>
          {jobParts.length === 0 ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <span>
              {money(partsCost)}{" "}
              <span className="text-xs text-muted-foreground">· {jobParts.length}</span>
            </span>
          )}
        </TableCell>
        <TableCell className="font-medium">{money(total)}</TableCell>
        <TableCell>
          <Badge variant={m.status === "Completed" ? "secondary" : "destructive"}>
            {m.status}
          </Badge>
        </TableCell>
        <TableCell>
          <RowActions
            onEdit={onEdit}
            onDelete={onDelete}
            deleting={deletingId === m.id}
            confirmMessage={`Delete ${m.type} on ${formatDate(m.service_date)} (${money(m.cost)})? Parts attached to this job will remain but lose the link.`}
          />
        </TableCell>
      </TableRow>
      {isOpen ? (
        <TableRow>
          <TableCell />
          <TableCell colSpan={8} className="bg-muted/30">
            <div className="space-y-2 py-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Parts used on this {m.type.toLowerCase()}
                </div>
                <Button size="sm" variant="outline" onClick={onAddPart}>
                  <Pencil className="mr-2 h-3.5 w-3.5" /> Add part to this job
                </Button>
              </div>
              {m.notes ? (
                <p className="text-xs text-muted-foreground">Notes: {m.notes}</p>
              ) : null}
              {jobParts.length === 0 ? (
                <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                  No parts attached yet. Use the button above to add the filters, oil, etc used for this job.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Part</TableHead>
                      <TableHead>Supplier</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit</TableHead>
                      <TableHead>Line total</TableHead>
                      <TableHead className="w-28 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jobParts.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.part_name}</TableCell>
                        <TableCell>{p.supplier ?? "—"}</TableCell>
                        <TableCell>{p.qty}</TableCell>
                        <TableCell>{money(p.unit_cost)}</TableCell>
                        <TableCell>{money(p.total_cost)}</TableCell>
                        <TableCell>
                          <RowActions
                            onEdit={() => onEditPart(p)}
                            onDelete={() => onRemovePart(p.id)}
                            deleting={removePartBusyId === p.id}
                            confirmMessage={`Remove ${p.part_name} (${money(p.total_cost)}) from this job?`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}


function PartsTab({ vehicleId }: { vehicleId: string }) {
  const q = useVehicleParts(vehicleId);
  const remove = useDeletePart();
  const [editing, setEditing] = useState<PartRow | null>(null);
  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Parts purchased</h3>
          <AddPartDialog vehicleId={vehicleId} />
        </div>
        <QueryState
          isLoading={q.isLoading}
          isError={q.isError}
          error={q.error}
          isEmpty={!q.isLoading && (q.data ?? []).length === 0}
          emptyMessage="No parts recorded for this vehicle."
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Part</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Qty</TableHead>
                <TableHead>Unit cost</TableHead>
                <TableHead>Total</TableHead>
                <TableHead className="w-28 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(q.data ?? []).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{formatDate(p.purchase_date)}</TableCell>
                  <TableCell>{p.part_name}</TableCell>
                  <TableCell>{p.supplier ?? "—"}</TableCell>
                  <TableCell>{p.qty}</TableCell>
                  <TableCell>{money(p.unit_cost)}</TableCell>
                  <TableCell className="font-medium">{money(p.total_cost)}</TableCell>
                  <TableCell>
                    <RowActions
                      onEdit={() => setEditing(p)}
                      onDelete={() => remove.mutateAsync(p.id)}
                      deleting={remove.isPending && remove.variables === p.id}
                      confirmMessage={`Delete part "${p.part_name}" (${money(p.total_cost)})?`}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </QueryState>

        {editing ? (
          <AddPartDialog
            vehicleId={vehicleId}
            value={editing}
            open={!!editing}
            onOpenChange={(o) => !o && setEditing(null)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function TransactionsTab({ vehicleId }: { vehicleId: string }) {
  const q = useVehicleTransactions(vehicleId);
  const accounts = useAccounts();
  const remove = useDeleteTransaction();
  const [editing, setEditing] = useState<TransactionRow | null>(null);
  const accountById = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a])),
    [accounts.data],
  );
  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Transactions</h3>
          <Button asChild variant="outline" size="sm">
            <Link to="/transactions">Add via Money page</Link>
          </Button>
        </div>
        <QueryState
          isLoading={q.isLoading}
          isError={q.isError}
          error={q.error}
          isEmpty={!q.isLoading && (q.data ?? []).length === 0}
          emptyMessage="No transactions recorded for this vehicle."
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="w-28 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(q.data ?? []).map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{formatDate(t.tx_date)}</TableCell>
                  <TableCell>
                    <Badge variant={t.type === "Income" ? "success" : "destructive"}>
                      {t.type}
                    </Badge>
                  </TableCell>
                  <TableCell>{t.category}</TableCell>
                  <TableCell>{accountById.get(t.account_id)?.name ?? "—"}</TableCell>
                  <TableCell className="font-medium">{money(t.amount)}</TableCell>
                  <TableCell className="max-w-xs truncate">{t.note ?? "—"}</TableCell>
                  <TableCell>
                    <RowActions
                      onEdit={() => setEditing(t)}
                      onDelete={() => remove.mutateAsync(t.id)}
                      deleting={remove.isPending && remove.variables === t.id}
                      confirmMessage={`Delete ${t.type.toLowerCase()} ${t.code} (${money(t.amount)})?`}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </QueryState>

        {editing ? (
          <AddTransactionDialog
            value={editing}
            open={!!editing}
            onOpenChange={(o) => !o && setEditing(null)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
