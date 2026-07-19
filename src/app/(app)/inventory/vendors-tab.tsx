"use client";

import { useState } from "react";
import { Plus, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export function VendorsTab() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const vendors = api.vendors.list.useQuery();
  const canManage = org.data?.permissions.includes("inventory:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.vendors.create.useMutation({
    onSuccess: async () => {
      await utils.vendors.list.invalidate();
      setDialogOpen(false);
      setName("");
      setContactName("");
      setEmail("");
      setPhone("");
    },
  });
  const deleteVendor = api.vendors.delete.useMutation({
    onSuccess: () => {
      utils.vendors.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-4 pt-4">
      {canManage && (
        <div>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-3.5" />
            Add vendor
          </Button>
        </div>
      )}

      {vendors.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : vendors.data?.length === 0 ? (
        <EmptyState icon={Truck} title="No vendors yet" />
      ) : (
        <Table className="max-w-2xl">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Status</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {vendors.data?.map((vendor) => (
              <TableRow key={vendor.id}>
                <TableCell>{vendor.name}</TableCell>
                <TableCell>{vendor.contactName ?? vendor.email ?? vendor.phone ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={vendor.status === "ACTIVE" ? "outline" : "secondary"}>
                    {vendor.status}
                  </Badge>
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(vendor.id)}
                    >
                      Delete
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a vendor</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                name,
                contactName: contactName || undefined,
                email: email || undefined,
                phone: phone || undefined,
              });
            }}
          >
            <FormField id="vendor-name" label="Name">
              <Input
                id="vendor-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="vendor-contact" label="Contact name (optional)">
              <Input
                id="vendor-contact"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </FormField>
            <FormField id="vendor-email" label="Email (optional)">
              <Input
                id="vendor-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
            <FormField id="vendor-phone" label="Phone (optional)">
              <Input id="vendor-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add vendor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this vendor?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteVendor.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(deleteVendor.error)}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteVendor.isPending}
              onClick={() => deleteTarget && deleteVendor.mutate({ vendorId: deleteTarget })}
            >
              {deleteVendor.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
