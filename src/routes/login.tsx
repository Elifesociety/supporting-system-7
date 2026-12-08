import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ShieldCheck } from "lucide-react";

import { FormField, InlineError } from "@/components/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createFirstSuperAdmin,
  getCurrentUserAccess,
  getFirstAdminSetupStatus,
  signInWithMobile,
} from "@/lib/backoffice.functions";
import { firstSuperAdminSchema, mobileLoginSchema } from "@/lib/backoffice.schemas";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/login")({
  loader: () => getFirstAdminSetupStatus(),
  head: () => ({
    meta: [
      { title: "Elife Operations | Mobile sign-in" },
      { name: "description", content: "Sign in to the Elife back office with your mobile number." },
      { property: "og:title", content: "Elife Operations | Mobile sign-in" },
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
  const { available } = Route.useLoaderData();
  const navigate = useNavigate();
  const createFirstAdmin = useServerFn(createFirstSuperAdmin);
  const signInMobile = useServerFn(signInWithMobile);
  const checkAccess = useServerFn(getCurrentUserAccess);
  const [mode, setMode] = useState<"signin" | "setup">("signin");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function signIn(mobileNumber: string, password: string) {
    const session = await signInMobile({
      data: { mobile_number: mobileNumber, password },
    });
    const { error } = await supabase.auth.setSession(session);
    if (error) throw new Error("Could not start your session. Please try again.");

    const access = await checkAccess();
    if (!access || (access.role !== "admin" && access.role !== "super_admin")) {
      await supabase.auth.signOut();
      throw new Error("This account does not have administrator access.");
    }
    await navigate({ to: "/admin", replace: true });
  }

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
      await signIn(result.data.mobile_number, result.data.password);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFirstSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const result = firstSuperAdminSchema.safeParse({
      full_name: String(formData.get("full_name") ?? ""),
      mobile_number: String(formData.get("mobile_number") ?? ""),
      password: String(formData.get("password") ?? ""),
      confirm_password: String(formData.get("confirm_password") ?? ""),
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check the details and try again.");
      return;
    }
    setBusy(true);
    try {
      await createFirstAdmin({ data: result.data });
      await signIn(result.data.mobile_number, result.data.password);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not finish setup. Try again.",
      );
      setMode("signin");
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
          <Badge variant="outline">Secure access</Badge>
        </div>
        <Card className="rounded-md shadow-sm">
          <CardHeader className="pb-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {mode === "setup" ? "First-time setup" : "Back-office"}
            </p>
            <h1 className="text-2xl font-semibold leading-none tracking-normal">
              {mode === "setup" ? "Create the first Super Admin" : "Sign in"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === "setup"
                ? "Set up the administrator account for your team."
                : "Use your 10-digit mobile number and password."}
            </p>
          </CardHeader>
          <CardContent>
            {available && (
              <div className="mb-5 flex rounded-md border bg-muted/50 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "signin" ? "default" : "ghost"}
                  className="flex-1"
                  aria-pressed={mode === "signin"}
                  onClick={() => {
                    setMode("signin");
                    setErrorMessage("");
                  }}
                >
                  Sign in
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "setup" ? "default" : "ghost"}
                  className="flex-1"
                  aria-pressed={mode === "setup"}
                  onClick={() => {
                    setMode("setup");
                    setErrorMessage("");
                  }}
                >
                  First-time setup
                </Button>
              </div>
            )}

            {errorMessage && (
              <div className="mb-4">
                <InlineError message={errorMessage} />
              </div>
            )}

            {mode === "setup" && available ? (
              <form className="space-y-4" onSubmit={handleFirstSetup}>
                <FormField id="full_name" label="Full name">
                  <Input
                    id="full_name"
                    name="full_name"
                    autoComplete="name"
                    maxLength={120}
                    required
                  />
                </FormField>
                <MobileField />
                <FormField id="password" label="Password" hint="Use at least 8 characters.">
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                  />
                </FormField>
                <FormField id="confirm_password" label="Confirm password">
                  <Input
                    id="confirm_password"
                    name="confirm_password"
                    type="password"
                    autoComplete="new-password"
                    required
                  />
                </FormField>
                <Button className="w-full" type="submit" disabled={busy}>
                  {busy ? "Creating account…" : "Create Super Admin"}
                  <ArrowRight aria-hidden="true" />
                </Button>
              </form>
            ) : (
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
            )}
          </CardContent>
        </Card>
        <p className="mt-5 text-center text-xs text-muted-foreground">
          Elife Operations · Administrator access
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
