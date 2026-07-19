"use client";

import { useState } from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileUploadButton } from "@/components/files/file-upload-button";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

interface Note {
  id: string;
  body: string;
  pinned: boolean;
  createdAt: Date | string;
}
interface FileRow {
  id: string;
  category: string | null;
  file: { originalFilename: string };
}
interface ColorFormula {
  id: string;
  name: string;
  formula: string;
  notes: string | null;
  createdAt: Date | string;
}
interface ConsentForm {
  id: string;
  title: string;
  status: "PENDING" | "SIGNED" | "EXPIRED";
  createdAt: Date | string;
}

export function RecordsTab({
  customerId,
  notes,
  files,
  colorFormulas,
  consentForms,
  canManage,
}: {
  customerId: string;
  notes: Note[];
  files: FileRow[];
  colorFormulas: ColorFormula[];
  consentForms: ConsentForm[];
  canManage: boolean;
}) {
  return (
    <div className="mt-3 flex max-w-lg flex-col gap-6">
      <NotesSection customerId={customerId} notes={notes} canManage={canManage} />
      <ColorFormulasSection
        customerId={customerId}
        colorFormulas={colorFormulas}
        canManage={canManage}
      />
      <ConsentFormsSection
        customerId={customerId}
        consentForms={consentForms}
        canManage={canManage}
      />
      <FilesSection customerId={customerId} files={files} canManage={canManage} />
    </div>
  );
}

function NotesSection({
  customerId,
  notes,
  canManage,
}: {
  customerId: string;
  notes: Note[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [body, setBody] = useState("");
  const add = api.customers.addNote.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setBody("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ customerId, body, pinned: false });
            }}
          >
            <Textarea
              rows={2}
              placeholder="Add a note…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
            />
            <Button type="submit" size="sm" className="self-end" disabled={add.isPending}>
              {add.isPending ? "Adding…" : "Add note"}
            </Button>
          </form>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        {notes.length === 0 ? (
          <p className="text-muted-foreground text-sm">No notes yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {notes.map((n) => (
              <li key={n.id} className="text-sm">
                <p>{n.body}</p>
                <p className="text-muted-foreground text-xs">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ColorFormulasSection({
  customerId,
  colorFormulas,
  canManage,
}: {
  customerId: string;
  colorFormulas: ColorFormula[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [name, setName] = useState("");
  const [formula, setFormula] = useState("");
  const add = api.customers.addColorFormula.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setName("");
      setFormula("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Color formulas</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ customerId, name, formula });
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <Input
                placeholder="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                placeholder="Formula"
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                required
              />
            </div>
            <Button type="submit" size="sm" className="self-end" disabled={add.isPending}>
              {add.isPending ? "Adding…" : "Add formula"}
            </Button>
          </form>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        {colorFormulas.length === 0 ? (
          <p className="text-muted-foreground text-sm">No color formulas recorded.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {colorFormulas.map((c) => (
              <li key={c.id} className="text-sm">
                <p className="font-medium">{c.name}</p>
                <p className="text-muted-foreground">{c.formula}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ConsentFormsSection({
  customerId,
  consentForms,
  canManage,
}: {
  customerId: string;
  consentForms: ConsentForm[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const [title, setTitle] = useState("");
  const add = api.customers.addConsentForm.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ customerId });
      setTitle("");
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Consent forms</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ customerId, title, status: "PENDING" });
            }}
          >
            <Input
              placeholder="Form title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <Button type="submit" size="sm" disabled={add.isPending}>
              {add.isPending ? "Adding…" : "Add"}
            </Button>
          </form>
        )}
        {add.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(add.error)}</AlertDescription>
          </Alert>
        )}
        {consentForms.length === 0 ? (
          <p className="text-muted-foreground text-sm">No consent forms on file.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {consentForms.map((c) => (
              <li key={c.id} className="flex items-center justify-between text-sm">
                {c.title}
                <Badge variant={c.status === "SIGNED" ? "outline" : "secondary"}>{c.status}</Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function FilesSection({
  customerId,
  files,
  canManage,
}: {
  customerId: string;
  files: FileRow[];
  canManage: boolean;
}) {
  const utils = api.useUtils();
  const addFile = api.customers.addFile.useMutation({
    onSuccess: () => utils.customers.get.invalidate({ customerId }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Files & photos</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canManage && (
          <FileUploadButton
            label="Upload file"
            onUploaded={(file) => addFile.mutate({ customerId, fileId: file.id })}
          />
        )}
        {addFile.error && (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(addFile.error)}</AlertDescription>
          </Alert>
        )}
        {files.length === 0 ? (
          <p className="text-muted-foreground text-sm">No files attached.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.id} className="flex items-center gap-2 text-sm">
                <Paperclip className="size-3.5" />
                {f.file.originalFilename}
                {f.category && <Badge variant="secondary">{f.category}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
