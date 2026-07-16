"use client";

import { useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

const STATUS_VARIANT = {
  PENDING: "secondary",
  APPROVED: "outline",
  REJECTED: "destructive",
  CANCELLED: "secondary",
} as const;

export default function LeavePage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const requests = api.leave.list.useQuery({});
  const canApprove = org.data?.permissions.includes("leave:approve") ?? false;
  const canViewAll = org.data?.permissions.includes("leave:view") ?? false;

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"VACATION" | "SICK" | "UNPAID" | "OTHER">("VACATION");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const request = api.leave.request.useMutation({
    onSuccess: async () => {
      await utils.leave.list.invalidate();
      setOpen(false);
      setReason("");
    },
  });
  const approve = api.leave.approve.useMutation({ onSuccess: () => utils.leave.list.invalidate() });
  const reject = api.leave.reject.useMutation({ onSuccess: () => utils.leave.list.invalidate() });
  const cancel = api.leave.cancel.useMutation({ onSuccess: () => utils.leave.list.invalidate() });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Leave"
        description={
          canViewAll ? "Every staff member's time-off requests." : "Your time-off requests."
        }
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Request time off
          </Button>
        }
      />

      {requests.isLoading ? (
        <Skeleton className="h-64 w-full max-w-3xl" />
      ) : requests.data?.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={canViewAll ? "No leave requests" : "You haven't requested time off"}
        />
      ) : (
        <Table className="max-w-3xl">
          <TableHeader>
            <TableRow>
              {canViewAll && <TableHead>Staff</TableHead>}
              <TableHead>Type</TableHead>
              <TableHead>Dates</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.data?.map((r) => (
              <TableRow key={r.id}>
                {canViewAll && <TableCell>{r.staff.member.user.name}</TableCell>}
                <TableCell>{r.type}</TableCell>
                <TableCell>
                  {new Date(r.startDate).toLocaleDateString(undefined, { timeZone: "UTC" })} –{" "}
                  {new Date(r.endDate).toLocaleDateString(undefined, { timeZone: "UTC" })}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[r.status]}>{r.status}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    {canApprove && r.status === "PENDING" && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => approve.mutate({ leaveRequestId: r.id })}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() => reject.mutate({ leaveRequestId: r.id })}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {(r.status === "PENDING" || r.status === "APPROVED") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => cancel.mutate({ leaveRequestId: r.id })}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Request time off</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              request.mutate({ type, startDate, endDate, reason: reason || undefined });
            }}
          >
            <FormField id="leave-type" label="Type">
              <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="VACATION">Vacation</SelectItem>
                  <SelectItem value="SICK">Sick</SelectItem>
                  <SelectItem value="UNPAID">Unpaid</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="leave-start" label="Start date">
                <Input
                  id="leave-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </FormField>
              <FormField id="leave-end" label="End date">
                <Input
                  id="leave-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <FormField id="leave-reason" label="Reason (optional)">
              <Textarea
                id="leave-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>
            {request.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(request.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={request.isPending}>
                {request.isPending ? "Submitting…" : "Submit request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
