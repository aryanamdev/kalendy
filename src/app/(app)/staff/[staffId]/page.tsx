"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { ProfileTab } from "./profile-tab";
import { SkillsTab } from "./skills-tab";
import { CertificationsTab } from "./certifications-tab";
import { DocumentsTab } from "./documents-tab";
import { ScheduleTab } from "./schedule-tab";
import { PayTab } from "./pay-tab";
import { PerformanceTab } from "./performance-tab";

export default function StaffDetailPage({ params }: { params: Promise<{ staffId: string }> }) {
  const { staffId } = use(params);
  const org = api.organizations.get.useQuery();
  const staff = api.staff.get.useQuery({ staffId });
  const canUpdate = org.data?.permissions.includes("staff:update") ?? false;
  const canViewPayroll = org.data?.permissions.includes("payroll:view") ?? false;
  const canViewPerformance = org.data?.permissions.includes("performance:view") ?? false;
  const canViewScheduling = org.data?.permissions.includes("scheduling:view") ?? false;

  if (staff.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-2xl" />
      </div>
    );
  }

  if (!staff.data) return null;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/staff"
        className="text-muted-foreground flex items-center gap-1 text-sm hover:underline"
      >
        <ArrowLeft className="size-3.5" />
        All staff
      </Link>

      <PageHeader
        title={staff.data.member.user.name}
        description={staff.data.jobTitle || staff.data.member.role.name}
        action={
          <Badge variant={staff.data.status === "ACTIVE" ? "outline" : "secondary"}>
            {staff.data.status}
          </Badge>
        }
      />

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="skills">Skills</TabsTrigger>
          <TabsTrigger value="certifications">Certifications</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          {canViewScheduling && <TabsTrigger value="schedule">Schedule</TabsTrigger>}
          {canViewPayroll && <TabsTrigger value="pay">Pay</TabsTrigger>}
          {canViewPerformance && <TabsTrigger value="performance">Performance</TabsTrigger>}
        </TabsList>
        <TabsContent value="profile">
          <ProfileTab staff={staff.data} canUpdate={canUpdate} />
        </TabsContent>
        <TabsContent value="skills">
          <SkillsTab staffId={staffId} assignedSkills={staff.data.skills} canUpdate={canUpdate} />
        </TabsContent>
        <TabsContent value="certifications">
          <CertificationsTab
            staffId={staffId}
            certifications={staff.data.certifications}
            canUpdate={canUpdate}
          />
        </TabsContent>
        <TabsContent value="documents">
          <DocumentsTab staffId={staffId} documents={staff.data.documents} canUpdate={canUpdate} />
        </TabsContent>
        {canViewScheduling && (
          <TabsContent value="schedule">
            <ScheduleTab staffId={staffId} />
          </TabsContent>
        )}
        {canViewPayroll && (
          <TabsContent value="pay">
            <PayTab staffId={staffId} />
          </TabsContent>
        )}
        {canViewPerformance && (
          <TabsContent value="performance">
            <PerformanceTab staffId={staffId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
