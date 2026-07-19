"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

interface Communication {
  id: string;
  channel: "EMAIL" | "SMS" | "WHATSAPP" | "CALL" | "IN_PERSON" | "OTHER";
  direction: "INBOUND" | "OUTBOUND";
  subject: string | null;
  occurredAt: Date | string;
}
interface Review {
  id: string;
  rating: number;
  comment: string | null;
}
interface ReferralOut {
  id: string;
  status: "PENDING" | "CONVERTED";
  referred: { id: string; name: string };
}
interface ReferralIn {
  id: string;
  status: "PENDING" | "CONVERTED";
  referrer: { id: string; name: string };
}

export function ActivityTab({
  customerId,
  communications,
  reviews,
  referralsMade,
  referralsReceived,
  canManage,
}: {
  customerId: string;
  communications: Communication[];
  reviews: Review[];
  referralsMade: ReferralOut[];
  referralsReceived: ReferralIn[];
  canManage: boolean;
}) {
  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <CommunicationsSection
        customerId={customerId}
        communications={communications}
        canManage={canManage}
      />
      <ReviewsSection customerId={customerId} reviews={reviews} canManage={canManage} />
      <ReferralsSection
        customerId={customerId}
        referralsMade={referralsMade}
        referralsReceived={referralsReceived}
        canManage={canManage}
      />
    </div>
  );
}

function CommunicationsSection({
  customerId,
  communications,
  canManage,
}: {
  customerId: string;
  communications: Communication[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [channel, setChannel] = useState<Communication["channel"]>("CALL");
  const [subject, setSubject] = useState("");

  const add = api.customers.addCommunication.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setSubject("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Communications</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({
                customerId,
                channel,
                direction: "OUTBOUND",
                subject: subject || undefined,
              });
            }}
          >
            <Select
              value={channel}
              onValueChange={(v) => setChannel(v as Communication["channel"])}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EMAIL">Email</SelectItem>
                <SelectItem value="SMS">SMS</SelectItem>
                <SelectItem value="WHATSAPP">WhatsApp</SelectItem>
                <SelectItem value="CALL">Call</SelectItem>
                <SelectItem value="IN_PERSON">In person</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
            <Input
              placeholder="Note"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" disabled={add.isPending}>
              Log
            </Button>
          </form>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        {communications.length === 0 ? (
          <p className="text-muted-foreground text-sm">No communications logged.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {communications.map((c) => (
              <li key={c.id} className="text-sm">
                <Badge variant="secondary">{c.channel}</Badge> {c.subject}{" "}
                <span className="text-muted-foreground text-xs">
                  {new Date(c.occurredAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ReviewsSection({
  customerId,
  reviews,
  canManage,
}: {
  customerId: string;
  reviews: Review[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");

  const add = api.customers.addReview.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setComment("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reviews</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ customerId, rating: Number(rating), comment: comment || undefined });
            }}
          >
            <div className="flex items-end gap-2">
              <Select value={rating} onValueChange={(v) => setRating(v as string)}>
                <SelectTrigger className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 4, 3, 2, 1].map((r) => (
                    <SelectItem key={r} value={String(r)}>
                      {r}★
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Textarea
                rows={1}
                placeholder="Comment (optional)"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="flex-1"
              />
            </div>
            <Button type="submit" size="sm" className="self-end" disabled={add.isPending}>
              {add.isPending ? "Adding…" : "Add review"}
            </Button>
          </form>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        {reviews.length === 0 ? (
          <p className="text-muted-foreground text-sm">No reviews yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {reviews.map((r) => (
              <li key={r.id} className="text-sm">
                {r.rating}★ {r.comment}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ReferralsSection({
  customerId,
  referralsMade,
  referralsReceived,
  canManage,
}: {
  customerId: string;
  referralsMade: ReferralOut[];
  referralsReceived: ReferralIn[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const allCustomers = api.customers.list.useQuery({}, { enabled: canManage });
  const [referredId, setReferredId] = useState("");

  const add = api.customers.addReferral.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setReferredId("");
    },
  });

  const options = (allCustomers.data ?? []).filter((c) => c.id !== customerId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Referrals</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <div className="flex items-end gap-2">
            <Select value={referredId} onValueChange={(v) => setReferredId(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="This customer referred…" />
              </SelectTrigger>
              <SelectContent>
                {options.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!referredId || add.isPending}
              onClick={() =>
                add.mutate({ referrerCustomerId: customerId, referredCustomerId: referredId })
              }
            >
              Add
            </Button>
          </div>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-muted-foreground mb-1 text-xs">Referred by this customer</p>
            {referralsMade.length === 0 ? (
              <p className="text-muted-foreground">None</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {referralsMade.map((r) => (
                  <li key={r.id}>
                    {r.referred.name} <Badge variant="secondary">{r.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-muted-foreground mb-1 text-xs">Referred by</p>
            {referralsReceived.length === 0 ? (
              <p className="text-muted-foreground">None</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {referralsReceived.map((r) => (
                  <li key={r.id}>
                    {r.referrer.name} <Badge variant="secondary">{r.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
