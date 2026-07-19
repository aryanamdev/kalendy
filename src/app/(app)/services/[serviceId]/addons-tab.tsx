"use client";

import { useState } from "react";
import Link from "next/link";
import { Trash2, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export function AddOnsTab({
  serviceId,
  linkedAddOnIds,
  canUpdate,
}: {
  serviceId: string;
  linkedAddOnIds: string[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const allAddOns = api.addons.list.useQuery();
  const [selectedAddOnId, setSelectedAddOnId] = useState("");

  const link = api.addons.linkToService.useMutation({
    onSuccess: async () => {
      await utils.services.get.invalidate({ serviceId });
      setSelectedAddOnId("");
    },
  });
  const unlink = api.addons.unlinkFromService.useMutation({
    onSuccess: () => utils.services.get.invalidate({ serviceId }),
  });

  const linked = (allAddOns.data ?? []).filter((a) => linkedAddOnIds.includes(a.id));
  const available = (allAddOns.data ?? []).filter((a) => !linkedAddOnIds.includes(a.id));

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        {canUpdate && (
          <div className="flex items-end gap-2">
            <Select value={selectedAddOnId} onValueChange={(v) => setSelectedAddOnId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Link an add-on" />
              </SelectTrigger>
              <SelectContent>
                {available.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} — ${(a.priceMinor / 100).toFixed(2)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!selectedAddOnId || link.isPending}
              onClick={() =>
                selectedAddOnId && link.mutate({ serviceId, addOnId: selectedAddOnId })
              }
            >
              Link
            </Button>
          </div>
        )}
        {(link.error ?? unlink.error) && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage((link.error ?? unlink.error)!)}</AlertDescription>
          </Alert>
        )}
        {linked.length === 0 ? (
          <EmptyState icon={PackagePlus} title="No add-ons linked" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {linked.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {a.name} — ${(a.priceMinor / 100).toFixed(2)}
                </span>
                {canUpdate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={unlink.isPending}
                    onClick={() => unlink.mutate({ serviceId, addOnId: a.id })}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Unlink {a.name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground text-xs">
          Manage the add-on catalog from{" "}
          <Link href="/settings/addons" className="underline">
            Settings → Add-ons
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  );
}
