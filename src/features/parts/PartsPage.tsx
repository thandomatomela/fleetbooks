import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { formatDate, money } from "@/lib/format";
import type { PartRow } from "@/types/database";
import { useVehicles } from "@/features/vehicles/api";

import { AddPartDialog } from "./AddPartDialog";
import { useDeletePart, useParts } from "./api";

interface PriceSummaryRow {
  name: string;
  count: number;
  totalQty: number;
  minUnit: number;
  maxUnit: number;
  avgUnit: number;
  latestDate: string;
  latestSupplier: string | null;
  suppliers: number;
}

function buildSummary(parts: PartRow[]): PriceSummaryRow[] {
  const groups = new Map<string, { display: string; rows: PartRow[] }>();
  for (const p of parts) {
    const key = p.part_name.trim().toLowerCase();
    if (!key) continue;
    const bucket = groups.get(key) ?? { display: p.part_name.trim(), rows: [] };
    bucket.rows.push(p);
    groups.set(key, bucket);
  }
  return Array.from(groups.values())
    .map(({ display, rows }) => {
      const costs = rows.map((r) => Number(r.unit_cost));
      const sorted = [...rows].sort((a, b) => (a.purchase_date < b.purchase_date ? 1 : -1));
      const latest = sorted[0];
      const suppliers = new Set(rows.map((r) => (r.supplier ?? "").trim()).filter(Boolean));
      return {
        name: display,
        count: rows.length,
        totalQty: rows.reduce((s, r) => s + Number(r.qty), 0),
        minUnit: Math.min(...costs),
        maxUnit: Math.max(...costs),
        avgUnit: costs.reduce((s, c) => s + c, 0) / costs.length,
        latestDate: latest?.purchase_date ?? "",
        latestSupplier: latest?.supplier ?? null,
        suppliers: suppliers.size,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function PartsPage() {
  const [editing, setEditing] = useState<PartRow | null>(null);
  const [search, setSearch] = useState("");
  const parts = useParts();
  const vehicles = useVehicles();
  const remove = useDeletePart();

  const vehicleById = useMemo(
    () => new Map((vehicles.data ?? []).map((v) => [v.id, v])),
    [vehicles.data],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = parts.data ?? [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.part_name.toLowerCase().includes(q) ||
        (p.supplier ?? "").toLowerCase().includes(q),
    );
  }, [parts.data, search]);

  const summary = useMemo(() => buildSummary(filtered), [filtered]);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Parts & purchases"
        description="Track what you paid, which vendor, and when — so inflated quotes get caught."
        action={<AddPartDialog />}
      />

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by part name or supplier…"
          className="pl-9"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Price history by part</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <QueryState
            isLoading={parts.isLoading}
            isError={parts.isError}
            error={parts.error}
            isEmpty={!parts.isLoading && summary.length === 0}
            emptyMessage={search ? "No parts match that search." : "No parts recorded yet."}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Part</TableHead>
                  <TableHead className="text-right">Purchases</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Min unit</TableHead>
                  <TableHead className="text-right">Avg unit</TableHead>
                  <TableHead className="text-right">Max unit</TableHead>
                  <TableHead>Last supplier</TableHead>
                  <TableHead>Last bought</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.map((s) => (
                  <TableRow key={s.name}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="text-right">{s.count}</TableCell>
                    <TableCell className="text-right">{s.totalQty}</TableCell>
                    <TableCell className="text-right">{money(s.minUnit)}</TableCell>
                    <TableCell className="text-right">{money(s.avgUnit)}</TableCell>
                    <TableCell className="text-right">{money(s.maxUnit)}</TableCell>
                    <TableCell>
                      {s.latestSupplier ?? "—"}
                      {s.suppliers > 1 ? (
                        <span className="ml-1 text-xs text-muted-foreground">(+{s.suppliers - 1})</span>
                      ) : null}
                    </TableCell>
                    <TableCell>{s.latestDate ? formatDate(s.latestDate) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All purchases</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <QueryState
            isLoading={parts.isLoading || vehicles.isLoading}
            isError={parts.isError}
            error={parts.error}
            isEmpty={!parts.isLoading && filtered.length === 0}
            emptyMessage={search ? "No purchases match that search." : "No parts recorded yet."}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Part</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Unit cost</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => {
                  const v = p.vehicle_id ? vehicleById.get(p.vehicle_id) : null;
                  return (
                    <TableRow key={p.id}>
                      <TableCell>{formatDate(p.purchase_date)}</TableCell>
                      <TableCell>{v ? `${v.make} ${v.model}` : "—"}</TableCell>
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
                  );
                })}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      {editing ? (
        <AddPartDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
