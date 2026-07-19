"use client";

import { useState } from "react";
import { Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { InviteDialog } from "./invite-dialog";
import { MemberActions } from "./member-actions";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function TeamPage() {
  const [search, setSearch] = useState("");
  const utils = api.useUtils();
  const me = api.auth.me.useQuery();
  const org = api.organizations.get.useQuery();
  const list = api.members.list.useQuery({ search: search || undefined, limit: 50 });
  const revokeInvite = api.members.revokeInvite.useMutation({
    onSuccess: () => utils.members.list.invalidate(),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const canInvite = org.data?.permissions.includes("members:invite") ?? false;
  const isOwner = org.data?.role.isOwnerRole ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Team"
        description="Everyone with access to this organization."
        action={canInvite ? <InviteDialog /> : undefined}
      />

      <div className="relative max-w-xs">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
        <Input
          placeholder="Search by name or email"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {list.isLoading ? (
        <div className="flex flex-col gap-2">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : list.data?.members.length === 0 && list.data.invites.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Invite your first team member"
          description="Bring your staff into Appointment OS so they can start using the platform."
          action={canInvite ? <InviteDialog /> : undefined}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data?.members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex flex-col">
                    <span className="font-medium">{member.user.name}</span>
                    <span className="text-muted-foreground text-xs">{member.user.email}</span>
                  </div>
                </TableCell>
                <TableCell>{member.role.name}</TableCell>
                <TableCell>
                  <Badge variant={member.status === "ACTIVE" ? "outline" : "secondary"}>
                    {member.status === "ACTIVE" ? "Active" : "Suspended"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {member.userId !== me.data?.id && (
                    <MemberActions member={member} isCurrentUserOwner={isOwner} />
                  )}
                </TableCell>
              </TableRow>
            ))}
            {list.data?.invites.map((invite) => (
              <TableRow key={invite.id}>
                <TableCell>
                  <div className="flex flex-col">
                    <span className="font-medium">{invite.email}</span>
                    <span className="text-muted-foreground text-xs">Invited</span>
                  </div>
                </TableCell>
                <TableCell>{invite.role.name}</TableCell>
                <TableCell>
                  <Badge variant="secondary">Pending</Badge>
                </TableCell>
                <TableCell className="text-right">
                  {canInvite && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokeInvite.isPending}
                      onClick={() => revokeInvite.mutate({ inviteId: invite.id })}
                    >
                      Revoke
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
