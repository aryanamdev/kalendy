"use client";

import { useState } from "react";
import { Plus, Trash2, DollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface PriceOption {
  id: string;
  label: string;
  durationMinutes: number;
  priceMinor: number;
}

export function PricingTab({
  serviceId,
  priceOptions,
  canUpdate,
}: {
  serviceId: string;
  priceOptions: PriceOption[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [price, setPrice] = useState(0);

  const add = api.services.addPriceOption.useMutation({
    onSuccess: async () => {
      await utils.services.get.invalidate({ serviceId });
      setOpen(false);
      setLabel("");
    },
  });
  const remove = api.services.removePriceOption.useMutation({
    onSuccess: () => utils.services.get.invalidate({ serviceId }),
  });

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        <CardDescription>
          Extra duration/price variants a staff member can pick at booking time — the service&apos;s
          own duration and price are always the default option.
        </CardDescription>
        {priceOptions.length === 0 ? (
          <EmptyState icon={DollarSign} title="No additional price options" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {priceOptions.map((option) => (
              <li key={option.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {option.label} — {option.durationMinutes} min — $
                  {(option.priceMinor / 100).toFixed(2)}
                </span>
                {canUpdate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate({ priceOptionId: option.id })}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove price option</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canUpdate && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Add price option
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a price option</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ serviceId, label, durationMinutes, price });
            }}
          >
            <FormField id="price-option-label" label="Label">
              <Input
                id="price-option-label"
                placeholder="Express"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="price-option-duration" label="Duration (minutes)">
                <Input
                  id="price-option-duration"
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  required
                />
              </FormField>
              <FormField id="price-option-price" label="Price">
                <Input
                  id="price-option-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  required
                />
              </FormField>
            </div>
            {add.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={add.isPending}>
                {add.isPending ? "Adding…" : "Add option"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
