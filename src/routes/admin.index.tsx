import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight, BriefcaseBusiness, MapPinned, Users } from "lucide-react";

import { AdminPageHeader } from "@/components/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { dashboardMetricsQueryOptions } from "@/lib/admin-queries";
import { canAccessModule, canManageAdminAccounts } from "@/lib/backoffice.schemas";
import { Route as AdminRoute } from "./admin";

const metricCards = [
  { key: "panchayaths", label: "Panchayaths", icon: MapPinned },
  { key: "wards", label: "Wards", icon: MapPinned },
  { key: "categories", label: "Job categories", icon: BriefcaseBusiness },
  { key: "activeStaff", label: "Active staff", icon: Users },
  { key: "admins", label: "Administrators", icon: Users },
] as const;

const quickLinks = [
  { to: "/admin/staff" as const, label: "Staff directory", permission: "staff:view" as const },
  {
    to: "/admin/categories" as const,
    label: "Job categories",
    permission: "categories:manage" as const,
  },
  {
    to: "/admin/locations" as const,
    label: "Panchayaths and wards",
    permission: "locations:manage" as const,
  },
  { to: "/admin/admins" as const, label: "Administrators", superAdminOnly: true },
];

export const Route = createFileRoute("/admin/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardMetricsQueryOptions),
  head: () => ({
    meta: [
      { title: "Elife Operations | Overview" },
      {
        name: "description",
        content: "Live operational totals for the Elife administration team.",
      },
      { property: "og:title", content: "Elife Operations | Overview" },
      {
        property: "og:description",
        content: "Live operational totals for the Elife administration team.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { data: metrics } = useSuspenseQuery(dashboardMetricsQueryOptions);
  const { access } = AdminRoute.useRouteContext();
  const links = quickLinks.filter((item) => {
    if ("superAdminOnly" in item && item.superAdminOnly)
      return canManageAdminAccounts(access.role);
    return (
      !("permission" in item) || canAccessModule(access.role, access.permissions, item.permission)
    );
  });

  return (
    <>
      <AdminPageHeader
        title="Overview"
        description="A live view of locations, people, and service categories."
        action={<Badge variant="outline">Operations</Badge>}
      />
      <section aria-label="Operational totals" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {metricCards.map((metric) => {
          const Icon = metric.icon;
          return (
            <Card key={metric.key} className="rounded-md shadow-none">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">{metric.label}</p>
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                </div>
                <p className="mt-3 text-3xl font-semibold tabular-nums">{metrics[metric.key]}</p>
              </CardContent>
            </Card>
          );
        })}
      </section>
      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-semibold">Quick access</h2>
            <p className="text-sm text-muted-foreground">Open a management section.</p>
          </div>
        </div>
        <div className="divide-y border-y">
          {links.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group flex min-h-14 items-center justify-between gap-3 py-3 text-sm font-medium hover:text-primary"
            >
              <span>{item.label}</span>
              <ArrowUpRight
                className="size-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
