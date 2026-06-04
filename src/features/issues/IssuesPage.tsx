import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Wrench } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MetricCard } from "@/components/shared/MetricCard";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { currentMonth, dateInMonth } from "@/lib/date";
import type { IssueCategory, IssuePriority, IssueStatus, VehicleIssueRow } from "@/types/database";
import { useVehicles } from "@/features/vehicles/api";

import { useIssues } from "./api";
import {
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  isOpen,
  isOverdue,
  priorityRank,
  todayIso,
} from "./helpers";
import { IssuesTable } from "./IssuesTable";
import { AddIssueDialog } from "./AddIssueDialog";

// "Active" = Open + In Progress (matches what the Open tile counts).
type StatusFilter = IssueStatus | "All" | "Active";
type PriorityFilter = IssuePriority | "All";
type CategoryFilter = IssueCategory | "All";

const STATUS_FILTER_OPTIONS: readonly StatusFilter[] = [
  "Active",
  "All",
  "Open",
  "In Progress",
  "Resolved",
  "Cancelled",
];

export function IssuesPage() {
  const issues = useIssues();
  const vehicles = useVehicles();

  const [status, setStatus] = useState<StatusFilter>("Active");
  const [priority, setPriority] = useState<PriorityFilter>("All");
  const [category, setCategory] = useState<CategoryFilter>("All");
  const [vehicleId, setVehicleId] = useState<string>("All");
  const [search, setSearch] = useState("");

  const today = todayIso();
  const thisMonth = currentMonth();

  const all = issues.data ?? [];
  const stats = useMemo(() => {
    let open = 0;
    let overdue = 0;
    let inProgress = 0;
    let resolvedThisMonth = 0;
    for (const i of all) {
      if (isOpen(i)) open += 1;
      if (i.status === "In Progress") inProgress += 1;
      if (isOverdue(i, today)) overdue += 1;
      if (i.status === "Resolved" && i.resolved_date && dateInMonth(i.resolved_date, thisMonth)) {
        resolvedThisMonth += 1;
      }
    }
    return { open, overdue, inProgress, resolvedThisMonth };
  }, [all, today, thisMonth]);

  const filtered = useMemo<VehicleIssueRow[]>(() => {
    const q = search.trim().toLowerCase();
    return all
      .filter((i) => {
        if (status === "All") return true;
        if (status === "Active") return isOpen(i);
        return i.status === status;
      })
      .filter((i) => (priority === "All" ? true : i.priority === priority))
      .filter((i) => (category === "All" ? true : i.category === category))
      .filter((i) => (vehicleId === "All" ? true : i.vehicle_id === vehicleId))
      .filter((i) => {
        if (!q) return true;
        return (
          i.title.toLowerCase().includes(q) ||
          (i.description ?? "").toLowerCase().includes(q) ||
          i.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Overdue first, then priority desc, then reported_date desc.
        const ao = isOverdue(a, today) ? 1 : 0;
        const bo = isOverdue(b, today) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        const pr = priorityRank(b.priority) - priorityRank(a.priority);
        if (pr !== 0) return pr;
        return b.reported_date.localeCompare(a.reported_date);
      });
  }, [all, status, priority, category, vehicleId, search, today]);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Issues"
        description="Log and track issues drivers report. Covers mechanical faults, compliance (license / insurance), safety, and admin paperwork until they're resolved."
        action={<AddIssueDialog />}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <MetricCard title="Open" value={String(stats.open)} subtitle={`${stats.inProgress} in progress`} icon={Wrench} />
        <MetricCard title="Overdue" value={String(stats.overdue)} subtitle="Past due date, still open" icon={AlertTriangle} />
        <MetricCard title="Resolved this month" value={String(stats.resolvedThisMonth)} subtitle="Closed in the current month" icon={CheckCircle2} />
        <MetricCard title="Total tracked" value={String(all.length)} subtitle="All-time entries" icon={Clock} />
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-2 pt-6">
          <FilterSelect label="Status" value={status} onChange={(v) => setStatus(v as StatusFilter)} options={STATUS_FILTER_OPTIONS} />
          <FilterSelect label="Priority" value={priority} onChange={(v) => setPriority(v as PriorityFilter)} options={["All", ...ISSUE_PRIORITIES]} />
          <FilterSelect label="Category" value={category} onChange={(v) => setCategory(v as CategoryFilter)} options={["All", ...ISSUE_CATEGORIES]} />
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Vehicle</label>
            <Select value={vehicleId} onValueChange={setVehicleId}>
              <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All vehicles</SelectItem>
                {(vehicles.data ?? []).map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.code} · {v.registration}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="ml-auto flex flex-col gap-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Search</label>
            <Input className="h-9 w-64" placeholder="Title, description, code" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <QueryState
        isLoading={issues.isLoading}
        isError={issues.isError}
        isEmpty={!issues.isLoading && filtered.length === 0}
        emptyMessage={all.length === 0 ? "No issues logged yet." : "No issues match the current filters."}
      >
        <IssuesTable issues={filtered} vehicles={vehicles.data ?? []} />
      </QueryState>
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-36"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => (<SelectItem key={o} value={o}>{o}</SelectItem>))}
        </SelectContent>
      </Select>
    </div>
  );
}
