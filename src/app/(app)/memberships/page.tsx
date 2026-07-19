"use client";

import { useState } from "react";
import { Plus, Trash2, IdCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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

interface DraftBenefit {
  serviceId: string;
  creditsPerPeriod: number;
}

export default function MembershipsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const plans = api.memberships.list.useQuery();
  const services = api.services.list.useQuery();
  const canManage = org.data?.permissions.includes("memberships:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState(0);
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [discountPercent, setDiscountPercent] = useState(0);
  const [benefits, setBenefits] = useState<DraftBenefit[]>([]);
  const [pendingServiceId, setPendingServiceId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.memberships.create.useMutation({
    onSuccess: async () => {
      await utils.memberships.list.invalidate();
      setDialogOpen(false);
      setName("");
      setDescription("");
      setPrice(0);
      setDiscountPercent(0);
      setBenefits([]);
    },
  });
  const deletePlan = api.memberships.delete.useMutation({
    onSuccess: () => {
      utils.memberships.list.invalidate();
      setDeleteTarget(null);
    },
  });

  const serviceById = new Map((services.data ?? []).map((s) => [s.id, s]));
  const availableServices = (services.data ?? []).filter(
    (s) => !benefits.some((b) => b.serviceId === s.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Memberships"
        description="Recurring plans with included services and a member discount."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add plan
            </Button>
          ) : undefined
        }
      />

      {plans.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : plans.data?.length === 0 ? (
        <EmptyState
          icon={IdCard}
          title="No membership plans yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>Add plan</Button> : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plans.data?.map((plan) => (
            <Card key={plan.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{plan.name}</CardTitle>
                  <Badge variant={plan.status === "ACTIVE" ? "outline" : "secondary"}>
                    {plan.status === "ACTIVE" ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <CardDescription>
                  ${(plan.priceMinor / 100).toFixed(2)} /{" "}
                  {plan.billingCycle === "MONTHLY" ? "mo" : "yr"}
                  {plan.discountBps > 0 && ` · ${(plan.discountBps / 100).toFixed(0)}% off`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <ul className="text-muted-foreground text-sm">
                  {plan.benefits.map((b) => (
                    <li key={b.id}>
                      {b.creditsPerPeriod}× {b.service.name} / period
                    </li>
                  ))}
                </ul>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive w-fit"
                    onClick={() => setDeleteTarget(plan.id)}
                  >
                    Delete
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a membership plan</DialogTitle>
          </DialogHeader>
          <form
            className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                name,
                description: description || undefined,
                price,
                billingCycle,
                discountPercent,
                benefits,
              });
            }}
          >
            <FormField id="plan-name" label="Name">
              <Input
                id="plan-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="plan-description" label="Description (optional)">
              <Textarea
                id="plan-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="plan-price" label="Price">
                <Input
                  id="plan-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  required
                />
              </FormField>
              <FormField id="plan-cycle" label="Billing cycle">
                <Select
                  value={billingCycle}
                  onValueChange={(v) => setBillingCycle(v as "MONTHLY" | "YEARLY")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                    <SelectItem value="YEARLY">Yearly</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            </div>
            <FormField id="plan-discount" label="Discount on other services (%)">
              <Input
                id="plan-discount"
                type="number"
                min={0}
                max={100}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
              />
            </FormField>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Included services (per billing period)</span>
              {benefits.map((b) => (
                <div key={b.serviceId} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {b.creditsPerPeriod}× {serviceById.get(b.serviceId)?.name}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      setBenefits((prev) => prev.filter((i) => i.serviceId !== b.serviceId))
                    }
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove</span>
                  </Button>
                </div>
              ))}
              <div className="flex items-end gap-2">
                <Select
                  value={pendingServiceId}
                  onValueChange={(v) => setPendingServiceId(v as string)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Add a service (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableServices.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  disabled={!pendingServiceId}
                  onClick={() => {
                    setBenefits((prev) => [
                      ...prev,
                      { serviceId: pendingServiceId, creditsPerPeriod: 1 },
                    ]);
                    setPendingServiceId("");
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add plan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this membership plan?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletePlan.isPending}
              onClick={() => deleteTarget && deletePlan.mutate({ membershipPlanId: deleteTarget })}
            >
              {deletePlan.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
