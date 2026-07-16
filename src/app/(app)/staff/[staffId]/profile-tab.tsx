"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateStaffSchema } from "@/features/staff/schemas";

interface StaffDetail {
  id: string;
  jobTitle: string | null;
  employmentType: "FULL_TIME" | "PART_TIME" | "CONTRACTOR";
  status: "ACTIVE" | "ON_LEAVE" | "TERMINATED";
  hireDate: Date | string | null;
  bio: string | null;
  calendarColor: string | null;
}

function toDateInputValue(date: Date | string | null): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}

export function ProfileTab({ staff, canUpdate }: { staff: StaffDetail; canUpdate: boolean }) {
  const utils = api.useUtils();
  const form = useForm({
    resolver: zodResolver(updateStaffSchema),
    defaultValues: {
      staffId: staff.id,
      jobTitle: "",
      employmentType: "FULL_TIME" as const,
      status: "ACTIVE" as const,
    },
  });

  useEffect(() => {
    form.reset({
      staffId: staff.id,
      jobTitle: staff.jobTitle ?? "",
      employmentType: staff.employmentType,
      status: staff.status,
      hireDate: toDateInputValue(staff.hireDate) || undefined,
      bio: staff.bio ?? "",
      calendarColor: staff.calendarColor ?? "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff]);

  const update = api.staff.update.useMutation({
    onSuccess: () => utils.staff.get.invalidate({ staffId: staff.id }),
  });
  const terminate = api.staff.delete.useMutation({
    onSuccess: async () => {
      await utils.staff.get.invalidate({ staffId: staff.id });
      await utils.staff.list.invalidate();
    },
  });

  return (
    <Card className="mt-3 max-w-lg">
      <form onSubmit={form.handleSubmit((values) => update.mutate(values))}>
        <CardContent className="flex flex-col gap-4 pt-4">
          <FormField
            id="staff-job-title"
            label="Job title"
            error={form.formState.errors.jobTitle?.message}
          >
            <Input id="staff-job-title" disabled={!canUpdate} {...form.register("jobTitle")} />
          </FormField>
          <FormField id="staff-status" label="Status">
            <Select
              value={form.watch("status")}
              disabled={!canUpdate}
              onValueChange={(v) =>
                form.setValue("status", v as "ACTIVE" | "ON_LEAVE" | "TERMINATED")
              }
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="ON_LEAVE">On leave</SelectItem>
                <SelectItem value="TERMINATED">Terminated</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="staff-employment-type" label="Employment type">
            <Select
              value={form.watch("employmentType")}
              disabled={!canUpdate}
              onValueChange={(v) =>
                form.setValue("employmentType", v as "FULL_TIME" | "PART_TIME" | "CONTRACTOR")
              }
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FULL_TIME">Full time</SelectItem>
                <SelectItem value="PART_TIME">Part time</SelectItem>
                <SelectItem value="CONTRACTOR">Contractor</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="staff-hire-date"
            label="Hire date"
            error={form.formState.errors.hireDate?.message}
          >
            <Input
              id="staff-hire-date"
              type="date"
              disabled={!canUpdate}
              {...form.register("hireDate")}
            />
          </FormField>
          <FormField id="staff-bio" label="Bio" error={form.formState.errors.bio?.message}>
            <Textarea id="staff-bio" rows={3} disabled={!canUpdate} {...form.register("bio")} />
          </FormField>
          <FormField
            id="staff-color"
            label="Calendar color"
            error={form.formState.errors.calendarColor?.message}
          >
            <Input
              id="staff-color"
              placeholder="#0EA5A4"
              disabled={!canUpdate}
              {...form.register("calendarColor")}
            />
          </FormField>
          {update.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        {canUpdate && (
          <CardFooter className="justify-between">
            <AlertDialog>
              <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
                Terminate
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Terminate this staff profile?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Their pay, attendance, and review history is kept — this marks them inactive, it
                    doesn&apos;t delete anything.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    disabled={terminate.isPending}
                    onClick={() => terminate.mutate({ staffId: staff.id })}
                  >
                    {terminate.isPending ? "Terminating…" : "Terminate"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </CardFooter>
        )}
      </form>
    </Card>
  );
}
