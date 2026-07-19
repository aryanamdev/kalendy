"use client";

import { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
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
import { PageHeader } from "@/components/layout/page-header";
import { RoleEditorDialog } from "./role-editor-dialog";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function RolesPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const roles = api.roles.list.useQuery();
  const [editing, setEditing] = useState<NonNullable<typeof roles.data>[number] | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const deleteRole = api.roles.delete.useMutation({
    onSuccess: async () => {
      await utils.roles.list.invalidate();
      setDeleteTarget(null);
    },
  });

  const canManage = org.data?.permissions.includes("roles:create") ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Roles & Permissions"
        description="Control exactly what each role can see and do."
        action={
          canManage ? (
            <Button
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="size-3.5" />
              New role
            </Button>
          ) : undefined
        }
      />

      {roles.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {roles.data?.map((role) => (
            <Card key={role.id}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="text-muted-foreground size-4" />
                  <CardTitle>{role.name}</CardTitle>
                  {role.isSystem && <Badge variant="secondary">Built-in</Badge>}
                </div>
                <CardDescription>
                  {role._count.members} member{role._count.members === 1 ? "" : "s"} ·{" "}
                  {role.permissions.length} permission{role.permissions.length === 1 ? "" : "s"}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex gap-2">
                {canManage && !role.isOwnerRole && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditing(role);
                      setDialogOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                )}
                {canManage && !role.isSystem && (
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={role._count.members > 0}
                    title={role._count.members > 0 ? "Reassign members before deleting" : undefined}
                    onClick={() => setDeleteTarget(role.id)}
                  >
                    Delete
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <RoleEditorDialog role={editing} open={dialogOpen} onOpenChange={setDialogOpen} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this role?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteRole.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(deleteRole.error)}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteRole.isPending}
              onClick={() => deleteTarget && deleteRole.mutate({ roleId: deleteTarget })}
            >
              {deleteRole.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
