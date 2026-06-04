import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

import { COMPANY } from "@/lib/branding";

interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-2xl bg-primary/10 p-3 text-primary">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <div>
            <p className="text-base font-semibold leading-tight">{COMPANY.name}</p>
            <p className="text-xs text-muted-foreground">Fleet Books</p>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <div className="mb-4">
            <h1 className="text-lg font-semibold">{title}</h1>
            {subtitle ? (
              <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          {children}
        </div>
        {footer ? <div className="text-center text-sm">{footer}</div> : null}
      </div>
    </div>
  );
}
