"use client";

import { useState } from "react";
import { Award, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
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

interface Certification {
  id: string;
  name: string;
  issuingBody: string | null;
  expiresAt: Date | string | null;
}

export function CertificationsTab({
  staffId,
  certifications,
  canUpdate,
}: {
  staffId: string;
  certifications: Certification[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [issuingBody, setIssuingBody] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const add = api.staff.addCertification.useMutation({
    onSuccess: async () => {
      await utils.staff.get.invalidate({ staffId });
      setOpen(false);
      setName("");
      setIssuingBody("");
      setExpiresAt("");
    },
  });
  const remove = api.staff.removeCertification.useMutation({
    onSuccess: () => utils.staff.get.invalidate({ staffId }),
  });

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        {certifications.length === 0 ? (
          <EmptyState icon={Award} title="No certifications on file" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {certifications.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {c.name}
                  {c.issuingBody && (
                    <span className="text-muted-foreground"> · {c.issuingBody}</span>
                  )}
                  {c.expiresAt && (
                    <span className="text-muted-foreground">
                      {" "}
                      · expires{" "}
                      {new Date(c.expiresAt).toLocaleDateString(undefined, { timeZone: "UTC" })}
                    </span>
                  )}
                </span>
                {canUpdate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate({ certificationId: c.id })}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove certification</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canUpdate && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" />
            Add certification
          </Button>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a certification</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({
                staffId,
                name,
                issuingBody: issuingBody || undefined,
                expiresAt: expiresAt || undefined,
              });
            }}
          >
            <FormField id="cert-name" label="Name">
              <Input
                id="cert-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField id="cert-issuer" label="Issuing body (optional)">
              <Input
                id="cert-issuer"
                value={issuingBody}
                onChange={(e) => setIssuingBody(e.target.value)}
              />
            </FormField>
            <FormField id="cert-expires" label="Expires (optional)">
              <Input
                id="cert-expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </FormField>
            {add.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="submit" disabled={add.isPending}>
                {add.isPending ? "Adding…" : "Add certification"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
