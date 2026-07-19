"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface Allergy {
  allergen: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | null;
  note: string | null;
}

export function MedicalTab({
  customerId,
  medicalNotes,
  allergies,
  canView,
  canManage,
}: {
  customerId: string;
  medicalNotes: string | null;
  allergies: Allergy[];
  canView: boolean;
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [notes, setNotes] = useState(medicalNotes ?? "");
  const [draftAllergies, setDraftAllergies] = useState<Allergy[]>(allergies);
  const [allergen, setAllergen] = useState("");
  const [severity, setSeverity] = useState<"LOW" | "MEDIUM" | "HIGH">("MEDIUM");

  useEffect(() => {
    setNotes(medicalNotes ?? "");
    setDraftAllergies(allergies);
  }, [medicalNotes, allergies]);

  const save = api.customers.updateMedical.useMutation({
    onSuccess: () => utils.customers.get.invalidate({ customerId }),
  });

  if (!canView) {
    return (
      <div className="mt-3">
        <EmptyState
          title="Not visible"
          description="You don't have permission to view medical information."
        />
      </div>
    );
  }

  return (
    <Card className="mt-3 max-w-lg">
      <CardHeader>
        <CardTitle>Medical information</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Textarea
          rows={3}
          placeholder="Medical notes…"
          value={notes}
          disabled={!canManage}
          onChange={(e) => setNotes(e.target.value)}
        />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Allergies</p>
          {draftAllergies.length === 0 ? (
            <p className="text-muted-foreground text-sm">No known allergies.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {draftAllergies.map((a, i) => (
                <li
                  key={`${a.allergen}-${i}`}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="flex items-center gap-2">
                    {a.allergen}
                    {a.severity && (
                      <Badge variant={a.severity === "HIGH" ? "destructive" : "secondary"}>
                        {a.severity}
                      </Badge>
                    )}
                  </span>
                  {canManage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setDraftAllergies(draftAllergies.filter((_, di) => di !== i))}
                    >
                      <Trash2 className="size-3.5" />
                      <span className="sr-only">Remove {a.allergen}</span>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <div className="flex items-end gap-2">
              <Input
                placeholder="Allergen"
                value={allergen}
                onChange={(e) => setAllergen(e.target.value)}
                className="flex-1"
              />
              <Select value={severity} onValueChange={(v) => setSeverity(v as typeof severity)}>
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                disabled={!allergen}
                onClick={() => {
                  setDraftAllergies([...draftAllergies, { allergen, severity, note: null }]);
                  setAllergen("");
                }}
              >
                Add
              </Button>
            </div>
          )}
        </div>

        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(save.error)}</AlertDescription>
          </Alert>
        )}
      </CardContent>
      {canManage && (
        <CardFooter className="justify-end">
          <Button
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                customerId,
                medicalNotes: notes || undefined,
                allergies: draftAllergies.map((a) => ({
                  allergen: a.allergen,
                  severity: a.severity ?? undefined,
                  note: a.note ?? undefined,
                })),
              })
            }
          >
            {save.isPending ? "Saving…" : "Save changes"}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
