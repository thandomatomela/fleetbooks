import { Monitor, Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { useTheme, type ThemePref } from "@/lib/theme";

const OPTIONS: { value: ThemePref; label: string; description: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", description: "Bright surfaces, dark text.", icon: Sun },
  { value: "dark", label: "Dark", description: "Dim surfaces, light text.", icon: Moon },
  { value: "system", label: "System", description: "Match the OS preference.", icon: Monitor },
];

export function AppearanceTab() {
  const { pref, resolved, setPref } = useTheme();
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">Theme</h2>
        <p className="text-sm text-muted-foreground">
          Pick how the app looks on this browser. Your choice is saved locally.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = pref === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPref(opt.value)}
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors",
                active
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:border-primary/50 hover:bg-muted/40",
              )}
              aria-pressed={active}
            >
              <span
                className={cn(
                  "rounded-md p-1.5",
                  active ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="flex-1">
                <span className="block text-sm font-medium">{opt.label}</span>
                <span className="block text-xs text-muted-foreground">{opt.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Currently rendering in <strong>{resolved}</strong> mode.
      </p>
    </div>
  );
}
