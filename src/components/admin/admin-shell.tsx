import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  BriefcaseBusiness,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import type { BackOfficeAccess } from "@/lib/backoffice.functions";
import { canAccessModule, canManageAdminAccounts } from "@/lib/backoffice.schemas";

const navigation = [
  { to: "/admin" as const, label: "Overview", icon: LayoutDashboard },
  { to: "/admin/staff" as const, label: "Staff", icon: Users, permission: "staff:view" as const },
  {
    to: "/admin/categories" as const,
    label: "Job categories",
    icon: BriefcaseBusiness,
    permission: "categories:manage" as const,
  },
  {
    to: "/admin/locations" as const,
    label: "Locations",
    icon: MapPinned,
    permission: "locations:manage" as const,
  },
  {
    to: "/admin/admins" as const,
    label: "Administrators",
    icon: ShieldCheck,
    superAdminOnly: true,
  },
];

export function AdminShell({ access }: { access: BackOfficeAccess }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const visibleNavigation = navigation.filter((item) => {
    if ("superAdminOnly" in item && item.superAdminOnly)
      return canManageAdminAccounts(access.role);
    if ("permission" in item && item.permission) {
      return canAccessModule(access.role, access.permissions, item.permission);
    }
    return true;
  });

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({
      to: access.role === "super_admin" ? "/superadmin" : "/login",
      replace: true,
    });
  }

  function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
    return (
      <nav aria-label="Admin sections" className="space-y-1">
        {visibleNavigation.map((item) => {
          const Icon = item.icon;
          const isActive =
            location.pathname === item.to ||
            (item.to !== "/admin" && location.pathname.startsWith(item.to));
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={`group flex min-h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors ${
                isActive
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {isActive && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5">
          <div className="grid size-9 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
            <Wrench className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Elife Operations</p>
            <p className="text-xs text-muted-foreground">Back office</p>
          </div>
        </div>
        <div className="flex-1 px-3 py-5">
          <p className="mb-3 px-3 text-[11px] font-semibold uppercase text-muted-foreground">
            Workspace
          </p>
          <NavigationLinks />
        </div>
        <div className="border-t border-sidebar-border p-3">
          <Button className="w-full justify-start" variant="ghost" onClick={handleSignOut}>
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button
                  className="md:hidden"
                  variant="outline"
                  size="icon"
                  aria-label="Open navigation"
                >
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[min(84vw,18rem)] bg-sidebar p-0 text-sidebar-foreground"
              >
                <SheetHeader className="border-b border-sidebar-border px-5 py-5 text-left">
                  <SheetTitle className="text-sidebar-foreground">Elife Operations</SheetTitle>
                </SheetHeader>
                <div className="p-3 pt-5">
                  <NavigationLinks onNavigate={() => setMobileOpen(false)} />
                </div>
                <div className="absolute inset-x-0 bottom-0 border-t border-sidebar-border p-3">
                  <Button className="w-full justify-start" variant="ghost" onClick={handleSignOut}>
                    <LogOut aria-hidden="true" />
                    Sign out
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">Elife Operations</p>
              <p className="hidden text-xs text-muted-foreground sm:block">Administration</p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-sm font-medium">{access.fullName}</p>
              {access.mobileNumber && (
                <p className="truncate text-xs text-muted-foreground">+91 {access.mobileNumber}</p>
              )}
            </div>
            <Badge
              variant={access.role === "super_admin" ? "default" : "secondary"}
              className="shrink-0"
            >
              {access.role === "super_admin"
                ? "Super Admin"
                : access.role === "admin"
                  ? "Admin"
                  : "Staff"}
            </Badge>
            <Button
              className="md:hidden"
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              onClick={handleSignOut}
            >
              <LogOut aria-hidden="true" />
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
