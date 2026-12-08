import { createFileRoute, redirect } from "@tanstack/react-router";

import { AdminShell } from "@/components/admin/admin-shell";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserAccess } from "@/lib/backoffice.functions";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/login" });

    let access;
    try {
      access = await getCurrentUserAccess();
    } catch {
      throw redirect({ to: "/login" });
    }
    if (!access || (access.role !== "admin" && access.role !== "super_admin")) {
      throw redirect({ to: "/login" });
    }
    return { access };
  },
  head: () => ({
    meta: [
      { title: "Elife Operations | Admin" },
      { name: "description", content: "Administration workspace for Elife operations." },
      { property: "og:title", content: "Elife Operations | Admin" },
      { property: "og:description", content: "Administration workspace for Elife operations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const { access } = Route.useRouteContext();
  return <AdminShell access={access} />;
}
