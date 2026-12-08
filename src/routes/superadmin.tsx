import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ShieldCheck } from "lucide-react";

import { FormField, InlineError } from "@/components/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUserAccess } from "@/lib/backoffice.functions";
import { superAdminLoginSchema } from "@/lib/backoffice.schemas";

export const Route = createFileRoute("/superadmin")({
  head: () => ({
    meta: [
      { title: "Elife Operations | Super Admin sign-in" },
      {
        name: "description",
        content: "Secure email sign-in for the Elife Super Admin account.",
      },
      { property: "og:title", content: "Elife Operations | Super Admin sign-in" },
      {
        property: "og:description",
        content: "Secure email sign-in for the Elife Super Admin account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SuperAdminLoginPage,
});

function SuperAdminLoginPage() {
  const navigate = useNavigate();
  const checkAccess = useServerFn(getCurrentUserAccess);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function rejectUnauthorized() {
    await supabase.auth.signOut();
    setErrorMessage("Unauthorized: Super Admin access required");
  }

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const result = superAdminLoginSchema.safeParse({
      email: String(formData.get("email") ?? "").trim(),
      password: String(formData.get("password") ?? ""),
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check your sign-in details.");
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: result.data.email,
        password: result.data.password,
      });
      if (error || !data.user) {
        setErrorMessage("Email or password is incorrect.");
        return;
      }

      const { data: roleRow, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id)
        .eq("role", "super_admin")
        .maybeSingle();
      if (roleError || !roleRow) {
        await rejectUnauthorized();
        return;
      }

      const access = await checkAccess().catch(() => null);
      if (!access || access.role !== "super_admin") {
        await rejectUnauthorized();
        return;
      }

      await navigate({ to: "/admin", replace: true });
    } catch {
      setErrorMessage("Could not sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-muted/40 px-4 py-8">
      <div className="w-full max-w-[440px]">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-semibold">Team Elife</p>
              <p className="text-sm text-muted-foreground">Administration</p>
            </div>
          </div>
          <Badge variant="outline">Super Admin</Badge>
        </div>
        <Card className="rounded-md shadow-sm">
          <CardHeader className="pb-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Back-office</p>
            <h1 className="text-2xl font-semibold leading-none tracking-normal">
              Super Admin sign-in
            </h1>
            <p className="text-sm text-muted-foreground">
              Sign in with the Super Admin email and password.
            </p>
          </CardHeader>
          <CardContent>
            {errorMessage && (
              <div className="mb-4" role="alert">
                <InlineError message={errorMessage} />
              </div>
            )}
            <form className="space-y-4" onSubmit={handleSignIn}>
              <FormField id="email" label="Email address">
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                />
              </FormField>
              <FormField id="password" label="Password">
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </FormField>
              <Button className="w-full" type="submit" disabled={busy}>
                {busy ? "Signing in…" : "Sign in"}
                <ArrowRight aria-hidden="true" />
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          Standard Admin?{" "}
          <Link className="font-medium text-foreground underline underline-offset-4" to="/login">
            Sign in with mobile number
          </Link>
        </p>
      </div>
    </main>
  );
}