import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BarChart3,
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  Truck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useNotificationCount } from "@/features/notifications/useNotifications";
import { useAuth } from "@/features/auth/AuthProvider";
import type { Permissions } from "@/lib/permissions";
// NotificationsBell lives below; it's a plain function declaration, hoisted.

interface NavLeaf {
  to: string;
  label: string;
  end?: boolean;
  /** Permission flag required to show this leaf. Omit for "always visible". */
  permission?: keyof Permissions;
}
interface NavGroupDef {
  label: string;
  icon: LucideIcon;
  children: NavLeaf[];
}
type NavEntry =
  | ({ kind: "leaf" } & NavLeaf & { icon: LucideIcon })
  | ({ kind: "group" } & NavGroupDef);

const navEntries: NavEntry[] = [
  { kind: "leaf", to: "/", label: "Dashboard", end: true, icon: LayoutDashboard },
  {
    kind: "group", label: "Fleet", icon: Truck,
    children: [
      { to: "/vehicles",    label: "Vehicles",    permission: "canViewVehicles" },
      { to: "/drivers",     label: "Drivers",     permission: "canViewDrivers" },
      { to: "/maintenance", label: "Maintenance", permission: "canViewMaintenance" },
      { to: "/parts",       label: "Parts",       permission: "canViewParts" },
      { to: "/issues",      label: "Issues",      permission: "canViewIssues" },
    ],
  },
  {
    kind: "group", label: "People", icon: Users,
    children: [
      { to: "/employees", label: "Employees", permission: "canViewEmployees" },
      { to: "/payroll",   label: "Payroll",   permission: "canViewPayroll" },
    ],
  },
  {
    kind: "group", label: "Finance", icon: Wallet,
    children: [
      { to: "/transactions", label: "Money",     permission: "canViewFinance" },
      { to: "/accounts",     label: "Accounts",  permission: "canViewAccounts" },
      { to: "/reconcile",    label: "Reconcile", permission: "canReconcile" },
      { to: "/import",       label: "Import",    permission: "canImport" },
      { to: "/loans",        label: "Loans",     permission: "canViewLoans" },
    ],
  },
  { kind: "leaf", to: "/analytics", label: "Analytics", icon: BarChart3, permission: "canViewAnalytics" },
];

function filterEntries(entries: NavEntry[], perms: Permissions | null): NavEntry[] {
  const allowed = (p?: keyof Permissions) => !p || (perms ? perms[p] : false);
  const out: NavEntry[] = [];
  for (const e of entries) {
    if (e.kind === "leaf") {
      if (allowed(e.permission)) out.push(e);
    } else {
      const kids = e.children.filter((c) => allowed(c.permission));
      if (kids.length) out.push({ ...e, children: kids });
    }
  }
  return out;
}

// Matches a child `to` against the current pathname so a group with a child
// like `/vehicles` stays highlighted while viewing `/vehicles/:id`.
function leafIsActive(to: string, pathname: string, end?: boolean): boolean {
  if (end) return pathname === to;
  if (to === "/") return pathname === "/";
  return pathname === to || pathname.startsWith(`${to}/`);
}

function NavGroup({ group }: { group: NavGroupDef }) {
  const { pathname } = useLocation();
  const isActive = group.children.some((c) => leafIsActive(c.to, pathname, c.end));
  const Icon = group.icon;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium outline-none transition-colors",
          "data-[state=open]:bg-muted data-[state=open]:text-foreground",
          isActive
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Icon className="h-4 w-4" />
        {group.label}
        <ChevronDown className="h-3.5 w-3.5 transition-transform data-[state=open]:rotate-180" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[180px]">
        {group.children.map((c) => {
          const active = leafIsActive(c.to, pathname, c.end);
          return (
            <DropdownMenuItem key={c.to} asChild>
              <NavLink
                to={c.to}
                end={c.end}
                className={cn(
                  "w-full cursor-pointer",
                  active && "bg-primary text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                )}
              >
                {c.label}
              </NavLink>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationsBell() {
  const { total, critical } = useNotificationCount();
  return (
    <NavLink
      to="/notifications"
      aria-label={`Notifications${total ? ` (${total})` : ""}`}
      className={({ isActive }) =>
        cn(
          "relative inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )
      }
    >
      <Bell className="h-4 w-4" />
      {total > 0 ? (
        <span
          className={cn(
            "absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white",
            critical > 0 ? "bg-destructive" : "bg-primary",
          )}
        >
          {total > 99 ? "99+" : total}
        </span>
      ) : null}
    </NavLink>
  );
}

function SettingsCog() {
  return (
    <NavLink
      to="/settings"
      aria-label="Settings"
      className={({ isActive }) =>
        cn(
          "inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )
      }
    >
      <Settings className="h-4 w-4" />
    </NavLink>
  );
}

function UserMenu() {
  const { profile, role, permissions, signOut } = useAuth();
  if (!profile) return null;
  const initials = (profile.full_name ?? profile.email)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("") || "?";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium outline-none transition-colors",
          "text-muted-foreground hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground",
        )}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {initials}
        </span>
        <span className="hidden text-left md:block">
          <span className="block text-xs leading-tight text-foreground">
            {profile.full_name ?? profile.email}
          </span>
          <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">
            {role}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[200px]">
        <DropdownMenuLabel>
          <div className="font-semibold text-foreground">{profile.full_name ?? profile.email}</div>
          <div className="text-[11px] font-normal text-muted-foreground">{profile.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {permissions?.canManageUsers ? (
          <DropdownMenuItem asChild>
            <NavLink to="/admin/users" className="w-full cursor-pointer">
              <UserCog className="mr-2 h-4 w-4" />
              Manage users
            </NavLink>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => void signOut()} className="cursor-pointer">
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell() {
  const { permissions } = useAuth();
  const visible = filterEntries(navEntries, permissions);
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-8">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-lg font-semibold leading-tight">Fleet Books</p>
              <p className="text-xs text-muted-foreground">Bookkeeping &amp; fleet control</p>
            </div>
          </div>
          <nav className="flex flex-wrap items-center gap-1">
            {visible.map((entry) => {
              if (entry.kind === "leaf") {
                const Icon = entry.icon;
                return (
                  <NavLink
                    key={entry.to}
                    to={entry.to}
                    end={entry.end}
                    className={({ isActive }) =>
                      cn(
                        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {entry.label}
                  </NavLink>
                );
              }
              return <NavGroup key={entry.label} group={entry} />;
            })}
            {permissions?.canViewNotifications ? <NotificationsBell /> : null}
            <SettingsCog />
            <UserMenu />
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
        <Outlet />
      </main>
    </div>
  );
}
