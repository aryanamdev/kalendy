"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { CreateServiceDialog } from "./create-service-dialog";

export default function ServicesPage() {
  const org = api.organizations.get.useQuery();
  const services = api.services.list.useQuery();
  const [createOpen, setCreateOpen] = useState(false);
  const canCreate = org.data?.permissions.includes("services:create") ?? false;

  const grouped = new Map<string, typeof services.data>();
  for (const svc of services.data ?? []) {
    const key = svc.category?.name ?? "Uncategorized";
    grouped.set(key, [...(grouped.get(key) ?? []), svc]);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Services"
        description="What your business offers."
        action={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              Add service
            </Button>
          ) : undefined
        }
      />

      {services.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : services.data?.length === 0 ? (
        <EmptyState
          icon={Scissors}
          title="Add your first service"
          action={
            canCreate ? <Button onClick={() => setCreateOpen(true)}>Add service</Button> : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {[...grouped.entries()].map(([categoryName, list]) => (
            <div key={categoryName} className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">{categoryName}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list?.map((svc) => (
                  <Link key={svc.id} href={`/services/${svc.id}`}>
                    <Card className="hover:bg-muted/50 h-full transition-colors">
                      <CardHeader>
                        <div className="flex items-center justify-between gap-2">
                          <CardTitle>{svc.name}</CardTitle>
                          <Badge variant={svc.status === "ACTIVE" ? "outline" : "secondary"}>
                            {svc.status === "ACTIVE" ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                        <CardDescription>
                          {svc.durationMinutes} min · ${(svc.priceMinor / 100).toFixed(2)}
                        </CardDescription>
                      </CardHeader>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateServiceDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
