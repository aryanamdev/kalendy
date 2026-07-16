"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

function formatMoney(minor: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
}

export default function BillingPage() {
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const subscription = api.billing.getSubscription.useQuery();
  const plans = api.billing.listPlans.useQuery();
  const invoices = api.billing.listInvoices.useQuery();

  const checkout = api.billing.createCheckoutSession.useMutation({
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onSettled: () => setPendingPlan(null),
  });
  const portal = api.billing.createPortalSession.useMutation({
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
  });

  if (subscription.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Billing"
        description="Manage your plan and payment method."
        action={
          subscription.data?.stripeCustomerId ? (
            <Button variant="outline" disabled={portal.isPending} onClick={() => portal.mutate()}>
              {portal.isPending ? "Opening…" : "Manage billing"}
            </Button>
          ) : undefined
        }
      />

      {subscription.data && (
        <Alert>
          <AlertDescription>
            Current plan: <strong>{subscription.data.plan.name}</strong> — status{" "}
            <Badge variant="outline">{subscription.data.status}</Badge>
            {subscription.data.status === "TRIALING" && subscription.data.trialEndsAt && (
              <> · trial ends {new Date(subscription.data.trialEndsAt).toLocaleDateString()}</>
            )}
          </AlertDescription>
        </Alert>
      )}

      {(checkout.error || portal.error) && (
        <Alert variant="destructive">
          <AlertDescription>{getErrorMessage(checkout.error ?? portal.error)}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {plans.data?.map((plan) => {
          const isCurrent = subscription.data?.planId === plan.id;
          const limits = plan.limits as { maxStaff: number; maxLocations: number };
          return (
            <Card key={plan.id} className={cn(isCurrent && "ring-primary ring-2")}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {plan.name}
                  {isCurrent && <Badge>Current</Badge>}
                </CardTitle>
                <CardDescription>
                  {formatMoney(plan.priceMonthlyMinor, plan.currency)}/mo
                </CardDescription>
              </CardHeader>
              <CardContent className="text-muted-foreground flex flex-col gap-1 text-sm">
                <span className="flex items-center gap-1.5">
                  <Check className="size-3.5" /> Up to {limits.maxStaff} staff
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="size-3.5" /> Up to {limits.maxLocations} locations
                </span>
              </CardContent>
              <CardFooter>
                <Button
                  className="ml-auto"
                  variant={isCurrent ? "outline" : "default"}
                  disabled={isCurrent || checkout.isPending}
                  onClick={() => {
                    setPendingPlan(plan.key);
                    checkout.mutate({ planKey: plan.key, billingCycle: "MONTHLY" });
                  }}
                >
                  {isCurrent
                    ? "Current plan"
                    : pendingPlan === plan.key && checkout.isPending
                      ? "Redirecting…"
                      : "Switch"}
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <div>
        <h2 className="mb-3 text-sm font-medium">Invoices</h2>
        {invoices.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">No invoices yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.data?.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>{new Date(invoice.issuedAt).toLocaleDateString()}</TableCell>
                  <TableCell>{formatMoney(invoice.amountPaidMinor, invoice.currency)}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{invoice.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {invoice.hostedInvoiceUrl && (
                      <a
                        href={invoice.hostedInvoiceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary text-sm hover:underline"
                      >
                        View
                      </a>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
