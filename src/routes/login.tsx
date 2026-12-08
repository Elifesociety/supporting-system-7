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
import { getCurrentUserAccess, signInWithMobile } from "@/lib/backoffice.functions";
import { isStandardAdmin, mobileLoginSchema } from "@/lib/backoffice.schemas";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Elife Operations | Admin sign-in" },
      { name: "description", content: "Sign in to the Elife back office with your mobile number." },
      { property: "og:title", content: "Elife Operations | Admin sign-in" },
      {
        property: "og:description",
        content: "Sign in to the Elife back office with your mobile number.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const signInMobile = useServerFn(signInWithMobile);
  const checkAccess = useServerFn(getCurrentUserAccess);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const result = mobileLoginSchema.safeParse({
      mobile_number: String(formData.get("mobile_number") ?? ""),
      password: String(formData.get("password") ?? ""),
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check your sign-in details.");
      return;
    }

    setBusy(true);
    try {
      const session = await signInMobile({
        data: { mobile_number: result.data.mobile_number, password: result.data.password },
      });
      const { error } = await supabase.auth.setSession(session);
      if (error) throw new Error("Could not start your session. Please try again.");

      const access = await checkAccess();
      if (!access || !isStandardAdmin(access.role)) {
        await supabase.auth.signOut();
        throw new Error("This account does not have standard Admin access.");
      }

      await navigate({ to: "/admin", replace: true });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not sign in. Try again.");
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
          <Badge variant="outline">Standard Admin</Badge>
        </div>
        <Card className="rounded-md shadow-sm">
          <CardHeader className="pb-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Back-office</p>
            <h1 className="text-2xl font-semibold leading-none tracking-normal">Admin sign-in</h1>
            <p className="text-sm text-muted-foreground">
              Use your 10-digit mobile number and password.
            </p>
          </CardHeader>
          <CardContent>
            {errorMessage && (
              <div className="mb-4">
                <InlineError message={errorMessage} />
              </div>
            )}
            <form className="space-y-4" onSubmit={handleSignIn}>
              <MobileField />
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
          Super Admin?{" "}
          <Link className="font-medium text-foreground underline underline-offset-4" to="/superadmin">
            Sign in with email
          </Link>
        </p>
      </div>
    </main>
  );
}

function MobileField() {
  return (
    <FormField id="mobile_number" label="10-digit mobile number">
      <div className="flex items-center rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring">
        <span className="border-r px-3 py-2 text-sm text-muted-foreground">+91</span>
        <Input
          id="mobile_number"
          className="border-0 shadow-none focus-visible:ring-0"
          name="mobile_number"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={10}
          pattern="[0-9]{10}"
          required
        />
      </div>
    </FormField>
  );
}