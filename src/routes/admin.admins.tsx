import { useState, type FormEvent } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Search, ShieldCheck, UserRoundCog } from "lucide-react";

import {
  AdminPageHeader,
  EmptyState,
  FormField,
  InlineError,
} from "@/components/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { adminAccountsQueryOptions, dashboardMetricsQueryOptions } from "@/lib/admin-queries";
import {
  createAdminAccount,
  getCurrentUserAccess,
  updateAdminAccount,
} from "@/lib/backoffice.functions";
import {
  ADMIN_PERMISSIONS,
  adminCreateSchema,
  canManageAdminAccounts,
  normalizeAdminPermissions,
  type AdminPermission,
} from "@/lib/backoffice.schemas";

const permissionLabels: Record<AdminPermission, string> = {
  "staff:view": "View staff",
  "staff:manage": "Manage staff",
  "categories:manage": "Manage categories",
  "locations:manage": "Manage locations",
};

export const Route = createFileRoute("/admin/admins")({
  beforeLoad: async () => {
    const access = await getCurrentUserAccess();
    if (!canManageAdminAccounts(access?.role)) throw redirect({ to: "/admin" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(adminAccountsQueryOptions),
  head: () => ({
    meta: [
      { title: "Elife Operations | Administrators" },
      {
        name: "description",
        content: "Create administrator accounts and manage their back-office access.",
      },
      { property: "og:title", content: "Elife Operations | Administrators" },
      {
        property: "og:description",
        content: "Create administrator accounts and manage their back-office access.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminsPage,
});

function AdminsPage() {
  const { data: admins } = useSuspenseQuery(adminAccountsQueryOptions);
  const queryClient = useQueryClient();
  const createAdmin = useServerFn(createAdminAccount);
  const updateAdmin = useServerFn(updateAdminAccount);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<(typeof admins)[number] | null>(null);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [active, setActive] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const filtered = admins.filter((admin) =>
    `${admin.full_name} ${admin.mobile_number}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function startCreate() {
    setEditing(null);
    setPermissions([]);
    setActive(true);
    setErrorMessage("");
    setOpen(true);
  }

  function startEdit(admin: (typeof admins)[number]) {
    setEditing(admin);
    setPermissions([...admin.permissions]);
    setActive(admin.is_active);
    setErrorMessage("");
    setOpen(true);
  }

  function togglePermission(permission: AdminPermission, checked: boolean) {
    setPermissions((current) => {
      let next = checked
        ? [...current, permission]
        : current.filter((value) => value !== permission);
      if (permission === "staff:manage" && checked && !next.includes("staff:view"))
        next = [...next, "staff:view"];
      if (permission === "staff:view" && !checked)
        next = next.filter((value) => value !== "staff:manage");
      return normalizeAdminPermissions(next);
    });
  }

  async function saveAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const fullName = String(formData.get("full_name") ?? "").trim();
    const mobileNumber = String(formData.get("mobile_number") ?? "");
    if (editing) {
      setBusy(true);
      try {
        await updateAdmin({
          data: {
            user_id: editing.user_id,
            full_name: fullName,
            mobile_number: mobileNumber,
            permissions,
            is_active: active,
          },
        });
        await queryClient.invalidateQueries({ queryKey: adminAccountsQueryOptions.queryKey });
        setOpen(false);
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : "Could not update this administrator.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    const result = adminCreateSchema.safeParse({
      full_name: fullName,
      mobile_number: mobileNumber,
      password: String(formData.get("password") ?? ""),
      confirm_password: String(formData.get("confirm_password") ?? ""),
      permissions,
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check the administrator details.");
      return;
    }
    setBusy(true);
    try {
      await createAdmin({ data: result.data });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminAccountsQueryOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: dashboardMetricsQueryOptions.queryKey }),
      ]);
      setOpen(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not create this administrator.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Administrators"
        description="Create team accounts and assign exactly the sections they need."
        action={
          <Button onClick={startCreate}>
            <Plus aria-hidden="true" />
            Create admin
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            className="pl-9"
            aria-label="Search administrators"
            placeholder="Search name or mobile"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <p className="text-sm text-muted-foreground">{filtered.length} administrators</p>
      </div>
      {errorMessage && (
        <div className="mb-4">
          <InlineError message={errorMessage} />
        </div>
      )}
      {filtered.length === 0 ? (
        <EmptyState
          title={search ? "No matching administrators" : "No administrators yet"}
          description={
            search ? "Try another search." : "Create an administrator account to delegate access."
          }
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Administrator</TableHead>
                  <TableHead>Access</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-20 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((admin) => (
                  <TableRow key={admin.user_id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{admin.full_name}</span>
                        <Badge variant="outline">Admin</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">+91 {admin.mobile_number}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex max-w-[500px] flex-wrap gap-1">
                        {admin.permissions.length ? (
                          admin.permissions.map((permission) => (
                            <Badge key={permission} variant="outline">
                              {permissionLabels[permission]}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            No sections assigned
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={admin.is_active ? "secondary" : "outline"}>
                        {admin.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${admin.full_name}`}
                        onClick={() => startEdit(admin)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="space-y-3 md:hidden">
            {filtered.map((admin) => (
              <Card key={admin.user_id} className="rounded-md p-4 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted">
                      <UserRoundCog className="size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-medium">{admin.full_name}</h2>
                      <p className="text-sm text-muted-foreground">+91 {admin.mobile_number}</p>
                      <Badge className="mt-1" variant="outline">
                        Admin
                      </Badge>
                    </div>
                  </div>
                  <Badge variant={admin.is_active ? "secondary" : "outline"}>
                    {admin.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {admin.permissions.map((permission) => (
                    <Badge key={permission} variant="outline">
                      {permissionLabels[permission]}
                    </Badge>
                  ))}
                </div>
                <div className="mt-3 flex justify-end border-t pt-2">
                  <Button size="sm" variant="ghost" onClick={() => startEdit(admin)}>
                    <Pencil aria-hidden="true" />
                    Edit access
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit administrator" : "Create administrator"}</DialogTitle>
          </DialogHeader>
          <form
            key={editing?.user_id ?? "new"}
            className="space-y-4"
            onSubmit={(event) => void saveAdmin(event)}
          >
            <FormField id="full_name" label="Full name">
              <Input
                id="full_name"
                name="full_name"
                autoComplete="name"
                maxLength={120}
                defaultValue={editing?.full_name ?? ""}
                required
              />
            </FormField>
            <FormField id="mobile_number" label="10-digit mobile number">
              <div className="flex items-center rounded-md border border-input">
                <span className="border-r px-3 py-2 text-sm text-muted-foreground">+91</span>
                <Input
                  id="mobile_number"
                  className="border-0 shadow-none focus-visible:ring-0"
                  name="mobile_number"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  autoComplete="tel-national"
                  defaultValue={editing?.mobile_number ?? ""}
                  required
                />
              </div>
            </FormField>
            {!editing && (
              <div className="grid gap-4 sm:grid-cols-2">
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
              </div>
            )}
            <fieldset className="space-y-3 border-y py-4">
              <legend className="px-1 text-sm font-medium">Permissions</legend>
              {ADMIN_PERMISSIONS.map((permission) => (
                <div key={permission} className="flex items-center gap-3">
                  <Checkbox
                    id={`permission-${permission}`}
                    checked={permissions.includes(permission)}
                    onCheckedChange={(checked) => togglePermission(permission, checked === true)}
                  />
                  <Label htmlFor={`permission-${permission}`} className="font-normal">
                    {permissionLabels[permission]}
                  </Label>
                </div>
              ))}
            </fieldset>
            {editing && (
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="admin-active">Account active</Label>
                  <p className="text-xs text-muted-foreground">
                    Inactive administrators cannot enter the back office.
                  </p>
                </div>
                <Switch id="admin-active" checked={active} onCheckedChange={setActive} />
              </div>
            )}
            {errorMessage && <InlineError message={errorMessage} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : editing ? "Save changes" : "Create admin"}
                <ShieldCheck aria-hidden="true" />
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
