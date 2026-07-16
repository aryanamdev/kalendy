"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, MapPin, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { MoreHorizontal } from "lucide-react";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { CreateLocationDialog } from "./create-location-dialog";

export default function LocationsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const locations = api.locations.list.useQuery();
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const canCreate = org.data?.permissions.includes("locations:create") ?? false;
  const canUpdate = org.data?.permissions.includes("locations:update") ?? false;
  const canDelete = org.data?.permissions.includes("locations:delete") ?? false;

  const setPrimary = api.locations.setPrimary.useMutation({
    onSuccess: () => utils.locations.list.invalidate(),
  });
  const deleteLocation = api.locations.delete.useMutation({
    onSuccess: () => {
      utils.locations.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Locations"
        description="Where your business operates from."
        action={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              Add location
            </Button>
          ) : undefined
        }
      />

      {locations.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : locations.data?.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="Add your first location"
          description="Locations hold their own address, working hours, holidays, and resources."
          action={
            canCreate ? (
              <Button onClick={() => setCreateOpen(true)}>Add location</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {locations.data?.map((location) => (
            <Card key={location.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="text-muted-foreground size-4" />
                    <CardTitle>
                      <Link href={`/locations/${location.id}`} className="hover:underline">
                        {location.name}
                      </Link>
                    </CardTitle>
                  </div>
                  {(canUpdate || canDelete) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                        <MoreHorizontal className="size-3.5" />
                        <span className="sr-only">Location actions</span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem render={<Link href={`/locations/${location.id}`} />}>
                          View details
                        </DropdownMenuItem>
                        {canUpdate && !location.isPrimary && (
                          <DropdownMenuItem
                            onClick={() => setPrimary.mutate({ locationId: location.id })}
                          >
                            Set as primary
                          </DropdownMenuItem>
                        )}
                        {canDelete && (
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={location.isPrimary}
                            onClick={() => setDeleteTarget(location.id)}
                          >
                            Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                <CardDescription className="flex flex-wrap items-center gap-1.5">
                  {location.isPrimary && (
                    <Badge variant="secondary" className="gap-1">
                      <Star className="size-3" /> Primary
                    </Badge>
                  )}
                  <Badge variant={location.status === "ACTIVE" ? "outline" : "secondary"}>
                    {location.status === "ACTIVE" ? "Active" : "Inactive"}
                  </Badge>
                </CardDescription>
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                {location.address1 ? (
                  <p>
                    {location.address1}
                    {location.city ? `, ${location.city}` : ""}
                    {location.state ? `, ${location.state}` : ""}
                  </p>
                ) : (
                  <p>No address on file.</p>
                )}
                <p className="mt-1">{location.timezone}</p>
                <p className="mt-2">
                  {location._count.rooms} room{location._count.rooms === 1 ? "" : "s"} ·{" "}
                  {location._count.chairs} chair{location._count.chairs === 1 ? "" : "s"} ·{" "}
                  {location._count.equipment} equipment
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CreateLocationDialog open={createOpen} onOpenChange={setCreateOpen} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this location?</AlertDialogTitle>
            <AlertDialogDescription>
              Its rooms, chairs, and equipment will be retired too. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteLocation.error && (
            <p className="text-destructive text-sm">{getErrorMessage(deleteLocation.error)}</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteLocation.isPending}
              onClick={() => deleteTarget && deleteLocation.mutate({ locationId: deleteTarget })}
            >
              {deleteLocation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
