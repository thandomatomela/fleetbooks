import { useMemo } from "react";

import { QueryState } from "@/components/shared/QueryState";
import { useVehicles } from "@/features/vehicles/api";

import { useVehicleIssues } from "./api";
import { AddIssueDialog } from "./AddIssueDialog";
import { IssuesTable } from "./IssuesTable";
import { isOverdue, priorityRank, todayIso } from "./helpers";

interface Props {
  vehicleId: string;
}

export function VehicleIssuesTab({ vehicleId }: Props) {
  const issues = useVehicleIssues(vehicleId);
  const vehicles = useVehicles();

  const today = todayIso();
  const list = issues.data ?? [];

  const sorted = useMemo(
    () =>
      [...list].sort((a, b) => {
        const ao = isOverdue(a, today) ? 1 : 0;
        const bo = isOverdue(b, today) ? 1 : 0;
        if (ao !== bo) return bo - ao;
        const pr = priorityRank(b.priority) - priorityRank(a.priority);
        if (pr !== 0) return pr;
        return b.reported_date.localeCompare(a.reported_date);
      }),
    [list, today],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <AddIssueDialog defaultVehicleId={vehicleId} />
      </div>

      <QueryState
        isLoading={issues.isLoading}
        isError={issues.isError}
        isEmpty={!issues.isLoading && sorted.length === 0}
        emptyMessage="No issues logged for this vehicle."
      >
        <IssuesTable issues={sorted} vehicles={vehicles.data ?? []} />
      </QueryState>
    </div>
  );
}
