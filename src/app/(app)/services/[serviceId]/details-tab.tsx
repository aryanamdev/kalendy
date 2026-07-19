"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateServiceSchema } from "@/features/services/schemas";

interface ServiceDetail {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceMinor: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  requiresRoom: boolean;
  status: "ACTIVE" | "INACTIVE";
}

export function DetailsTab({ service, canUpdate }: { service: ServiceDetail; canUpdate: boolean }) {
  const utils = api.useUtils();
  const form = useForm({
    resolver: zodResolver(updateServiceSchema),
    defaultValues: {
      serviceId: service.id,
      name: "",
      durationMinutes: 30,
      price: 0,
      status: "ACTIVE" as const,
      requiresRoom: false,
    },
  });

  useEffect(() => {
    form.reset({
      serviceId: service.id,
      name: service.name,
      description: service.description ?? "",
      durationMinutes: service.durationMinutes,
      price: service.priceMinor / 100,
      bufferBeforeMinutes: service.bufferBeforeMinutes,
      bufferAfterMinutes: service.bufferAfterMinutes,
      requiresRoom: service.requiresRoom,
      status: service.status,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);

  const update = api.services.update.useMutation({
    onSuccess: () => utils.services.get.invalidate({ serviceId: service.id }),
  });
  const retire = api.services.delete.useMutation({
    onSuccess: async () => {
      await utils.services.get.invalidate({ serviceId: service.id });
      await utils.services.list.invalidate();
    },
  });

  return (
    <Card className="mt-3 max-w-lg">
      <form onSubmit={form.handleSubmit((values) => update.mutate(values))}>
        <CardContent className="flex flex-col gap-4 pt-4">
          <FormField id="svc-name" label="Name" error={form.formState.errors.name?.message}>
            <Input id="svc-name" disabled={!canUpdate} {...form.register("name")} />
          </FormField>
          <FormField id="svc-description" label="Description">
            <Textarea
              id="svc-description"
              rows={3}
              disabled={!canUpdate}
              {...form.register("description")}
            />
          </FormField>
          <FormField id="svc-status" label="Status">
            <Select
              value={form.watch("status")}
              disabled={!canUpdate}
              onValueChange={(v) => form.setValue("status", v as "ACTIVE" | "INACTIVE")}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="INACTIVE">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="svc-duration" label="Duration (minutes)">
              <Input
                id="svc-duration"
                type="number"
                min={1}
                disabled={!canUpdate}
                {...form.register("durationMinutes", { valueAsNumber: true })}
              />
            </FormField>
            <FormField id="svc-price" label="Price">
              <Input
                id="svc-price"
                type="number"
                min={0}
                step="0.01"
                disabled={!canUpdate}
                {...form.register("price", { valueAsNumber: true })}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="svc-buffer-before" label="Buffer before (minutes)">
              <Input
                id="svc-buffer-before"
                type="number"
                min={0}
                disabled={!canUpdate}
                {...form.register("bufferBeforeMinutes", { valueAsNumber: true })}
              />
            </FormField>
            <FormField id="svc-buffer-after" label="Buffer after (minutes)">
              <Input
                id="svc-buffer-after"
                type="number"
                min={0}
                disabled={!canUpdate}
                {...form.register("bufferAfterMinutes", { valueAsNumber: true })}
              />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              disabled={!canUpdate}
              checked={form.watch("requiresRoom")}
              onCheckedChange={(c) => form.setValue("requiresRoom", c === true)}
            />
            <Label>Requires a room</Label>
          </label>
          {update.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        {canUpdate && (
          <CardFooter className="justify-between">
            <AlertDialog>
              <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
                Retire
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Retire this service?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It becomes inactive — packages and memberships referencing it are kept.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    disabled={retire.isPending}
                    onClick={() => retire.mutate({ serviceId: service.id })}
                  >
                    {retire.isPending ? "Retiring…" : "Retire"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </CardFooter>
        )}
      </form>
    </Card>
  );
}
