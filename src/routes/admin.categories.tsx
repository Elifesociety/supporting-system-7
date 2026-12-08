import { useState, type FormEvent } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";

import {
  AdminPageHeader,
  EmptyState,
  FormField,
  InlineError,
} from "@/components/admin/admin-shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { categoriesQueryOptions } from "@/lib/admin-data";
import { getCurrentUserAccess } from "@/lib/backoffice.functions";
import { canAccessModule } from "@/lib/backoffice.schemas";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/categories")({
  beforeLoad: async () => {
    const access = await getCurrentUserAccess();
    if (!access || !canAccessModule(access.role, access.permissions, "categories:manage")) {
      throw redirect({ to: "/admin" });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(categoriesQueryOptions),
  head: () => ({
    meta: [
      { title: "Elife Operations | Job categories" },
      {
        name: "description",
        content: "Manage the active job categories used for staff assignments.",
      },
      { property: "og:title", content: "Elife Operations | Job categories" },
      {
        property: "og:description",
        content: "Manage the active job categories used for staff assignments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CategoriesPage,
});

function CategoriesPage() {
  const { data: categories } = useSuspenseQuery(categoriesQueryOptions);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<(typeof categories)[number] | null>(null);
  const [active, setActive] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const filtered = categories.filter((category) =>
    `${category.name} ${category.description}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function startCreate() {
    setEditing(null);
    setActive(true);
    setErrorMessage("");
    setOpen(true);
  }

  function startEdit(category: (typeof categories)[number]) {
    setEditing(category);
    setActive(category.is_active);
    setErrorMessage("");
    setOpen(true);
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    if (name.length < 2) {
      setErrorMessage("Enter a category name with at least 2 characters.");
      return;
    }
    const payload = { name, description, is_active: active };
    const result = editing
      ? await supabase.from("job_categories").update(payload).eq("id", editing.id)
      : await supabase.from("job_categories").insert(payload);
    if (result.error) {
      setErrorMessage(
        result.error.code === "23505"
          ? "That category name already exists."
          : "Could not save this category.",
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: categoriesQueryOptions.queryKey });
    setOpen(false);
    setEditing(null);
  }

  async function toggleActive(category: (typeof categories)[number]) {
    const { error } = await supabase
      .from("job_categories")
      .update({ is_active: !category.is_active })
      .eq("id", category.id);
    if (error) setErrorMessage("Could not change the category status.");
    else await queryClient.invalidateQueries({ queryKey: categoriesQueryOptions.queryKey });
  }

  async function removeCategory(category: (typeof categories)[number]) {
    if (!window.confirm(`Remove “${category.name}” from job categories?`)) return;
    const { error } = await supabase.from("job_categories").delete().eq("id", category.id);
    if (error)
      setErrorMessage("Could not remove this category. Check whether staff are assigned to it.");
    else await queryClient.invalidateQueries({ queryKey: categoriesQueryOptions.queryKey });
  }

  return (
    <>
      <AdminPageHeader
        title="Job categories"
        description="Keep the service roles available for staff assignments up to date."
        action={
          <Button onClick={startCreate}>
            <Plus aria-hidden="true" />
            Add category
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
            aria-label="Search job categories"
            placeholder="Search categories"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {filtered.length} of {categories.length} categories
        </p>
      </div>
      {errorMessage && (
        <div className="mb-4">
          <InlineError message={errorMessage} />
        </div>
      )}
      {filtered.length === 0 ? (
        <EmptyState
          title={search ? "No matching categories" : "No categories yet"}
          description={search ? "Try a different search." : "Add a job category to get started."}
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-24 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell className="font-medium">{category.name}</TableCell>
                    <TableCell className="max-w-[420px] truncate text-muted-foreground">
                      {category.description || "—"}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={category.is_active}
                        onCheckedChange={() => void toggleActive(category)}
                        aria-label={`${category.is_active ? "Deactivate" : "Activate"} ${category.name}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${category.name}`}
                          title="Edit category"
                          onClick={() => startEdit(category)}
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${category.name}`}
                          title="Remove category"
                          onClick={() => void removeCategory(category)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="space-y-3 md:hidden">
            {filtered.map((category) => (
              <Card key={category.id} className="rounded-md p-4 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-medium">{category.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {category.description || "No description"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border px-2 py-1 text-xs">
                    {category.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="mt-3 flex justify-end gap-1 border-t pt-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${category.name}`}
                    onClick={() => startEdit(category)}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${category.name}`}
                    onClick={() => void removeCategory(category)}
                  >
                    <Trash2 aria-hidden="true" />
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit job category" : "Add job category"}</DialogTitle>
          </DialogHeader>
          <form
            key={editing?.id ?? "new"}
            className="space-y-4"
            onSubmit={(event) => void saveCategory(event)}
          >
            <FormField id="name" label="Name">
              <Input
                id="name"
                name="name"
                defaultValue={editing?.name ?? ""}
                maxLength={120}
                required
              />
            </FormField>
            <FormField id="description" label="Description">
              <Input
                id="description"
                name="description"
                defaultValue={editing?.description ?? ""}
                maxLength={500}
              />
            </FormField>
            <div className="flex items-center justify-between border-y py-3">
              <Label htmlFor="category-active">Active</Label>
              <Switch id="category-active" checked={active} onCheckedChange={setActive} />
            </div>
            {errorMessage && <InlineError message={errorMessage} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editing ? "Save changes" : "Create category"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
