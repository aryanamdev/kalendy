"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Users2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { CreateStaffDialog } from "./create-staff-dialog";

const STATUS_VARIANT = {
  ACTIVE: "outline",
  ON_LEAVE: "secondary",
  TERMINATED: "secondary",
} as const;

export default function StaffPage() {
  const org = api.organizations.get.useQuery();
  const staff = api.staff.list.useQuery();
  const [createOpen, setCreateOpen] = useState(false);
  const canCreate = org.data?.permissions.includes("staff:create") ?? false;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Staff"
        description="Your team's employment profiles, skills, schedule, and pay."
        action={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              Add staff
            </Button>
          ) : undefined
        }
      />

      {staff.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : staff.data?.length === 0 ? (
        <EmptyState
          icon={Users2}
          title="Add your first staff member"
          description="Turn an existing team member into staff to track their skills, schedule, and pay."
          action={
            canCreate ? <Button onClick={() => setCreateOpen(true)}>Add staff</Button> : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {staff.data?.map((s) => (
            <Link key={s.id} href={`/staff/${s.id}`}>
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{s.member.user.name}</CardTitle>
                    <Badge variant={STATUS_VARIANT[s.status]}>
                      {s.status === "ACTIVE"
                        ? "Active"
                        : s.status === "ON_LEAVE"
                          ? "On leave"
                          : "Terminated"}
                    </Badge>
                  </div>
                  <CardDescription>{s.jobTitle || s.member.role.name}</CardDescription>
                </CardHeader>
                <CardContent className="text-muted-foreground flex flex-wrap gap-1 text-sm">
                  {s.skills.length === 0 ? (
                    <span>No skills tagged</span>
                  ) : (
                    s.skills.slice(0, 4).map((sk) => (
                      <Badge key={sk.skillId} variant="outline">
                        {sk.skill.name}
                      </Badge>
                    ))
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <CreateStaffDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
