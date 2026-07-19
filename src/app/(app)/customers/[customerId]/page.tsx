"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { OverviewTab } from "./overview-tab";
import { TimelineTab } from "./timeline-tab";
import { RecordsTab } from "./records-tab";
import { MedicalTab } from "./medical-tab";
import { MembershipsTab } from "./memberships-tab";
import { ActivityTab } from "./activity-tab";

export default function CustomerDetailPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const { customerId } = use(params);
  const org = api.organizations.get.useQuery();
  const customer = api.customers.get.useQuery({ customerId });
  const permissions = org.data?.permissions ?? [];

  if (customer.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-2xl" />
      </div>
    );
  }

  if (!customer.data) return null;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/customers"
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        All customers
      </Link>

      <PageHeader
        title={customer.data.name}
        description={
          [customer.data.email, customer.data.phone].filter(Boolean).join(" · ") || undefined
        }
        action={
          customer.data.status === "ARCHIVED" ? (
            <Badge variant="secondary">Archived</Badge>
          ) : undefined
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="records">Records</TabsTrigger>
          <TabsTrigger value="medical">Medical</TabsTrigger>
          <TabsTrigger value="memberships">Memberships & Packages</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <OverviewTab
            customer={customer.data}
            canUpdate={permissions.includes("customers:update")}
            canDelete={permissions.includes("customers:delete")}
            canManageLoyalty={permissions.includes("customer_loyalty:manage")}
            canManageWallet={permissions.includes("customer_wallet:manage")}
            canGenerateAiSummary={permissions.includes("customer_records:manage")}
          />
        </TabsContent>
        <TabsContent value="timeline">
          <TimelineTab customerId={customerId} />
        </TabsContent>
        <TabsContent value="records">
          <RecordsTab
            customerId={customerId}
            notes={customer.data.notes}
            files={customer.data.files}
            colorFormulas={customer.data.colorFormulas}
            consentForms={customer.data.consentForms}
            canManage={permissions.includes("customer_records:manage")}
          />
        </TabsContent>
        <TabsContent value="medical">
          <MedicalTab
            customerId={customerId}
            medicalNotes={customer.data.medicalNotes}
            allergies={customer.data.allergies}
            canView={permissions.includes("customer_medical:view")}
            canManage={permissions.includes("customer_medical:manage")}
          />
        </TabsContent>
        <TabsContent value="memberships">
          <MembershipsTab
            customerId={customerId}
            memberships={customer.data.memberships}
            packages={customer.data.packages}
            canManage={permissions.includes("customer_memberships:manage")}
          />
        </TabsContent>
        <TabsContent value="activity">
          <ActivityTab
            customerId={customerId}
            communications={customer.data.communications}
            reviews={customer.data.reviews}
            referralsMade={customer.data.referralsMade}
            referralsReceived={customer.data.referralsReceived}
            canManage={permissions.includes("customer_records:manage")}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
