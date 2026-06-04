import { Loader2 } from "lucide-react";

interface Props {
  label?: string;
}

export function AppLoadingScreen({ label = "Loading\u2026" }: Props) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
