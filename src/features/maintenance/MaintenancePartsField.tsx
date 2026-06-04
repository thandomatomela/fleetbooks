import { useId, useMemo } from "react";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import type { MaintType, PartRow } from "@/types/database";

export interface PartLineInput {
  /** Stable key for React; generated with Date.now() + random for new rows. */
  tempId: string;
  /** Set when the row originated from an existing PartRow. */
  existingId?: string;
  part_name: string;
  supplier: string;
  qty: number;
  unit_cost: number;
}

interface Props {
  value: PartLineInput[];
  onChange: (next: PartLineInput[]) => void;
  /** The job's type, used to weight typical-parts suggestions. */
  jobType: MaintType;
  /** The vehicle selected on the parent form; used to prefer same-vehicle history. */
  vehicleId: string;
  /** The id of the maintenance job being edited (exclude its own parts from suggestions). */
  excludeMaintenanceId?: string;
  /** All parts known to the app, passed in to avoid double-fetch. */
  allParts: PartRow[];
  /** Maintenance jobs used to look up jobType for each part's maintenance_id. */
  jobTypeByMaintenance: Map<string, MaintType>;
}

export interface PartCatalogEntry {
  name: string;
  supplier: string | null;
  unit_cost: number;
  purchases: number;
  lastPurchase: string;
}

export function MaintenancePartsField({
  value,
  onChange,
  jobType,
  vehicleId,
  excludeMaintenanceId,
  allParts,
  jobTypeByMaintenance,
}: Props) {
  const datalistId = useId();

  const alreadyOnThisJob = useMemo(
    () => new Set(value.map((v) => v.part_name.trim().toLowerCase()).filter(Boolean)),
    [value],
  );

  /**
   * Catalog of every distinct part_name ever recorded on the Parts tab. The
   * picker offers these as autocomplete options so users pick from what the
   * fleet already buys instead of re-typing / introducing synonyms. Most
   * recent purchase wins for supplier + unit_cost so prices stay current.
   */
  const catalog = useMemo<PartCatalogEntry[]>(() => {
    const byName = new Map<string, PartCatalogEntry>();
    for (const p of allParts) {
      const name = p.part_name.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const cur = byName.get(key);
      const isNewer = !cur || p.purchase_date > cur.lastPurchase;
      if (cur) {
        cur.purchases += 1;
        if (isNewer) {
          cur.supplier = p.supplier;
          cur.unit_cost = Number(p.unit_cost);
          cur.lastPurchase = p.purchase_date;
        }
      } else {
        byName.set(key, {
          name,
          supplier: p.supplier,
          unit_cost: Number(p.unit_cost),
          purchases: 1,
          lastPurchase: p.purchase_date,
        });
      }
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allParts]);

  const catalogByName = useMemo(() => {
    const m = new Map<string, PartCatalogEntry>();
    for (const c of catalog) m.set(c.name.toLowerCase(), c);
    return m;
  }, [catalog]);

  const typical = useMemo(() => {
    // Count parts from past jobs of the same type. Prefer same-vehicle history.
    const tally = new Map<
      string,
      { name: string; supplier: string | null; unit_cost: number; count: number; sameVehicle: boolean }
    >();
    for (const p of allParts) {
      if (!p.maintenance_id) continue;
      if (p.maintenance_id === excludeMaintenanceId) continue;
      const t = jobTypeByMaintenance.get(p.maintenance_id);
      if (t !== jobType) continue;
      const key = p.part_name.trim().toLowerCase();
      if (!key || alreadyOnThisJob.has(key)) continue;
      const sameVehicle = !!vehicleId && p.vehicle_id === vehicleId;
      const cur = tally.get(key);
      if (cur) {
        cur.count += 1;
        if (sameVehicle && !cur.sameVehicle) {
          cur.sameVehicle = true;
          cur.supplier = p.supplier;
          cur.unit_cost = Number(p.unit_cost);
        }
      } else {
        tally.set(key, {
          name: p.part_name.trim(),
          supplier: p.supplier,
          unit_cost: Number(p.unit_cost),
          count: 1,
          sameVehicle,
        });
      }
    }
    return Array.from(tally.values())
      .sort((a, b) => Number(b.sameVehicle) - Number(a.sameVehicle) || b.count - a.count)
      .slice(0, 6);
  }, [allParts, jobType, vehicleId, excludeMaintenanceId, jobTypeByMaintenance, alreadyOnThisJob]);

  const mkBlank = (): PartLineInput => ({
    tempId: `tmp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    part_name: "",
    supplier: "",
    qty: 1,
    unit_cost: 0,
  });

  const addBlank = () => onChange([...value, mkBlank()]);
  const addSuggested = (s: { name: string; supplier: string | null; unit_cost: number }) =>
    onChange([
      ...value,
      { ...mkBlank(), part_name: s.name, supplier: s.supplier ?? "", unit_cost: s.unit_cost },
    ]);
  const updateRow = (idx: number, patch: Partial<PartLineInput>) => {
    onChange(
      value.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        // If the user just picked a known catalog entry and hasn't set a
        // supplier or unit cost yet, prefill from the latest purchase.
        if (typeof patch.part_name === "string") {
          const hit = catalogByName.get(patch.part_name.trim().toLowerCase());
          if (hit) {
            if (!next.supplier) next.supplier = hit.supplier ?? "";
            if (!next.unit_cost) next.unit_cost = hit.unit_cost;
          }
        }
        return next;
      }),
    );
  };
  const removeRow = (idx: number) => onChange(value.filter((_, i) => i !== idx));

  const partsTotal = value.reduce((s, r) => s + Number(r.qty || 0) * Number(r.unit_cost || 0), 0);

  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Parts used on this {jobType.toLowerCase()} · {value.length} line{value.length === 1 ? "" : "s"} · {money(partsTotal)}
        </p>
        <Button type="button" size="sm" variant="outline" onClick={addBlank}>
          <Plus className="mr-1 h-3.5 w-3.5" /> Add line
        </Button>
      </div>

      {typical.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {typical.map((t) => (
            <button
              key={t.name}
              type="button"
              onClick={() => addSuggested(t)}
              className="rounded-md border bg-background px-2 py-1 text-xs hover:bg-accent hover:text-accent-foreground"
              title={t.sameVehicle ? "Used on this vehicle before" : "Used across the fleet"}
            >
              {t.name}
              <span className="ml-1 text-muted-foreground">· {money(t.unit_cost)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {value.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          {catalog.length > 0
            ? `No parts yet. Click a suggestion above or "Add line" — start typing to pick from the ${catalog.length} part${catalog.length === 1 ? "" : "s"} already in your Parts tab.`
            : `No parts yet. Click "Add line" to attach parts like oil, filters, brake pads.`}
        </p>
      ) : (
        <PartRowsTable
          value={value}
          updateRow={updateRow}
          removeRow={removeRow}
          datalistId={datalistId}
        />
      )}

      {catalog.length > 0 ? (
        <datalist id={datalistId}>
          {catalog.map((c) => (
            <option key={c.name} value={c.name}>
              {c.supplier ? `${c.supplier} · ` : ""}
              {money(c.unit_cost)} · {c.purchases} purchase{c.purchases === 1 ? "" : "s"}
            </option>
          ))}
        </datalist>
      ) : null}
    </div>
  );
}

interface PartRowsTableProps {
  value: PartLineInput[];
  updateRow: (idx: number, patch: Partial<PartLineInput>) => void;
  removeRow: (idx: number) => void;
  datalistId: string;
}

function PartRowsTable({ value, updateRow, removeRow, datalistId }: PartRowsTableProps) {
  return (
    <div className="overflow-hidden rounded-md border bg-background">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Part</th>
            <th className="px-2 py-1.5 text-left font-medium">Supplier</th>
            <th className="px-2 py-1.5 text-right font-medium">Qty</th>
            <th className="px-2 py-1.5 text-right font-medium">Unit</th>
            <th className="px-2 py-1.5 text-right font-medium">Line</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {value.map((row, i) => {
            const line = Number(row.qty || 0) * Number(row.unit_cost || 0);
            return (
              <tr key={row.tempId}>
                <td className="px-1 py-1">
                  <Input
                    className="h-8"
                    value={row.part_name}
                    placeholder="Oil filter, cabin filter…"
                    list={datalistId}
                    onChange={(e) => updateRow(i, { part_name: e.target.value })}
                  />
                </td>
                <td className="px-1 py-1">
                  <Input
                    className="h-8"
                    value={row.supplier}
                    placeholder="Optional"
                    onChange={(e) => updateRow(i, { supplier: e.target.value })}
                  />
                </td>
                <td className="px-1 py-1">
                  <Input
                    className="h-8 w-16 text-right"
                    type="number"
                    step="1"
                    value={row.qty}
                    onChange={(e) => updateRow(i, { qty: Number(e.target.value) })}
                  />
                </td>
                <td className="px-1 py-1">
                  <Input
                    className="h-8 w-24 text-right"
                    type="number"
                    step="0.01"
                    value={row.unit_cost}
                    onChange={(e) => updateRow(i, { unit_cost: Number(e.target.value) })}
                  />
                </td>
                <td className="px-2 py-1 text-right font-medium">{money(line)}</td>
                <td className="px-1 py-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => removeRow(i)}
                    aria-label="Remove line"
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

