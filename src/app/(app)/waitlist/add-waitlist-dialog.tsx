"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const ANY_STAFF = "__any__";

export function AddWaitlistDialog({
  open,
  onOpenChange,
  locationId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locationId: string;
}) {
  const utils = api.useUtils();
  const customers = api.customers.list.useQuery({}, { enabled: open });
  const services = api.services.list.useQuery(undefined, { enabled: open });
  const staff = api.staff.list.useQuery(undefined, { enabled: open });

  const [customerId, setCustomerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState(ANY_STAFF);

  const add = api.waitlist.add.useMutation({
    onSuccess: async () => {
      await utils.waitlist.list.invalidate();
      setCustomerId("");
      setServiceId("");
      setStaffId(ANY_STAFF);
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add to waitlist</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormField id="wl-customer" label="Customer">
            <Select value={customerId} onValueChange={(v) => setCustomerId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a customer" />
              </SelectTrigger>
              <SelectContent>
                {customers.data?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="wl-service" label="Service">
            <Select value={serviceId} onValueChange={(v) => setServiceId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select a service" />
              </SelectTrigger>
              <SelectContent>
                {services.data?.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField id="wl-staff" label="Preferred staff (optional)">
            <Select value={staffId} onValueChange={(v) => setStaffId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY_STAFF}>Any qualified staff</SelectItem>
                {staff.data?.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.member.user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {add.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button
            disabled={!customerId || !serviceId || add.isPending}
            onClick={() =>
              add.mutate({
                locationId,
                customerId,
                serviceId,
                staffId: staffId === ANY_STAFF ? undefined : staffId,
              })
            }
          >
            {add.isPending ? "Adding…" : "Add to waitlist"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
