"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { DetailsTab } from "./details-tab";
import { PricingTab } from "./pricing-tab";
import { RequirementsTab } from "./requirements-tab";
import { AddOnsTab } from "./addons-tab";

export default function ServiceDetailPage({ params }: { params: Promise<{ serviceId: string }> }) {
  const { serviceId } = use(params);
  const org = api.organizations.get.useQuery();
  const svc = api.services.get.useQuery({ serviceId });
  const canUpdate = org.data?.permissions.includes("services:update") ?? false;

  if (svc.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-2xl" />
      </div>
    );
  }

  if (!svc.data) return null;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/services"
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        All services
      </Link>

      <PageHeader
        title={svc.data.name}
        description={`${svc.data.durationMinutes} min · $${(svc.data.priceMinor / 100).toFixed(2)}`}
        action={
          <Badge variant={svc.data.status === "ACTIVE" ? "outline" : "secondary"}>
            {svc.data.status}
          </Badge>
        }
      />

      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="pricing">Pricing</TabsTrigger>
          <TabsTrigger value="requirements">Requirements</TabsTrigger>
          <TabsTrigger value="addons">Add-ons</TabsTrigger>
        </TabsList>
        <TabsContent value="details">
          <DetailsTab service={svc.data} canUpdate={canUpdate} />
        </TabsContent>
        <TabsContent value="pricing">
          <PricingTab
            serviceId={serviceId}
            priceOptions={svc.data.priceOptions}
            canUpdate={canUpdate}
          />
        </TabsContent>
        <TabsContent value="requirements">
          <RequirementsTab
            serviceId={serviceId}
            skillReqs={svc.data.skillReqs}
            equipmentReqs={svc.data.equipmentReqs}
            canUpdate={canUpdate}
          />
        </TabsContent>
        <TabsContent value="addons">
          <AddOnsTab
            serviceId={serviceId}
            linkedAddOnIds={svc.data.addOnLinks.map((l) => l.addOnId)}
            canUpdate={canUpdate}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
