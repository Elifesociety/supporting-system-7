import { queryOptions } from "@tanstack/react-query";

import {
  getDashboardMetrics,
  listAdminAccounts,
  listStaffDirectory,
} from "@/lib/backoffice.functions";

export const dashboardMetricsQueryOptions = queryOptions({
  queryKey: ["backoffice", "dashboard-metrics"],
  queryFn: () => getDashboardMetrics(),
});

export const staffDirectoryQueryOptions = queryOptions({
  queryKey: ["backoffice", "staff"],
  queryFn: () => listStaffDirectory(),
});

export const adminAccountsQueryOptions = queryOptions({
  queryKey: ["backoffice", "administrators"],
  queryFn: () => listAdminAccounts(),
});
