"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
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
import { Checkbox } from "@/components/ui/checkbox";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { Wallet } from "lucide-react";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export function PayTab({ staffId }: { staffId: string }) {
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("payroll:manage") ?? false;

  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <PayRateCard staffId={staffId} canManage={canManage} />
      <CommissionCard staffId={staffId} canManage={canManage} />
    </div>
  );
}

function PayRateCard({ staffId, canManage }: { staffId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const payRates = api.payroll.listPayRates.useQuery({ staffId });
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"HOURLY" | "SALARY">("HOURLY");
  const [amount, setAmount] = useState(0);
  const [effectiveFrom, setEffectiveFrom] = useState("");

  const setPayRate = api.payroll.setPayRate.useMutation({
    onSuccess: async () => {
      await utils.payroll.listPayRates.invalidate({ staffId });
      setOpen(false);
      setAmount(0);
      setEffectiveFrom("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pay rate</CardTitle>
        <CardDescription>
          History, newest first — a new rate is added, never overwritten.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {payRates.isLoading ? null : payRates.data?.length === 0 ? (
          <EmptyState icon={Wallet} title="No pay rate set" className="py-8" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Effective from</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payRates.data?.map((rate) => (
                <TableRow key={rate.id}>
                  <TableCell>{rate.type === "HOURLY" ? "Hourly" : "Salary"}</TableCell>
                  <TableCell>
                    {(rate.amountMinor / 100).toLocaleString(undefined, {
                      style: "currency",
                      currency: rate.currency,
                    })}
                    {rate.type === "HOURLY" ? "/hr" : "/yr"}
                  </TableCell>
                  <TableCell>
                    {new Date(rate.effectiveFrom).toLocaleDateString(undefined, {
                      timeZone: "UTC",
                    })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canManage && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Set new rate
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Set a new pay rate</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setPayRate.mutate({ staffId, type, amount, currency: "USD", effectiveFrom });
            }}
          >
            <FormField id="pay-type" label="Type">
              <Select value={type} onValueChange={(v) => setType(v as "HOURLY" | "SALARY")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="HOURLY">Hourly</SelectItem>
                  <SelectItem value="SALARY">Salary</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              id="pay-amount"
              label={type === "HOURLY" ? "Amount per hour" : "Amount per year"}
            >
              <Input
                id="pay-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                required
              />
            </FormField>
            <FormField id="pay-effective" label="Effective from">
              <Input
                id="pay-effective"
                type="date"
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                required
              />
            </FormField>
            {setPayRate.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(setPayRate.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={setPayRate.isPending}>
                {setPayRate.isPending ? "Saving…" : "Set rate"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CommissionCard({ staffId, canManage }: { staffId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const rules = api.payroll.listCommissionRules.useQuery({ staffId });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [ratePercent, setRatePercent] = useState(0);
  const [isDefault, setIsDefault] = useState(false);

  const create = api.payroll.createCommissionRule.useMutation({
    onSuccess: async () => {
      await utils.payroll.listCommissionRules.invalidate({ staffId });
      setOpen(false);
      setName("");
      setRatePercent(0);
      setIsDefault(false);
    },
  });
  const update = api.payroll.updateCommissionRule.useMutation({
    onSuccess: () => utils.payroll.listCommissionRules.invalidate({ staffId }),
  });
  const remove = api.payroll.deleteCommissionRule.useMutation({
    onSuccess: () => utils.payroll.listCommissionRules.invalidate({ staffId }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Commission</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rules.isLoading ? null : rules.data?.length === 0 ? (
          <EmptyState icon={Wallet} title="No commission rules configured" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {rules.data?.map((rule) => (
              <li key={rule.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5">
                  {rule.name} — {(rule.rateBps / 100).toFixed(2)}%
                  {rule.isDefault && <Badge variant="secondary">Default</Badge>}
                  {!rule.isActive && <Badge variant="secondary">Inactive</Badge>}
                </span>
                {canManage && (
                  <div className="flex gap-2">
                    {!rule.isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          update.mutate({ commissionRuleId: rule.id, isDefault: true })
                        }
                      >
                        Make default
                      </Button>
                    )}
                    {!rule.isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => remove.mutate({ commissionRuleId: rule.id })}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Add commission rule
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a commission rule</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ staffId, name, ratePercent, isDefault });
            }}
          >
            <FormField id="commission-name" label="Name">
              <Input
                id="commission-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="commission-rate" label="Rate (%)">
              <Input
                id="commission-rate"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={ratePercent}
                onChange={(e) => setRatePercent(Number(e.target.value))}
                required
              />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={isDefault} onCheckedChange={(c) => setIsDefault(c === true)} />
              Set as default rule
            </label>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
