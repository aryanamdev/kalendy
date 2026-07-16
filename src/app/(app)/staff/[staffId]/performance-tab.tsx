"use client";

import { useState } from "react";
import { Plus, Star, Target as TargetIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export function PerformanceTab({ staffId }: { staffId: string }) {
  const org = api.organizations.get.useQuery();
  const canManage = org.data?.permissions.includes("performance:manage") ?? false;

  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <TargetsCard staffId={staffId} canManage={canManage} />
      <ReviewsCard staffId={staffId} canManage={canManage} />
    </div>
  );
}

function TargetsCard({ staffId, canManage }: { staffId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const targets = api.performance.listTargets.useQuery({ staffId });
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<"REVENUE" | "BOOKINGS">("REVENUE");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [targetValue, setTargetValue] = useState(0);

  const setTarget = api.performance.setTarget.useMutation({
    onSuccess: async () => {
      await utils.performance.listTargets.invalidate({ staffId });
      setOpen(false);
      setTargetValue(0);
    },
  });
  const deleteTarget = api.performance.deleteTarget.useMutation({
    onSuccess: () => utils.performance.listTargets.invalidate({ staffId }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Targets</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {targets.isLoading ? null : targets.data?.length === 0 ? (
          <EmptyState icon={TargetIcon} title="No targets set" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {targets.data?.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {t.metric === "REVENUE"
                    ? (t.targetValue / 100).toLocaleString(undefined, {
                        style: "currency",
                        currency: "USD",
                      })
                    : `${t.targetValue} bookings`}{" "}
                  <span className="text-muted-foreground">
                    ({new Date(t.periodStart).toLocaleDateString(undefined, { timeZone: "UTC" })} –{" "}
                    {new Date(t.periodEnd).toLocaleDateString(undefined, { timeZone: "UTC" })})
                  </span>
                </span>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => deleteTarget.mutate({ targetId: t.id })}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Set target
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Set a target</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setTarget.mutate({ staffId, metric, periodStart, periodEnd, targetValue });
            }}
          >
            <FormField id="target-metric" label="Metric">
              <Select value={metric} onValueChange={(v) => setMetric(v as "REVENUE" | "BOOKINGS")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="REVENUE">Revenue</SelectItem>
                  <SelectItem value="BOOKINGS">Bookings</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              id="target-value"
              label={metric === "REVENUE" ? "Target amount" : "Target count"}
            >
              <Input
                id="target-value"
                type="number"
                min={0}
                step={metric === "REVENUE" ? "0.01" : "1"}
                value={targetValue}
                onChange={(e) => setTargetValue(Number(e.target.value))}
                required
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="target-start" label="Period start">
                <Input
                  id="target-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  required
                />
              </FormField>
              <FormField id="target-end" label="Period end">
                <Input
                  id="target-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  required
                />
              </FormField>
            </div>
            {setTarget.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(setTarget.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={setTarget.isPending}>
                {setTarget.isPending ? "Saving…" : "Set target"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ReviewsCard({ staffId, canManage }: { staffId: string; canManage: boolean }) {
  const utils = api.useUtils();
  const reviews = api.performance.listReviews.useQuery({ staffId });
  const [open, setOpen] = useState(false);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [rating, setRating] = useState(3);
  const [notes, setNotes] = useState("");

  const addReview = api.performance.addReview.useMutation({
    onSuccess: async () => {
      await utils.performance.listReviews.invalidate({ staffId });
      setOpen(false);
      setNotes("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reviews</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {reviews.isLoading ? null : reviews.data?.length === 0 ? (
          <EmptyState icon={Star} title="No reviews yet" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-3">
            {reviews.data?.map((r) => (
              <li key={r.id} className="text-sm">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Star
                      key={i}
                      className={`size-3.5 ${i < r.rating ? "fill-current" : "text-muted-foreground"}`}
                    />
                  ))}
                  <span className="text-muted-foreground ml-1 text-xs">
                    {new Date(r.periodStart).toLocaleDateString(undefined, { timeZone: "UTC" })} –{" "}
                    {new Date(r.periodEnd).toLocaleDateString(undefined, { timeZone: "UTC" })}
                  </span>
                </div>
                {r.notes && <p className="text-muted-foreground mt-0.5">{r.notes}</p>}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Add review
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a performance review</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              addReview.mutate({
                staffId,
                periodStart,
                periodEnd,
                rating,
                notes: notes || undefined,
              });
            }}
          >
            <FormField id="review-rating" label="Rating (1-5)">
              <Input
                id="review-rating"
                type="number"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                required
              />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField id="review-start" label="Period start">
                <Input
                  id="review-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  required
                />
              </FormField>
              <FormField id="review-end" label="Period end">
                <Input
                  id="review-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <FormField id="review-notes" label="Notes (optional)">
              <Textarea
                id="review-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FormField>
            {addReview.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(addReview.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={addReview.isPending}>
                {addReview.isPending ? "Saving…" : "Add review"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
