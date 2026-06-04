import { useState } from "react";

import { Badge } from "@/components/ui/badge";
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
import { RowActions } from "@/components/shared/RowActions";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { formatDate, money } from "@/lib/format";
import type { AccountRow } from "@/types/database";

import { AddAccountDialog } from "./AddAccountDialog";
import { DepositCashDialog } from "./DepositCashDialog";
import { useAccountBalances, useDeleteAccount } from "./api";

export function AccountsPage() {
  const [editing, setEditing] = useState<AccountRow | null>(null);
  const balances = useAccountBalances();
  const remove = useDeleteAccount();

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Accounts"
        description="Each account is a pot of money — bank, cash, card. Opening balance anchors the computed expected balance."
        action={
          <div className="flex gap-2">
            <DepositCashDialog />
            <AddAccountDialog />
          </div>
        }
      />

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={balances.isLoading}
            isError={balances.isError}
            isEmpty={!balances.isLoading && balances.data.length === 0}
            emptyMessage="No accounts yet — add your Standard Bank account to get started."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Opening</TableHead>
                  <TableHead>Opening date</TableHead>
                  <TableHead className="text-right">Net since</TableHead>
                  <TableHead className="text-right">Expected</TableHead>
                  <TableHead className="text-right">Entries</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {balances.data.map((b) => (
                  <TableRow key={b.account.id}>
                    <TableCell>
                      <div className="font-medium">{b.account.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {b.account.code} · {b.account.currency}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{b.account.kind}</Badge>
                    </TableCell>
                    <TableCell>{money(b.account.opening_balance)}</TableCell>
                    <TableCell>{formatDate(b.account.opening_date)}</TableCell>
                    <TableCell className="text-right">
                      <span className={b.netSinceOpening < 0 ? "text-destructive" : ""}>
                        {money(b.netSinceOpening)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {money(b.expectedBalance)}
                    </TableCell>
                    <TableCell className="text-right">{b.txCount}</TableCell>
                    <TableCell>
                      {b.account.is_active ? (
                        <Badge variant="secondary">Active</Badge>
                      ) : (
                        <Badge variant="outline">Archived</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <RowActions
                        onEdit={() => setEditing(b.account)}
                        onDelete={() => remove.mutateAsync(b.account.id)}
                        deleting={remove.isPending && remove.variables === b.account.id}
                        confirmMessage={
                          b.txCount > 0
                            ? `Delete "${b.account.name}"? ${b.txCount} transaction(s) reference it and deletion will be blocked — archive it instead.`
                            : `Delete account "${b.account.name}"?`
                        }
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
        <AddAccountDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
