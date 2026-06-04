import { useEffect, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  addMonths,
  currentMonth,
  formatClock,
  formatLongDate,
  formatMonthLabel,
  isSameMonth,
  type MonthCursor,
} from "@/lib/date";

interface MonthNavigatorProps {
  value: MonthCursor;
  onChange: (next: MonthCursor) => void;
  /** Hide the live clock on pages where it's redundant. */
  showClock?: boolean;
}

export function MonthNavigator({ value, onChange, showClock = true }: MonthNavigatorProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!showClock) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [showClock]);

  const today = currentMonth(now);
  const isCurrent = isSameMonth(value, today);
  const isFuture =
    value.year > today.year || (value.year === today.year && value.month > today.month);

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => onChange(addMonths(value, -1))}
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-[180px] text-center">
          <div className="text-base font-semibold">{formatMonthLabel(value)}</div>
          <div className="text-xs text-muted-foreground">
            {isCurrent ? "Current month" : isFuture ? "Future period" : "Historical period"}
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => onChange(addMonths(value, 1))}
          disabled={isCurrent || isFuture}
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        {!isCurrent ? (
          <Button variant="secondary" size="sm" onClick={() => onChange(today)}>
            Jump to {formatMonthLabel(today, "short")}
          </Button>
        ) : null}
      </div>

      {showClock ? (
        <div className="flex items-center gap-2 text-sm">
          <CalendarClock className="h-4 w-4 text-muted-foreground" />
          <div className="flex flex-col leading-tight">
            <span className="font-medium">{formatLongDate(now)}</span>
            <span className="font-mono text-xs text-muted-foreground">{formatClock(now)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
