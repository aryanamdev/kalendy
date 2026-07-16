"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { inviteMemberSchema } from "@/features/members/schemas";

export function InviteDialog() {
  const [open, setOpen] = useState(false);
  const utils = api.useUtils();
  const roles = api.roles.list.useQuery();
  const form = useForm({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", roleId: "" },
  });

  const invite = api.members.invite.useMutation({
    onSuccess: async () => {
      await utils.members.list.invalidate();
      form.reset();
      setOpen(false);
    },
  });

  const assignableRoles = roles.data?.filter((r) => !r.isOwnerRole) ?? [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <UserPlus className="size-3.5" />
        Invite
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a team member</DialogTitle>
          <DialogDescription>They&apos;ll get an email with a link to join.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((values) => invite.mutate(values))}
        >
          <FormField id="invite-email" label="Email" error={form.formState.errors.email?.message}>
            <Input id="invite-email" type="email" {...form.register("email")} />
          </FormField>
          <FormField id="invite-role" label="Role" error={form.formState.errors.roleId?.message}>
            <Select
              value={form.watch("roleId")}
              onValueChange={(v) => form.setValue("roleId", v as string)}
            >
              <SelectTrigger id="invite-role" className="w-full">
                <SelectValue placeholder="Choose a role" />
              </SelectTrigger>
              <SelectContent>
                {assignableRoles.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {invite.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(invite.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={invite.isPending}>
              {invite.isPending ? "Sending…" : "Send invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
