"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateOnlineBookingSchema } from "@/features/online-booking/schemas";

export default function OnlineBookingPage({ params }: { params: Promise<{ locationId: string }> }) {
  const { locationId } = use(params);
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const settings = api.onlineBooking.get.useQuery({ locationId });
  const canManage = org.data?.permissions.includes("online_booking:manage") ?? false;

  const form = useForm({
    resolver: zodResolver(updateOnlineBookingSchema),
    defaultValues: {
      locationId,
      isEnabled: false,
      widgetSlug: "",
      bookingWindowDays: 30,
      minNoticeMinutes: 60,
      cancellationWindowHours: 24,
      requireDeposit: false,
    },
  });

  useEffect(() => {
    if (settings.data) {
      form.reset({
        locationId,
        isEnabled: settings.data.isEnabled,
        widgetSlug: settings.data.widgetSlug,
        bookingWindowDays: settings.data.bookingWindowDays,
        minNoticeMinutes: settings.data.minNoticeMinutes,
        cancellationWindowHours: settings.data.cancellationWindowHours,
        requireDeposit: settings.data.requireDeposit,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.data]);

  const update = api.onlineBooking.update.useMutation({
    onSuccess: () => utils.onlineBooking.get.invalidate({ locationId }),
  });

  const widgetSlug = form.watch("widgetSlug");

  if (settings.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/locations/${locationId}`}
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        Back to location
      </Link>

      <PageHeader
        title="Online booking"
        description="Configure how customers can book this location online."
      />

      <Alert className="max-w-lg">
        <Info className="size-4" />
        <AlertTitle>Not live yet</AlertTitle>
        <AlertDescription>
          The public booking page customers would use hasn&apos;t shipped. Settings here are saved
          for when it does — turning &quot;Enable&quot; on today has no effect for your customers.
        </AlertDescription>
      </Alert>

      <Card className="max-w-lg">
        <form onSubmit={form.handleSubmit((values) => update.mutate(values))}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Enable online booking</CardTitle>
                <CardDescription>Off by default until you review these settings.</CardDescription>
              </div>
              <Switch
                checked={form.watch("isEnabled")}
                disabled={!canManage}
                onCheckedChange={(checked) => form.setValue("isEnabled", checked)}
              />
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <FormField
              id="widget-slug"
              label="Booking URL"
              error={form.formState.errors.widgetSlug?.message}
            >
              <div className="flex items-center gap-1">
                <span className="text-muted-foreground text-sm">/book/</span>
                <Input id="widget-slug" disabled={!canManage} {...form.register("widgetSlug")} />
              </div>
              {widgetSlug && (
                <p className="text-muted-foreground mt-1 text-xs">
                  Reserved for when the booking page ships: /book/{widgetSlug}
                </p>
              )}
            </FormField>
            <FormField
              id="booking-window"
              label="Booking window (days ahead)"
              error={form.formState.errors.bookingWindowDays?.message}
            >
              <Input
                id="booking-window"
                type="number"
                min={1}
                disabled={!canManage}
                {...form.register("bookingWindowDays", { valueAsNumber: true })}
              />
            </FormField>
            <FormField
              id="min-notice"
              label="Minimum notice (minutes)"
              error={form.formState.errors.minNoticeMinutes?.message}
            >
              <Input
                id="min-notice"
                type="number"
                min={0}
                disabled={!canManage}
                {...form.register("minNoticeMinutes", { valueAsNumber: true })}
              />
            </FormField>
            <FormField
              id="cancellation-window"
              label="Cancellation window (hours)"
              error={form.formState.errors.cancellationWindowHours?.message}
            >
              <Input
                id="cancellation-window"
                type="number"
                min={0}
                disabled={!canManage}
                {...form.register("cancellationWindowHours", { valueAsNumber: true })}
              />
            </FormField>
            <label className="flex items-center justify-between text-sm">
              Require a deposit to book
              <Switch
                checked={form.watch("requireDeposit")}
                disabled={!canManage}
                onCheckedChange={(checked) => form.setValue("requireDeposit", checked)}
              />
            </label>
            {update.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          {canManage && (
            <CardFooter>
              <Button type="submit" disabled={update.isPending} className="ml-auto">
                {update.isPending ? "Saving…" : "Save changes"}
              </Button>
            </CardFooter>
          )}
        </form>
      </Card>
    </div>
  );
}
