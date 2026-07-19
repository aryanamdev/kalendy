"use client";

import { useState } from "react";
import { Plus, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

export default function CouponsSettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const coupons = api.coupons.list.useQuery();
  const canManage = org.data?.permissions.includes("coupons:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [code, setCode] = useState("");
  const [type, setType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [value, setValue] = useState(10);
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.coupons.create.useMutation({
    onSuccess: async () => {
      await utils.coupons.list.invalidate();
      setDialogOpen(false);
      setCode("");
      setValue(10);
      setMaxRedemptions("");
    },
  });
  const update = api.coupons.update.useMutation({
    onSuccess: () => utils.coupons.list.invalidate(),
  });
  const deleteCoupon = api.coupons.delete.useMutation({
    onSuccess: () => {
      utils.coupons.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Coupons"
        description="Discount codes redeemable at checkout."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add coupon
            </Button>
          ) : undefined
        }
      />

      {coupons.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : coupons.data?.length === 0 ? (
        <EmptyState
          icon={Percent}
          title="No coupons yet"
          action={
            canManage ? <Button onClick={() => setDialogOpen(true)}>Add coupon</Button> : undefined
          }
        />
      ) : (
        <Table className="max-w-2xl">
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Discount</TableHead>
              <TableHead>Redemptions</TableHead>
              <TableHead>Active</TableHead>
              {canManage && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {coupons.data?.map((coupon) => (
              <TableRow key={coupon.id}>
                <TableCell className="font-mono text-xs">{coupon.code}</TableCell>
                <TableCell>
                  {coupon.type === "PERCENT"
                    ? `${(coupon.valueBps ?? 0) / 100}%`
                    : `$${((coupon.amountMinor ?? 0) / 100).toFixed(2)}`}
                </TableCell>
                <TableCell>
                  {coupon.redemptionCount}
                  {coupon.maxRedemptions ? ` / ${coupon.maxRedemptions}` : ""}
                </TableCell>
                <TableCell>
                  {canManage ? (
                    <Switch
                      checked={coupon.isActive}
                      onCheckedChange={(checked) =>
                        update.mutate({ couponId: coupon.id, isActive: checked })
                      }
                    />
                  ) : (
                    <Badge variant={coupon.isActive ? "outline" : "secondary"}>
                      {coupon.isActive ? "Active" : "Inactive"}
                    </Badge>
                  )}
                </TableCell>
                {canManage && (
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteTarget(coupon.id)}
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
            <DialogTitle>Add a coupon</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({
                code,
                type,
                value,
                maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
              });
            }}
          >
            <FormField id="coupon-code" label="Code">
              <Input
                id="coupon-code"
                placeholder="SUMMER10"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </FormField>
            <FormField id="coupon-type" label="Type">
              <Select value={type} onValueChange={(v) => setType(v as "PERCENT" | "FIXED")}>
                <SelectTrigger id="coupon-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENT">Percent off</SelectItem>
                  <SelectItem value="FIXED">Fixed amount off</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              id="coupon-value"
              label={type === "PERCENT" ? "Percent (0-100)" : "Amount ($)"}
            >
              <Input
                id="coupon-value"
                type="number"
                min={0}
                step={type === "PERCENT" ? 1 : 0.01}
                value={value}
                onChange={(e) => setValue(Number(e.target.value))}
                required
              />
            </FormField>
            <FormField id="coupon-max" label="Max redemptions (optional)">
              <Input
                id="coupon-max"
                type="number"
                min={1}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
              />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add coupon"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this coupon?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteCoupon.isPending}
              onClick={() => deleteTarget && deleteCoupon.mutate({ couponId: deleteTarget })}
            >
              {deleteCoupon.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
