import { useState, type FormEvent } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { MapPin, Pencil, Plus, Search, Trash2 } from "lucide-react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { locationsQueryOptions } from "@/lib/admin-data";
import { getCurrentUserAccess } from "@/lib/backoffice.functions";
import { canAccessModule } from "@/lib/backoffice.schemas";
import { createWardNumbers } from "@/lib/location-utils";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/locations")({
  beforeLoad: async () => {
    const access = await getCurrentUserAccess();
    if (!access || !canAccessModule(access.role, access.permissions, "locations:manage")) {
      throw redirect({ to: "/admin" });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(locationsQueryOptions),
  head: () => ({
    meta: [
      { title: "Elife Operations | Locations" },
      {
        name: "description",
        content: "Manage panchayaths and their wards for Elife service assignments.",
      },
      { property: "og:title", content: "Elife Operations | Locations" },
      {
        property: "og:description",
        content: "Manage panchayaths and their wards for Elife service assignments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LocationsPage,
});

type LocationKind = "panchayath" | "ward";

function LocationsPage() {
  const { data } = useSuspenseQuery(locationsQueryOptions);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<LocationKind>("panchayath");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [selectedPanchayath, setSelectedPanchayath] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const panchayath = data.panchayaths.find((item) => item.id === editingId) ?? null;
  const ward = data.wards.find((item) => item.id === editingId) ?? null;
  const filteredPanchayaths = data.panchayaths.filter((item) =>
    `${item.name} ${item.district}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const filteredWards = data.wards.filter((item) => {
    const locationName = data.panchayaths.find((loc) => loc.id === item.panchayath_id)?.name ?? "";
    return `${item.ward_number} ${item.ward_name} ${locationName}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  });

  function startCreate(kind: LocationKind) {
    setTab(kind);
    setEditingId(null);
    setActive(true);
    setSelectedPanchayath(
      data.panchayaths.find((item) => item.is_active)?.id ?? data.panchayaths[0]?.id ?? "",
    );
    setErrorMessage("");
    setOpen(true);
  }

  function startEditPanchayath(id: string) {
    const item = data.panchayaths.find((location) => location.id === id);
    if (!item) return;
    setTab("panchayath");
    setEditingId(id);
    setActive(item.is_active);
    setErrorMessage("");
    setOpen(true);
  }

  function startEditWard(id: string) {
    const item = data.wards.find((location) => location.id === id);
    if (!item) return;
    setTab("ward");
    setEditingId(id);
    setSelectedPanchayath(item.panchayath_id);
    setActive(item.is_active);
    setErrorMessage("");
    setOpen(true);
  }

  async function saveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    if (tab === "panchayath") {
      const name = String(formData.get("name") ?? "").trim();
      const district = String(formData.get("district") ?? "").trim();
      const wardCount = Number(formData.get("ward_count"));
      if (name.length < 2) {
        setErrorMessage("Enter a panchayath name with at least 2 characters.");
        return;
      }
      if (!panchayath && (!Number.isSafeInteger(wardCount) || wardCount < 1)) {
        setErrorMessage("Enter a whole number of wards greater than zero.");
        return;
      }
      const payload = { name, district, is_active: active };
      if (panchayath) {
        const result = await supabase
          .from("panchayaths")
          .update(payload)
          .eq("id", panchayath.id);
        if (result.error) {
          setErrorMessage(
            result.error.code === "23505"
              ? "That panchayath and district already exist."
              : "Could not save this panchayath.",
          );
          return;
        }
      } else {
        const { data: createdPanchayath, error: createError } = await supabase
          .from("panchayaths")
          .insert(payload)
          .select("id")
          .single();
        if (createError) {
          setErrorMessage(
            createError.code === "23505"
              ? "That panchayath and district already exist."
              : "Could not save this panchayath.",
          );
          return;
        }

        const { error: wardsError } = await supabase.from("wards").insert(
          createWardNumbers(wardCount).map((wardNumber) => ({
            panchayath_id: createdPanchayath.id,
            ward_number: wardNumber,
            ward_name: "",
            is_active: active,
          })),
        );
        if (wardsError) {
          const { error: cleanupError } = await supabase
            .from("panchayaths")
            .delete()
            .eq("id", createdPanchayath.id);
          if (cleanupError) {
            await queryClient.invalidateQueries({ queryKey: locationsQueryOptions.queryKey });
            setOpen(false);
            setErrorMessage(
              "Panchayath created, but wards could not be added. Add its wards from the Wards tab.",
            );
          } else {
            setErrorMessage("Could not create wards. The panchayath was not saved; please try again.");
          }
          return;
        }
      }
    } else {
      const number = Number(formData.get("ward_number"));
      const wardName = String(formData.get("ward_name") ?? "").trim();
      if (!Number.isInteger(number) || number < 1 || !selectedPanchayath) {
        setErrorMessage("Choose a panchayath and enter a valid ward number.");
        return;
      }
      const payload = {
        panchayath_id: selectedPanchayath,
        ward_number: number,
        ward_name: wardName,
        is_active: active,
      };
      const result = ward
        ? await supabase.from("wards").update(payload).eq("id", ward.id)
        : await supabase.from("wards").insert(payload);
      if (result.error) {
        setErrorMessage(
          result.error.code === "23505"
            ? "That ward number already exists in this panchayath."
            : "Could not save this ward.",
        );
        return;
      }
    }
    await queryClient.invalidateQueries({ queryKey: locationsQueryOptions.queryKey });
    setOpen(false);
    setEditingId(null);
  }

  async function removeLocation(kind: LocationKind, id: string, label: string) {
    if (!window.confirm(`Remove ${label}?`)) return;
    const result =
      kind === "panchayath"
        ? await supabase.from("panchayaths").delete().eq("id", id)
        : await supabase.from("wards").delete().eq("id", id);
    if (result.error) {
      setErrorMessage(
        "Could not remove this location. Wards or staff may still be assigned to it.",
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: locationsQueryOptions.queryKey });
  }

  async function toggleActive(kind: LocationKind, id: string, value: boolean) {
    const result =
      kind === "panchayath"
        ? await supabase.from("panchayaths").update({ is_active: !value }).eq("id", id)
        : await supabase.from("wards").update({ is_active: !value }).eq("id", id);
    if (result.error) setErrorMessage("Could not change this location's status.");
    else await queryClient.invalidateQueries({ queryKey: locationsQueryOptions.queryKey });
  }

  const editorTitle =
    tab === "panchayath"
      ? panchayath
        ? "Edit panchayath"
        : "Add panchayath"
      : ward
        ? "Edit ward"
        : "Add ward";

  return (
    <>
      <AdminPageHeader
        title="Locations"
        description="Organize service coverage by panchayath and ward."
        action={
          <Button onClick={() => startCreate(tab)}>
            <Plus aria-hidden="true" />
            Add {tab === "panchayath" ? "panchayath" : "ward"}
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={(value) => setTab(value === "ward" ? "ward" : "panchayath")}>
        <TabsList className="mb-4 grid h-10 w-full max-w-sm grid-cols-2 rounded-md">
          <TabsTrigger value="panchayath">
            Panchayaths{" "}
            <span className="ml-1 text-xs text-muted-foreground">{data.panchayaths.length}</span>
          </TabsTrigger>
          <TabsTrigger value="ward">
            Wards <span className="ml-1 text-xs text-muted-foreground">{data.wards.length}</span>
          </TabsTrigger>
        </TabsList>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="pl-9"
              aria-label="Search locations"
              placeholder="Search locations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
        {errorMessage && (
          <div className="mb-4">
            <InlineError message={errorMessage} />
          </div>
        )}
        <TabsContent value="panchayath" className="mt-0">
          {filteredPanchayaths.length === 0 ? (
            <EmptyState
              title="No panchayaths found"
              description={
                search ? "Try another search." : "Add a panchayath to start organizing locations."
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Panchayath</TableHead>
                      <TableHead>District</TableHead>
                      <TableHead>Wards</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPanchayaths.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">{item.name}</TableCell>
                        <TableCell>{item.district || "—"}</TableCell>
                        <TableCell>
                          {
                            data.wards.filter((wardItem) => wardItem.panchayath_id === item.id)
                              .length
                          }
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={item.is_active}
                            onCheckedChange={() =>
                              void toggleActive("panchayath", item.id, item.is_active)
                            }
                            aria-label={`${item.is_active ? "Deactivate" : "Activate"} ${item.name}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${item.name}`}
                              onClick={() => startEditPanchayath(item.id)}
                            >
                              <Pencil aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${item.name}`}
                              onClick={() => void removeLocation("panchayath", item.id, item.name)}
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
                {filteredPanchayaths.map((item) => (
                  <Card key={item.id} className="rounded-md p-4 shadow-none">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-medium">{item.name}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {item.district || "No district"} ·{" "}
                          {
                            data.wards.filter((wardItem) => wardItem.panchayath_id === item.id)
                              .length
                          }{" "}
                          wards
                        </p>
                      </div>
                      <span className="rounded-md border px-2 py-1 text-xs">
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="mt-3 flex justify-end gap-1 border-t pt-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => startEditPanchayath(item.id)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => void removeLocation("panchayath", item.id, item.name)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>
        <TabsContent value="ward" className="mt-0">
          {filteredWards.length === 0 ? (
            <EmptyState
              title="No wards found"
              description={
                search ? "Try another search." : "Add a ward and link it to a panchayath."
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ward</TableHead>
                      <TableHead>Panchayath</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-24 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredWards.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">
                          {item.ward_number}
                          {item.ward_name ? ` · ${item.ward_name}` : ""}
                        </TableCell>
                        <TableCell>
                          {data.panchayaths.find((loc) => loc.id === item.panchayath_id)?.name ??
                            "Unknown panchayath"}
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={item.is_active}
                            onCheckedChange={() =>
                              void toggleActive("ward", item.id, item.is_active)
                            }
                            aria-label={`${item.is_active ? "Deactivate" : "Activate"} Ward ${item.ward_number}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit Ward ${item.ward_number}`}
                              onClick={() => startEditWard(item.id)}
                            >
                              <Pencil aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove Ward ${item.ward_number}`}
                              onClick={() =>
                                void removeLocation("ward", item.id, `Ward ${item.ward_number}`)
                              }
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
                {filteredWards.map((item) => (
                  <Card key={item.id} className="rounded-md p-4 shadow-none">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-medium">
                          Ward {item.ward_number}
                          {item.ward_name ? ` · ${item.ward_name}` : ""}
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {data.panchayaths.find((loc) => loc.id === item.panchayath_id)?.name ??
                            "Unknown panchayath"}
                        </p>
                      </div>
                      <span className="rounded-md border px-2 py-1 text-xs">
                        {item.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="mt-3 flex justify-end gap-1 border-t pt-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit Ward ${item.ward_number}`}
                        onClick={() => startEditWard(item.id)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove Ward ${item.ward_number}`}
                        onClick={() =>
                          void removeLocation("ward", item.id, `Ward ${item.ward_number}`)
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setEditingId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editorTitle}</DialogTitle>
          </DialogHeader>
          <form
            key={`${tab}-${editingId ?? "new"}`}
            className="space-y-4"
            onSubmit={(event) => void saveLocation(event)}
          >
            {tab === "panchayath" ? (
              <>
                <FormField id="name" label="Panchayath name">
                  <Input
                    id="name"
                    name="name"
                    defaultValue={panchayath?.name ?? ""}
                    maxLength={120}
                    required
                  />
                </FormField>
                <FormField id="district" label="District">
                  <Input
                    id="district"
                    name="district"
                    defaultValue={panchayath?.district ?? ""}
                    maxLength={120}
                  />
                </FormField>
                {!panchayath && (
                  <FormField id="ward_count" label="Ward count">
                    <Input
                      id="ward_count"
                      name="ward_count"
                      type="number"
                      min="1"
                      step="1"
                      required
                    />
                  </FormField>
                )}
              </>
            ) : (
              <>
                <FormField id="panchayath_id" label="Panchayath">
                  <Select value={selectedPanchayath} onValueChange={setSelectedPanchayath}>
                    <SelectTrigger id="panchayath_id">
                      <SelectValue placeholder="Choose a panchayath" />
                    </SelectTrigger>
                    <SelectContent>
                      {data.panchayaths.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                          {item.is_active ? "" : " (inactive)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField id="ward_number" label="Ward number">
                  <Input
                    id="ward_number"
                    name="ward_number"
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={ward?.ward_number ?? ""}
                    required
                  />
                </FormField>
                <FormField id="ward_name" label="Ward name">
                  <Input
                    id="ward_name"
                    name="ward_name"
                    defaultValue={ward?.ward_name ?? ""}
                    maxLength={120}
                  />
                </FormField>
              </>
            )}
            <div className="flex items-center justify-between border-y py-3">
              <Label htmlFor="location-active">Active</Label>
              <Switch id="location-active" checked={active} onCheckedChange={setActive} />
            </div>
            {errorMessage && <InlineError message={errorMessage} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save changes" : `Create ${tab}`}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {data.panchayaths.length === 0 && tab === "ward" && (
        <p className="sr-only">
          <MapPin aria-hidden="true" /> Add a panchayath first.
        </p>
      )}
    </>
  );
}
