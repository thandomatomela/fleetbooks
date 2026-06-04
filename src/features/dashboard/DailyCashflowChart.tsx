import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { daysInMonth, formatMonthLabel, type MonthCursor } from "@/lib/date";
import { money } from "@/lib/format";
import type { TransactionRow } from "@/types/database";

interface DailyCashflowChartProps {
  transactions: TransactionRow[];
  cursor: MonthCursor;
}

interface DailyPoint {
  day: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function DailyCashflowChart({ transactions, cursor }: DailyCashflowChartProps) {
  const data = useMemo<DailyPoint[]>(() => {
    const byDay = new Map<string, { income: number; expense: number }>();
    for (const iso of daysInMonth(cursor)) byDay.set(iso, { income: 0, expense: 0 });
    for (const t of transactions) {
      const key = t.tx_date.slice(0, 10);
      const bucket = byDay.get(key);
      if (!bucket) continue;
      if (t.type === "Income") bucket.income += Number(t.amount);
      else bucket.expense += Number(t.amount);
    }
    return Array.from(byDay.entries()).map(([iso, v]) => ({
      day: iso,
      label: iso.slice(8, 10),
      income: v.income,
      expense: v.expense,
      net: v.income - v.expense,
    }));
  }, [transactions, cursor]);

  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Daily cashflow — {formatMonthLabel(cursor)}</CardTitle>
      </CardHeader>
      <CardContent className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="label" />
            <YAxis tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
            <Tooltip
              formatter={(value: number) => money(value)}
              labelFormatter={(label: string, payload) => {
                const iso = payload?.[0]?.payload?.day as string | undefined;
                return iso ?? `Day ${label}`;
              }}
            />
            <Legend />
            <Bar dataKey="income"  name="Income"  fill="#059669" radius={[4, 4, 0, 0]} />
            <Bar dataKey="expense" name="Expense" fill="#dc2626" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
