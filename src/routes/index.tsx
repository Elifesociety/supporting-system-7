import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserAccess } from "@/lib/backoffice.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Elife Operations | Back-office access" },
      { name: "description", content: "Secure sign-in for the Elife administration team." },
      { property: "og:title", content: "Elife Operations | Back-office access" },
      { property: "og:description", content: "Secure sign-in for the Elife administration team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IndexPage,
});

function IndexPage() {
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const redirectToWorkspace = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        if (data.user) {
          const access = await getCurrentUserAccess();
          if (!active) return;
          if (access?.role === "admin" || access?.role === "super_admin") {
            await navigate({ to: "/admin" });
            return;
          }
        }
      } catch {
        // A missing or expired session always returns to the sign-in screen.
      }
      if (active) await navigate({ to: "/login", replace: true });
    };
    void redirectToWorkspace();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5">
      <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Opening the Elife back office
      </div>
    </main>
  );
}
