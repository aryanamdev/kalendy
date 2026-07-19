"use client";

import { useState } from "react";
import { FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { FormField } from "@/components/layout/form-field";
import { EmptyState } from "@/components/layout/empty-state";
import { FileUploadButton } from "@/components/files/file-upload-button";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface StaffDocument {
  id: string;
  documentType: string;
  expiresAt: Date | string | null;
  file: { originalFilename: string };
}

export function DocumentsTab({
  staffId,
  documents,
  canUpdate,
}: {
  staffId: string;
  documents: StaffDocument[];
  canUpdate: boolean;
}) {
  const utils = api.useUtils();
  const [documentType, setDocumentType] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const add = api.staff.addDocument.useMutation({
    onSuccess: async () => {
      await utils.staff.get.invalidate({ staffId });
      setDocumentType("");
      setExpiresAt("");
    },
  });
  const remove = api.staff.removeDocument.useMutation({
    onSuccess: () => utils.staff.get.invalidate({ staffId }),
  });

  return (
    <Card className="mt-3 max-w-lg">
      <CardContent className="flex flex-col gap-4 pt-4">
        {documents.length === 0 ? (
          <EmptyState icon={FileText} title="No documents on file" className="py-8" />
        ) : (
          <ul className="flex flex-col gap-2">
            {documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {d.documentType}
                  <span className="text-muted-foreground"> · {d.file.originalFilename}</span>
                  {d.expiresAt && (
                    <span className="text-muted-foreground">
                      {" "}
                      · expires{" "}
                      {new Date(d.expiresAt).toLocaleDateString(undefined, { timeZone: "UTC" })}
                    </span>
                  )}
                </span>
                {canUpdate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate({ documentId: d.id })}
                  >
                    <Trash2 className="size-3.5" />
                    <span className="sr-only">Remove document</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canUpdate && (
          <div className="flex flex-col gap-3 border-t pt-4">
            <div className="grid grid-cols-2 gap-2">
              <FormField id="doc-type" label="Document type">
                <Input
                  id="doc-type"
                  placeholder="e.g. License"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value)}
                />
              </FormField>
              <FormField id="doc-expires" label="Expires (optional)">
                <Input
                  id="doc-expires"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </FormField>
            </div>
            <FileUploadButton
              label="Upload document"
              onUploaded={(file) =>
                add.mutate({
                  staffId,
                  fileId: file.id,
                  documentType: documentType || file.filename,
                  expiresAt: expiresAt || undefined,
                })
              }
            />
            {add.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
