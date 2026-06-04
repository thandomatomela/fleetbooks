import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { formatDate } from "@/lib/format";
import type { EmployeeRow, EmploymentStatus } from "@/types/database";

import { AddEmployeeDialog } from "./AddEmployeeDialog";
import { useDeleteEmployee, useEmployees } from "./api";

function statusVariant(status: EmploymentStatus) {
  switch (status) {
    case "Active":
      return "success" as const;
    case "On Leave":
      return "warning" as const;
    default:
      return "secondary" as const;
  }
}

export function EmployeesPage() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const employees = useEmployees();
  const remove = useDeleteEmployee();

  const filtered = useMemo(() => {
    const list = employees.data ?? [];
    if (!search.trim()) return list;
    const needle = search.toLowerCase();
    return list.filter((e) =>
      [e.code, e.full_name, e.email ?? "", e.phone ?? "", e.role]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [employees.data, search]);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Employees"
        description="Everyone on the company payroll — courier drivers, owner, office staff."
        action={<AddEmployeeDialog />}
      />

      <Card>
        <CardContent className="space-y-3 p-4">
          <Input
            placeholder="Search by name, code, role…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <QueryState
            isLoading={employees.isLoading}
            isError={employees.isError}
            error={employees.error}
            isEmpty={!employees.isLoading && filtered.length === 0}
            emptyMessage={
              (employees.data ?? []).length === 0
                ? "No employees yet. Add your first one to get started."
                : "No employees match that search."
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Frequency</TableHead>
                  <TableHead>Start date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-xs">{e.code}</TableCell>
                    <TableCell className="font-medium">{e.full_name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{e.role}</Badge>
                    </TableCell>
                    <TableCell>{e.pay_frequency}</TableCell>
                    <TableCell>{formatDate(e.employment_start_date)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(e.status)}>{e.status}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {e.phone ?? e.email ?? "—"}
                    </TableCell>
                    <TableCell>
                      <RowActions
                        onEdit={() => setEditing(e)}
                        onDelete={() => remove.mutateAsync(e.id)}
                        deleting={remove.isPending && remove.variables === e.id}
                        confirmMessage={`Delete ${e.full_name}? Any linked salaried-driver record will become unlinked; payslips on file will be removed.`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      {editing ? (
        <AddEmployeeDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
