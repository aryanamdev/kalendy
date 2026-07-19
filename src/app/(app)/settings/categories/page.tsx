"use client";

import { useState } from "react";
import { Plus, Tags } from "lucide-react";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function CategoriesSettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const categories = api.categories.list.useQuery();
  const canManage = org.data?.permissions.includes("categories:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.categories.create.useMutation({
    onSuccess: async () => {
      await utils.categories.list.invalidate();
      setDialogOpen(false);
      setName("");
    },
  });
  const deleteCategory = api.categories.delete.useMutation({
    onSuccess: () => {
      utils.categories.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Categories"
        description="Group your services for easier browsing."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add category
            </Button>
          ) : undefined
        }
      />

      {categories.isLoading ? (
        <Skeleton className="h-40 w-full max-w-lg" />
      ) : categories.data?.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="Add your first category"
          action={
            canManage ? (
              <Button onClick={() => setDialogOpen(true)}>Add category</Button>
            ) : undefined
          }
        />
      ) : (
        <Table className="max-w-lg">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Services</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.data?.map((category) => (
              <TableRow key={category.id}>
                <TableCell className="flex items-center gap-1.5">
                  {category.name}
                  {!category.isActive && <Badge variant="secondary">Inactive</Badge>}
                </TableCell>
                <TableCell>{category._count.services}</TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(category.id)}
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
            <DialogTitle>Add a category</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, sortOrder: categories.data?.length ?? 0 });
            }}
          >
            <FormField id="category-name" label="Name">
              <Input
                id="category-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add category"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this category?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteCategory.error && (
            <p className="text-destructive text-sm">{getErrorMessage(deleteCategory.error)}</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteCategory.isPending}
              onClick={() => deleteTarget && deleteCategory.mutate({ categoryId: deleteTarget })}
            >
              {deleteCategory.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
