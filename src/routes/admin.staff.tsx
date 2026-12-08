import { useState, type FormEvent } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { CalendarDays, Plus, Search, UserRound, UserRoundCheck, UserRoundX } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";

import {
  AdminPageHeader,
  EmptyState,
  FormField,
  InlineError,
} from "@/components/admin/admin-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { categoriesQueryOptions, locationsQueryOptions } from "@/lib/admin-data";
import { dashboardMetricsQueryOptions, staffDirectoryQueryOptions } from "@/lib/admin-queries";
import {
  createStaffAccount,
  getCurrentUserAccess,
  updateStaffStatus,
} from "@/lib/backoffice.functions";
import { canAccessModule, staffCreateSchema } from "@/lib/backoffice.schemas";
import { Route as AdminRoute } from "./admin";

export const Route = createFileRoute("/admin/staff")({
  beforeLoad: async () => {
    const access = await getCurrentUserAccess();
    if (!access || !canAccessModule(access.role, access.permissions, "staff:view")) {
      throw redirect({ to: "/admin" });
    }
  },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(staffDirectoryQueryOptions),
      context.queryClient.ensureQueryData(locationsQueryOptions),
      context.queryClient.ensureQueryData(categoriesQueryOptions),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Elife Operations | Staff" },
      { name: "description", content: "Search, filter, and manage Elife staff assignments." },
      { property: "og:title", content: "Elife Operations | Staff" },
      {
        property: "og:description",
        content: "Search, filter, and manage Elife staff assignments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffPage,
});

function StaffPage() {
  const { access } = AdminRoute.useRouteContext();
  const canManageStaff = canAccessModule(access.role, access.permissions, "staff:manage");
  const { data: staff } = useSuspenseQuery(staffDirectoryQueryOptions);
  const { data: locations } = useSuspenseQuery(locationsQueryOptions);
  const { data: categories } = useSuspenseQuery(categoriesQueryOptions);
  const queryClient = useQueryClient();
  const createStaff = useServerFn(createStaffAccount);
  const changeStaffStatus = useServerFn(updateStaffStatus);
  const [search, setSearch] = useState("");
  const [panchayathFilter, setPanchayathFilter] = useState("all");
  const [wardFilter, setWardFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [selectedPanchayath, setSelectedPanchayath] = useState("");
  const [selectedWard, setSelectedWard] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const activeWards = locations.wards.filter(
    (ward) => ward.panchayath_id === selectedPanchayath && ward.is_active,
  );
  const filteredStaff = staff.filter((member) => {
    const textMatch = `${member.full_name} ${member.mobile_number}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    const statusMatch =
      statusFilter === "all" || (statusFilter === "active" ? member.is_active : !member.is_active);
    return (
      textMatch &&
      statusMatch &&
      (panchayathFilter === "all" || member.panchayath_id === panchayathFilter) &&
      (wardFilter === "all" || member.ward_id === wardFilter) &&
      (categoryFilter === "all" || member.job_category_id === categoryFilter)
    );
  });

  const panchayathName = (id: string) =>
    locations.panchayaths.find((item) => item.id === id)?.name ?? "—";
  const wardName = (id: string) => {
    const item = locations.wards.find((ward) => ward.id === id);
    return item ? `${item.ward_number}${item.ward_name ? ` · ${item.ward_name}` : ""}` : "—";
  };
  const categoryName = (id: string) => categories.find((item) => item.id === id)?.name ?? "—";

  function startCreate() {
    setErrorMessage("");
    setDateOfBirth("");
    setSelectedPanchayath(locations.panchayaths.find((item) => item.is_active)?.id ?? "");
    setSelectedWard("");
    setSelectedCategory(categories.find((item) => item.is_active)?.id ?? "");
    setOpen(true);
  }

  async function saveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    const formData = new FormData(event.currentTarget);
    const result = staffCreateSchema.safeParse({
      full_name: String(formData.get("full_name") ?? ""),
      mobile_number: String(formData.get("mobile_number") ?? ""),
      date_of_birth: dateOfBirth,
      panchayath_id: selectedPanchayath,
      ward_id: selectedWard,
      job_category_id: selectedCategory,
      password: String(formData.get("password") ?? ""),
      confirm_password: String(formData.get("confirm_password") ?? ""),
    });
    if (!result.success) {
      setErrorMessage(result.error.issues[0]?.message ?? "Check the staff details and try again.");
      return;
    }
    setBusy(true);
    try {
      await createStaff({ data: result.data });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: staffDirectoryQueryOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: dashboardMetricsQueryOptions.queryKey }),
      ]);
      setOpen(false);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not create the staff account.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(member: (typeof staff)[number]) {
    try {
      await changeStaffStatus({ data: { user_id: member.user_id, is_active: !member.is_active } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: staffDirectoryQueryOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: dashboardMetricsQueryOptions.queryKey }),
      ]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update staff status.");
    }
  }

  return (
    <>
      <AdminPageHeader
        title="Staff"
        description="Find staff, review their assignments, and manage active status."
        action={
          canManageStaff ? (
            <Button onClick={startCreate}>
              <Plus aria-hidden="true" />
              Add staff
            </Button>
          ) : undefined
        }
      />
      {errorMessage && (
        <div className="mb-4">
          <InlineError message={errorMessage} />
        </div>
      )}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="relative sm:col-span-2 xl:col-span-2">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            className="pl-9"
            aria-label="Search staff by name or mobile"
            placeholder="Search name or mobile"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Select
          value={panchayathFilter}
          onValueChange={(value) => {
            setPanchayathFilter(value);
            setWardFilter("all");
          }}
        >
          <SelectTrigger aria-label="Filter by panchayath">
            <SelectValue placeholder="All panchayaths" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All panchayaths</SelectItem>
            {locations.panchayaths.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={wardFilter} onValueChange={setWardFilter}>
          <SelectTrigger aria-label="Filter by ward">
            <SelectValue placeholder="All wards" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All wards</SelectItem>
            {locations.wards
              .filter(
                (item) => panchayathFilter === "all" || item.panchayath_id === panchayathFilter,
              )
              .map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  Ward {item.ward_number}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger aria-label="Filter by job category">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Filter by status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        Showing {filteredStaff.length} of {staff.length} staff members
      </p>
      {filteredStaff.length === 0 ? (
        <EmptyState
          title={search ? "No matching staff" : "No staff members yet"}
          description={
            search
              ? "Try a different search or filter."
              : "Add a staff account to begin assigning local work."
          }
        />
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Staff member</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Job category</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-20 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStaff.map((member) => (
                  <TableRow key={member.user_id}>
                    <TableCell>
                      <div className="font-medium">{member.full_name}</div>
                      <div className="text-xs text-muted-foreground">
                        +91 {member.mobile_number}
                      </div>
                    </TableCell>
                    <TableCell>
                      {panchayathName(member.panchayath_id)}
                      <div className="text-xs text-muted-foreground">
                        Ward {wardName(member.ward_id)}
                      </div>
                    </TableCell>
                    <TableCell>{categoryName(member.job_category_id)}</TableCell>
                    <TableCell>
                      <Badge variant={member.is_active ? "secondary" : "outline"}>
                        {member.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {canManageStaff && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${member.is_active ? "Deactivate" : "Activate"} ${member.full_name}`}
                          title={member.is_active ? "Deactivate staff" : "Activate staff"}
                          onClick={() => void toggleStatus(member)}
                        >
                          {member.is_active ? (
                            <UserRoundX aria-hidden="true" />
                          ) : (
                            <UserRoundCheck aria-hidden="true" />
                          )}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="space-y-3 md:hidden">
            {filteredStaff.map((member) => (
              <Card key={member.user_id} className="rounded-md p-4 shadow-none">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted">
                      <UserRound className="size-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-medium">{member.full_name}</h2>
                      <p className="text-sm text-muted-foreground">+91 {member.mobile_number}</p>
                    </div>
                  </div>
                  <Badge variant={member.is_active ? "secondary" : "outline"}>
                    {member.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <p className="mt-3 text-sm">{categoryName(member.job_category_id)}</p>
                <p className="text-sm text-muted-foreground">
                  {panchayathName(member.panchayath_id)} · Ward {wardName(member.ward_id)}
                </p>
                {canManageStaff && (
                  <div className="mt-3 flex justify-end border-t pt-2">
                    <Button variant="ghost" size="sm" onClick={() => void toggleStatus(member)}>
                      {member.is_active ? (
                        <UserRoundX aria-hidden="true" />
                      ) : (
                        <UserRoundCheck aria-hidden="true" />
                      )}
                      {member.is_active ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add staff</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void saveStaff(event)}>
            <FormField id="full_name" label="Full name">
              <Input id="full_name" name="full_name" autoComplete="name" maxLength={120} required />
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
                  required
                />
              </div>
            </FormField>
            <FormField id="date_of_birth" label="Date of birth">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="date_of_birth"
                    type="button"
                    variant="outline"
                    className="w-full justify-start text-left font-normal"
                  >
                    <CalendarDays aria-hidden="true" />
                    {dateOfBirth
                      ? format(new Date(`${dateOfBirth}T00:00:00`), "PPP")
                      : "Choose date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="pointer-events-auto w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateOfBirth ? new Date(`${dateOfBirth}T00:00:00`) : undefined}
                    onSelect={(date) => setDateOfBirth(date ? format(date, "yyyy-MM-dd") : "")}
                    disabled={{ after: new Date() }}
                    initialFocus
                    className="pointer-events-auto p-3"
                  />
                </PopoverContent>
              </Popover>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="panchayath_id" label="Panchayath">
                <Select
                  value={selectedPanchayath}
                  onValueChange={(value) => {
                    setSelectedPanchayath(value);
                    setSelectedWard("");
                  }}
                >
                  <SelectTrigger id="panchayath_id">
                    <SelectValue placeholder="Choose a panchayath" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.panchayaths
                      .filter((item) => item.is_active)
                      .map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="ward_id" label="Ward">
                <Select
                  value={selectedWard}
                  onValueChange={setSelectedWard}
                  disabled={!selectedPanchayath}
                >
                  <SelectTrigger id="ward_id">
                    <SelectValue
                      placeholder={
                        selectedPanchayath ? "Choose a ward" : "Choose a panchayath first"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {activeWards.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        Ward {item.ward_number}
                        {item.ward_name ? ` · ${item.ward_name}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <FormField id="job_category_id" label="Job category">
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger id="job_category_id">
                  <SelectValue placeholder="Choose a job category" />
                </SelectTrigger>
                <SelectContent>
                  {categories
                    .filter((item) => item.is_active)
                    .map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormField>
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
            {errorMessage && <InlineError message={errorMessage} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create staff account"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
