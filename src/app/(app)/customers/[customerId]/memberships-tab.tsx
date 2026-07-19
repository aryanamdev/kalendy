"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface CustomerMembership {
  id: string;
  status: "ACTIVE" | "CANCELLED" | "EXPIRED";
  membershipPlan: { name: string };
}
interface CustomerPackage {
  id: string;
  status: "ACTIVE" | "CANCELLED" | "EXPIRED";
  package: { name: string };
}

export function MembershipsTab({
  customerId,
  memberships,
  packages,
  canManage,
}: {
  customerId: string;
  memberships: CustomerMembership[];
  packages: CustomerPackage[];
  canManage: boolean;
}) {
  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <MembershipsSection customerId={customerId} memberships={memberships} canManage={canManage} />
      <PackagesSection customerId={customerId} packages={packages} canManage={canManage} />
    </div>
  );
}

function MembershipsSection({
  customerId,
  memberships,
  canManage,
}: {
  customerId: string;
  memberships: CustomerMembership[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const plans = api.memberships.list.useQuery(undefined, { enabled: canManage });
  const [planId, setPlanId] = useState("");

  const assign = api.customers.assignMembership.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setPlanId("");
    },
  });
  const cancel = api.customers.cancelMembership.useMutation({
    onSuccess: () => utils.customers.get.invalidate({ customerId }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Memberships</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <div className="flex items-end gap-2">
            <Select value={planId} onValueChange={(v) => setPlanId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Assign a membership plan" />
              </SelectTrigger>
              <SelectContent>
                {plans.data?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!planId || assign.isPending}
              onClick={() => assign.mutate({ customerId, membershipPlanId: planId })}
            >
              Assign
            </Button>
          </div>
        )}
        {(assign.error ?? cancel.error) && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage((assign.error ?? cancel.error)!)}</AlertDescription>
          </Alert>
        )}
        {memberships.length === 0 ? (
          <p className="text-muted-foreground text-sm">No memberships.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {memberships.map((m) => (
              <li key={m.id} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  {m.membershipPlan.name}
                  <Badge variant={m.status === "ACTIVE" ? "outline" : "secondary"}>
                    {m.status}
                  </Badge>
                </span>
                {canManage && m.status === "ACTIVE" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate({ customerMembershipId: m.id })}
                  >
                    Cancel
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PackagesSection({
  customerId,
  packages,
  canManage,
}: {
  customerId: string;
  packages: CustomerPackage[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const allPackages = api.packages.list.useQuery(undefined, { enabled: canManage });
  const [packageId, setPackageId] = useState("");

  const assign = api.customers.assignPackage.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setPackageId("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Packages</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <div className="flex items-end gap-2">
            <Select value={packageId} onValueChange={(v) => setPackageId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Assign a package" />
              </SelectTrigger>
              <SelectContent>
                {allPackages.data?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!packageId || assign.isPending}
              onClick={() => assign.mutate({ customerId, packageId })}
            >
              Assign
            </Button>
          </div>
        )}
        {assign.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(assign.error)}</AlertDescription>
          </Alert>
        )}
        {packages.length === 0 ? (
          <p className="text-muted-foreground text-sm">No packages purchased.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {packages.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                {p.package.name}
                <Badge variant={p.status === "ACTIVE" ? "outline" : "secondary"}>{p.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
