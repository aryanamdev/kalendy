"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateCustomerSchema } from "@/features/customers/schemas";

interface CustomerDetail {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: Date | string | null;
  gender: string | null;
  addressLine1: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  tags: string[];
  status: "ACTIVE" | "ARCHIVED";
  loyaltyPoints: number;
  walletBalanceMinor: number;
  aiSummary: string | null;
}

function toDateInputValue(date: Date | string | null): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}

export function OverviewTab({
  customer,
  canUpdate,
  canDelete,
  canManageLoyalty,
  canManageWallet,
  canGenerateAiSummary,
}: {
  customer: CustomerDetail;
  canUpdate: boolean;
  canDelete: boolean;
  canManageLoyalty: boolean;
  canManageWallet: boolean;
  canGenerateAiSummary: boolean;
}) {
  const utils = api.useUtils();
  const [loyaltyOpen, setLoyaltyOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);

  const generateSummary = api.ai.generateCustomerSummary.useMutation({
    onSuccess: () => utils.customers.get.invalidate({ customerId: customer.id }),
  });

  const form = useForm({
    resolver: zodResolver(updateCustomerSchema),
    defaultValues: { customerId: customer.id, name: "", tags: [] },
  });

  useEffect(() => {
    form.reset({
      customerId: customer.id,
      name: customer.name,
      email: customer.email ?? "",
      phone: customer.phone ?? "",
      dateOfBirth: toDateInputValue(customer.dateOfBirth) || undefined,
      gender: customer.gender ?? "",
      addressLine1: customer.addressLine1 ?? "",
      city: customer.city ?? "",
      state: customer.state ?? "",
      postalCode: customer.postalCode ?? "",
      tags: customer.tags,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer]);

  const update = api.customers.update.useMutation({
    onSuccess: () => utils.customers.get.invalidate({ customerId: customer.id }),
  });
  const archive = api.customers.archive.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId: customer.id });
      await utils.customers.list.invalidate();
    },
  });

  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Balances</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-8">
          <div>
            <p className="text-muted-foreground text-xs">Loyalty points</p>
            <p className="text-2xl font-semibold">{customer.loyaltyPoints}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Wallet balance</p>
            <p className="text-2xl font-semibold">
              ${(customer.walletBalanceMinor / 100).toFixed(2)}
            </p>
          </div>
          <div className="ml-auto flex gap-2">
            {canManageLoyalty && (
              <Button variant="outline" size="sm" onClick={() => setLoyaltyOpen(true)}>
                Adjust points
              </Button>
            )}
            {canManageWallet && (
              <Button variant="outline" size="sm" onClick={() => setWalletOpen(true)}>
                Adjust wallet
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {(canGenerateAiSummary || customer.aiSummary) && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>AI summary</CardTitle>
              {canGenerateAiSummary && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={generateSummary.isPending}
                  onClick={() => generateSummary.mutate({ customerId: customer.id })}
                >
                  <Sparkles className="size-3.5" />
                  {generateSummary.isPending
                    ? "Thinking…"
                    : customer.aiSummary
                      ? "Regenerate"
                      : "Generate"}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {generateSummary.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(generateSummary.error)}</AlertDescription>
              </Alert>
            )}
            {customer.aiSummary ? (
              <p className="text-sm whitespace-pre-wrap">{customer.aiSummary}</p>
            ) : (
              <p className="text-muted-foreground text-sm">No summary generated yet.</p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <form onSubmit={form.handleSubmit((values) => update.mutate(values))}>
          <CardContent className="flex flex-col gap-4 pt-4">
            <FormField id="c-name" label="Name" error={form.formState.errors.name?.message}>
              <Input id="c-name" disabled={!canUpdate} {...form.register("name")} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="c-email" label="Email" error={form.formState.errors.email?.message}>
                <Input id="c-email" disabled={!canUpdate} {...form.register("email")} />
              </FormField>
              <FormField id="c-phone" label="Phone">
                <Input id="c-phone" disabled={!canUpdate} {...form.register("phone")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                id="c-dob"
                label="Date of birth"
                error={form.formState.errors.dateOfBirth?.message}
              >
                <Input
                  id="c-dob"
                  type="date"
                  disabled={!canUpdate}
                  {...form.register("dateOfBirth")}
                />
              </FormField>
              <FormField id="c-gender" label="Gender">
                <Input id="c-gender" disabled={!canUpdate} {...form.register("gender")} />
              </FormField>
            </div>
            <FormField id="c-address" label="Address">
              <Input id="c-address" disabled={!canUpdate} {...form.register("addressLine1")} />
            </FormField>
            <div className="grid grid-cols-3 gap-4">
              <FormField id="c-city" label="City">
                <Input id="c-city" disabled={!canUpdate} {...form.register("city")} />
              </FormField>
              <FormField id="c-state" label="State">
                <Input id="c-state" disabled={!canUpdate} {...form.register("state")} />
              </FormField>
              <FormField id="c-postal" label="Postal code">
                <Input id="c-postal" disabled={!canUpdate} {...form.register("postalCode")} />
              </FormField>
            </div>
            {update.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(update.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          {canUpdate && (
            <CardFooter className="justify-between">
              {canDelete && customer.status === "ACTIVE" && (
                <AlertDialog>
                  <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
                    Archive
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Archive this customer?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Their history is kept — this only hides them from active lists.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        disabled={archive.isPending}
                        onClick={() => archive.mutate({ customerId: customer.id })}
                      >
                        {archive.isPending ? "Archiving…" : "Archive"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
              <Button type="submit" disabled={update.isPending} className="ml-auto">
                {update.isPending ? "Saving…" : "Save changes"}
              </Button>
            </CardFooter>
          )}
        </form>
      </Card>

      <AdjustLoyaltyDialog
        customerId={customer.id}
        open={loyaltyOpen}
        onOpenChange={setLoyaltyOpen}
      />
      <AdjustWalletDialog customerId={customer.id} open={walletOpen} onOpenChange={setWalletOpen} />
    </div>
  );
}

function AdjustLoyaltyDialog({
  customerId,
  open,
  onOpenChange,
}: {
  customerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const [points, setPoints] = useState(0);
  const [reason, setReason] = useState("");

  const adjust = api.customers.adjustLoyalty.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setPoints(0);
      setReason("");
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adjust loyalty points</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            adjust.mutate({ customerId, points, reason });
          }}
        >
          <FormField id="loyalty-points" label="Points (negative to redeem)">
            <Input
              id="loyalty-points"
              type="number"
              value={points}
              onChange={(e) => setPoints(Number(e.target.value))}
              required
            />
          </FormField>
          <FormField id="loyalty-reason" label="Reason">
            <Input
              id="loyalty-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </FormField>
          {adjust.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(adjust.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={adjust.isPending || points === 0}>
              {adjust.isPending ? "Saving…" : "Adjust"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdjustWalletDialog({
  customerId,
  open,
  onOpenChange,
}: {
  customerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = api.useUtils();
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");

  const adjust = api.customers.adjustWallet.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setAmount(0);
      setReason("");
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adjust wallet balance</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            adjust.mutate({ customerId, amount, reason });
          }}
        >
          <FormField id="wallet-amount" label="Amount (negative to deduct)">
            <Input
              id="wallet-amount"
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              required
            />
          </FormField>
          <FormField id="wallet-reason" label="Reason">
            <Input
              id="wallet-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </FormField>
          {adjust.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(adjust.error)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="submit" disabled={adjust.isPending || amount === 0}>
              {adjust.isPending ? "Saving…" : "Adjust"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
