"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const CATEGORIES = [...new Set(PERMISSIONS.map((p) => p.category))];

interface RoleWithPermissions {
  id: string;
  name: string;
  isSystem: boolean;
  isOwnerRole: boolean;
  permissions: { permission: { key: string } }[];
}

export function RoleEditorDialog({
  role,
  open,
  onOpenChange,
}: {
  role: RoleWithPermissions | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<PermissionKey>>(new Set());

  useEffect(() => {
    if (role) {
      setName(role.name);
      setSelected(new Set(role.permissions.map((p) => p.permission.key as PermissionKey)));
    } else {
      setName("");
      setSelected(new Set());
    }
  }, [role, open]);

  const createRole = api.roles.create.useMutation({
    onSuccess: async () => {
      await utils.roles.list.invalidate();
      onOpenChange(false);
    },
  });
  const updateRole = api.roles.update.useMutation({
    onSuccess: async () => {
      await utils.roles.list.invalidate();
      onOpenChange(false);
    },
  });

  const mutation = role ? updateRole : createRole;
  const isSystem = role?.isSystem ?? false;

  function toggle(key: PermissionKey) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function submit() {
    const permissionKeys = [...selected];
    if (role) {
      updateRole.mutate({
        roleId: role.id,
        name: isSystem ? undefined : name,
        permissionKeys,
      });
    } else {
      createRole.mutate({ name, permissionKeys });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{role ? `Edit ${role.name}` : "Create a role"}</DialogTitle>
          <DialogDescription>Choose exactly what this role can do.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-name">Name</Label>
            <Input
              id="role-name"
              value={name}
              disabled={isSystem}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-4">
            {CATEGORIES.map((category) => (
              <div key={category} className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs font-medium">{category}</p>
                {PERMISSIONS.filter((p) => p.category === category).map((p) => (
                  <label key={p.key} className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={selected.has(p.key)}
                      onCheckedChange={() => toggle(p.key)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium">{p.key}</span>
                      <span className="text-muted-foreground block text-xs">{p.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          {mutation.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(mutation.error)}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button disabled={mutation.isPending || !name} onClick={submit}>
            {mutation.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
