"use client";

import { Clock, LogIn, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function startOfWeek(): Date {
  const now = new Date();
  const day = now.getUTCDay();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
  return start;
}

export default function AttendancePage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const canClockSelf = org.data?.permissions.includes("attendance:clock_self") ?? false;
  const canView = org.data?.permissions.includes("attendance:view") ?? false;

  const dateFrom = isoDate(startOfWeek());
  const dateTo = isoDate(new Date());

  const records = api.attendance.list.useQuery({ dateFrom, dateTo }, { enabled: canView });

  const clockIn = api.attendance.clockIn.useMutation({
    onSuccess: () => utils.attendance.list.invalidate(),
  });
  const clockOut = api.attendance.clockOut.useMutation({
    onSuccess: () => utils.attendance.list.invalidate(),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Attendance" description="Clock in/out and the team's attendance record." />

      {canClockSelf && (
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Clock in / out</CardTitle>
            <CardDescription>Tracked for today, in your own record.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={clockIn.isPending}
                onClick={() => clockIn.mutate()}
              >
                <LogIn className="size-3.5" />
                Clock in
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                disabled={clockOut.isPending}
                onClick={() => clockOut.mutate()}
              >
                <LogOut className="size-3.5" />
                Clock out
              </Button>
            </div>
            {(clockIn.error || clockOut.error) && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getErrorMessage(clockIn.error ?? clockOut.error!)}
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      {canView && (
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">This week</h2>
          {records.isLoading ? (
            <Skeleton className="h-64 w-full max-w-3xl" />
          ) : records.data?.length === 0 ? (
            <EmptyState icon={Clock} title="No attendance recorded yet" />
          ) : (
            <Table className="max-w-3xl">
              <TableHeader>
                <TableRow>
                  <TableHead>Staff</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Clock in</TableHead>
                  <TableHead>Clock out</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.data?.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.staff.member.user.name}</TableCell>
                    <TableCell>
                      {new Date(r.date).toLocaleDateString(undefined, { timeZone: "UTC" })}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === "PRESENT" ? "outline" : "secondary"}>
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {r.clockInAt ? new Date(r.clockInAt).toLocaleTimeString() : "—"}
                    </TableCell>
                    <TableCell>
                      {r.clockOutAt ? new Date(r.clockOutAt).toLocaleTimeString() : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
    </div>
  );
}
