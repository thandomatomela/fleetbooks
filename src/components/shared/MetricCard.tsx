import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

interface MetricCardProps {
  /** Preferred prop. `label` is accepted as an alias. */
  title?: string;
  label?: string;
  value: string;
  subtitle?: string;
  icon?: LucideIcon;
}

export function MetricCard({ title, label, value, subtitle, icon: Icon }: MetricCardProps) {
  const heading = title ?? label ?? "";
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{heading}</p>
            <h3 className="mt-1 text-2xl font-semibold">{value}</h3>
            {subtitle ? (
              <p className="mt-2 text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          {Icon ? (
            <div className="rounded-xl bg-muted p-3">
              <Icon className="h-5 w-5" />
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
