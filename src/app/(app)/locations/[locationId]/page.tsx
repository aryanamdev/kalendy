"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Building2, DoorOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/layout/page-header";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateLocationSchema } from "@/features/locations/schemas";
import { LocationFormFields } from "../location-form-fields";
import { WorkingHoursEditor } from "./working-hours-editor";
import { HolidaysCard } from "./holidays-card";

export default function LocationDetailPage({
  params,
}: {
  params: Promise<{ locationId: string }>;
}) {
  const { locationId } = use(params);
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const location = api.locations.get.useQuery({ locationId });
  const canUpdate = org.data?.permissions.includes("locations:update") ?? false;
  const canViewResources = org.data?.permissions.includes("resources:view") ?? false;
  const canViewOnlineBooking = org.data?.permissions.includes("online_booking:view") ?? false;

  const form = useForm({
    resolver: zodResolver(updateLocationSchema),
    defaultValues: { locationId, name: "", timezone: "", status: "ACTIVE" as const },
  });

  useEffect(() => {
    if (location.data) {
      form.reset({
        locationId,
        name: location.data.name,
        status: location.data.status,
        timezone: location.data.timezone,
        address1: location.data.address1 ?? "",
        address2: location.data.address2 ?? "",
        city: location.data.city ?? "",
        state: location.data.state ?? "",
        postalCode: location.data.postalCode ?? "",
        country: location.data.country ?? "",
        phone: location.data.phone ?? "",
        email: location.data.email ?? "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.data]);

  const update = api.locations.update.useMutation({
    onSuccess: () => utils.locations.get.invalidate({ locationId }),
  });

  if (location.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-lg" />
      </div>
    );
  }

  if (!location.data) return null;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/locations"
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        All locations
      </Link>

      <PageHeader
        title={location.data.name}
        description="Profile, working hours, and holidays for this location."
        action={
          <div className="flex gap-2">
            {canViewResources && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/locations/${locationId}/resources`} />}
              >
                <DoorOpen className="size-3.5" />
                Resources
              </Button>
            )}
            {canViewOnlineBooking && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/locations/${locationId}/online-booking`} />}
              >
                <Building2 className="size-3.5" />
                Online booking
              </Button>
            )}
          </div>
        }
      />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <form onSubmit={form.handleSubmit((values) => update.mutate(values))}>
          <CardContent className="flex flex-col gap-4">
            <FormField id="loc-status" label="Status">
              <Select
                value={form.watch("status")}
                disabled={!canUpdate}
                onValueChange={(v) => form.setValue("status", v as "ACTIVE" | "INACTIVE")}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <LocationFormFields form={form} disabled={!canUpdate || update.isPending} />
            {update.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          {canUpdate && (
            <CardFooter>
              <Button type="submit" disabled={update.isPending} className="ml-auto">
                {update.isPending ? "Saving…" : "Save changes"}
              </Button>
            </CardFooter>
          )}
        </form>
      </Card>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Working hours</CardTitle>
          <CardDescription>Local to {location.data.timezone}.</CardDescription>
        </CardHeader>
        <CardContent>
          <WorkingHoursEditor
            locationId={locationId}
            initial={location.data.workingHours}
            canEdit={canUpdate}
          />
        </CardContent>
      </Card>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Holidays</CardTitle>
          <CardDescription>Dates this location is closed, beyond its weekly hours.</CardDescription>
        </CardHeader>
        <CardContent>
          <HolidaysCard
            locationId={locationId}
            holidays={location.data.holidays}
            canEdit={canUpdate}
          />
        </CardContent>
      </Card>
    </div>
  );
}
