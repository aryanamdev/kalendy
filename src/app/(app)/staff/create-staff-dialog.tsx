"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { createStaffSchema } from "@/features/staff/schemas";

export function CreateStaffDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const members = api.members.list.useQuery({ limit: 100 });
  const staff = api.staff.list.useQuery();
  const [memberId, setMemberId] = useState("");

  const form = useForm({
    resolver: zodResolver(createStaffSchema),
    defaultValues: { memberId: "", jobTitle: "", employmentType: "FULL_TIME" as const },
  });

  const create = api.staff.create.useMutation({
    onSuccess: async () => {
      await utils.staff.list.invalidate();
      form.reset();
      setMemberId("");
      onOpenChange(false);
    },
  });

  const availableMembers = useMemo(() => {
    const staffedMemberIds = new Set((staff.data ?? []).map((s) => s.memberId));
    return (members.data?.members ?? []).filter((m) => !staffedMemberIds.has(m.id));
  }, [members.data, staff.data]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          form.reset();
          setMemberId("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add a staff profile</DialogTitle>
          <DialogDescription>
            Turn an existing team member into staff — skills, schedule, and pay all live here.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((values) => create.mutate(values))}
        >
          <FormField id="staff-member" label="Team member">
            <Select
              value={memberId}
              onValueChange={(v) => {
                setMemberId(v as string);
                form.setValue("memberId", v as string);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a member" />
              </SelectTrigger>
              <SelectContent>
                {availableMembers.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.user.name} ({m.user.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField
            id="staff-title"
            label="Job title"
            error={form.formState.errors.jobTitle?.message}
          >
            <Input id="staff-title" {...form.register("jobTitle")} />
          </FormField>
          <FormField id="staff-employment" label="Employment type">
            <Select
              value={form.watch("employmentType")}
              onValueChange={(v) =>
                form.setValue("employmentType", v as "FULL_TIME" | "PART_TIME" | "CONTRACTOR")
              }
            >
              <SelectTrigger className="w-full">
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
            <Input id="staff-hire-date" type="date" {...form.register("hireDate")} />
          </FormField>
          {create.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={create.isPending || !memberId}>
              {create.isPending ? "Adding…" : "Add staff"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
