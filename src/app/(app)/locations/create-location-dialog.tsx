"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { createLocationSchema } from "@/features/locations/schemas";
import { LocationFormFields } from "./location-form-fields";

export function CreateLocationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const form = useForm({
    resolver: zodResolver(createLocationSchema),
    defaultValues: { name: "", timezone: "", address1: "", city: "", country: "" },
  });

  const create = api.locations.create.useMutation({
    onSuccess: async () => {
      await utils.locations.list.invalidate();
      form.reset();
      onOpenChange(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) form.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a location</DialogTitle>
          <DialogDescription>
            Every location gets a default Mon–Fri, 9–5 schedule you can edit after.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto"
          onSubmit={form.handleSubmit((values) => create.mutate(values))}
        >
          <LocationFormFields form={form} disabled={create.isPending} />
          {create.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Adding…" : "Add location"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
