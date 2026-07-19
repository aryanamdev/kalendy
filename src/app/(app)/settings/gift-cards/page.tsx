"use client";

import { useState } from "react";
import { Plus, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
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

function IssuedCardsTab({ canManage }: { canManage: boolean }) {
  const utils = api.useUtils();
  const cards = api.giftCards.listIssued.useQuery();
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueValue, setIssueValue] = useState(0);

  const issue = api.giftCards.issue.useMutation({
    onSuccess: async () => {
      await utils.giftCards.listIssued.invalidate();
      setIssueOpen(false);
      setIssueValue(0);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      {canManage && (
        <div>
          <Button variant="outline" onClick={() => setIssueOpen(true)}>
            <Plus className="size-3.5" />
            Issue a card
          </Button>
        </div>
      )}

      {cards.isLoading ? (
        <Skeleton className="h-40 w-full max-w-2xl" />
      ) : cards.data?.length === 0 ? (
        <EmptyState icon={Gift} title="No gift cards issued yet" />
      ) : (
        <Table className="max-w-2xl">
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Balance</TableHead>
              <TableHead>Purchaser</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cards.data?.map((card) => (
              <TableRow key={card.id}>
                <TableCell className="font-mono text-xs">{card.code}</TableCell>
                <TableCell>
                  ${(card.balanceMinor / 100).toFixed(2)} / $
                  {(card.initialValueMinor / 100).toFixed(2)}
                </TableCell>
                <TableCell>{card.purchasedByCustomer?.name ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={card.status === "ACTIVE" ? "outline" : "secondary"}>
                    {card.status}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Issue a gift card</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              issue.mutate({ value: issueValue });
            }}
          >
            <FormField id="issue-value" label="Value">
              <Input
                id="issue-value"
                type="number"
                min={1}
                step="0.01"
                value={issueValue}
                onChange={(e) => setIssueValue(Number(e.target.value))}
                required
              />
            </FormField>
            {issue.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(issue.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={issue.isPending}>
                {issue.isPending ? "Issuing…" : "Issue card"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function GiftCardsSettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const giftCards = api.giftCards.list.useQuery();
  const canManage = org.data?.permissions.includes("gift_cards:manage") ?? false;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const create = api.giftCards.create.useMutation({
    onSuccess: async () => {
      await utils.giftCards.list.invalidate();
      setDialogOpen(false);
      setName("");
      setValue(0);
    },
  });
  const deleteProduct = api.giftCards.delete.useMutation({
    onSuccess: () => {
      utils.giftCards.list.invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Gift Cards"
        description="Denominations customers can purchase, and cards already issued."
        action={
          canManage ? (
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="size-3.5" />
              Add denomination
            </Button>
          ) : undefined
        }
      />

      <Tabs defaultValue="denominations">
        <TabsList>
          <TabsTrigger value="denominations">Denominations</TabsTrigger>
          <TabsTrigger value="issued">Issued Cards</TabsTrigger>
        </TabsList>
        <TabsContent value="denominations" className="flex flex-col gap-4">
          {giftCards.isLoading ? (
            <Skeleton className="h-40 w-full max-w-lg" />
          ) : giftCards.data?.length === 0 ? (
            <EmptyState
              icon={Gift}
              title="No gift card denominations configured"
              action={
                canManage ? (
                  <Button onClick={() => setDialogOpen(true)}>Add denomination</Button>
                ) : undefined
              }
            />
          ) : (
            <Table className="max-w-lg">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {giftCards.data?.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell>{product.name}</TableCell>
                    <TableCell>${(product.valueMinor / 100).toFixed(2)}</TableCell>
                    <TableCell>
                      <Badge variant={product.status === "ACTIVE" ? "outline" : "secondary"}>
                        {product.status === "ACTIVE" ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(product.id)}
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
        </TabsContent>
        <TabsContent value="issued">
          <IssuedCardsTab canManage={canManage} />
        </TabsContent>
      </Tabs>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a gift card denomination</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ name, value });
            }}
          >
            <FormField id="giftcard-name" label="Name">
              <Input
                id="giftcard-name"
                placeholder="$50 Gift Card"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="giftcard-value" label="Value">
              <Input
                id="giftcard-value"
                type="number"
                min={1}
                step="0.01"
                value={value}
                onChange={(e) => setValue(Number(e.target.value))}
                required
              />
            </FormField>
            {create.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(create.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add denomination"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this denomination?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteProduct.isPending}
              onClick={() =>
                deleteTarget && deleteProduct.mutate({ giftCardProductId: deleteTarget })
              }
            >
              {deleteProduct.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
