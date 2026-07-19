"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface Member {
  id: string;
  roleId: string;
  role: { name: string; isOwnerRole: boolean };
  user: { name: string };
}

export function MemberActions({
  member,
  isCurrentUserOwner,
}: {
  member: Member;
  isCurrentUserOwner: boolean;
}) {
  const utils = api.useUtils();
  const roles = api.roles.list.useQuery();
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState(member.roleId);

  const updateRole = api.members.updateRole.useMutation({
    onSuccess: async () => {
      await utils.members.list.invalidate();
      setRoleDialogOpen(false);
    },
  });
  const remove = api.members.remove.useMutation({
    onSuccess: async () => {
      await utils.members.list.invalidate();
      setRemoveOpen(false);
    },
  });
  const transferOwnership = api.members.transferOwnership.useMutation({
    onSuccess: async () => {
      await utils.members.list.invalidate();
      await utils.organizations.get.invalidate();
      setTransferOpen(false);
    },
  });

  if (member.role.isOwnerRole) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
          <MoreHorizontal className="size-3.5" />
          <span className="sr-only">Member actions</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setRoleDialogOpen(true)}>Change role</DropdownMenuItem>
          {isCurrentUserOwner && (
            <DropdownMenuItem onClick={() => setTransferOpen(true)}>
              Transfer ownership
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => setRemoveOpen(true)}>
            Remove from organization
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change {member.user.name}&apos;s role</DialogTitle>
          </DialogHeader>
          <Select value={selectedRoleId} onValueChange={(v) => setSelectedRoleId(v as string)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.data
                ?.filter((r) => !r.isOwnerRole)
                .map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {updateRole.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(updateRole.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              disabled={updateRole.isPending}
              onClick={() => updateRole.mutate({ memberId: member.id, roleId: selectedRoleId })}
            >
              {updateRole.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {member.user.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They&apos;ll immediately lose access to this organization.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {remove.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(remove.error)}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ memberId: member.id })}
            >
              {remove.isPending ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={transferOpen} onOpenChange={setTransferOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Transfer ownership to {member.user.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ll become an Admin. This can only be undone by {member.user.name}{" "}
              transferring it back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {transferOwnership.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(transferOwnership.error)}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={transferOwnership.isPending}
              onClick={() => transferOwnership.mutate({ memberId: member.id })}
            >
              {transferOwnership.isPending ? "Transferring…" : "Transfer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
