"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES } from "@/features/files/schemas";

type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

/**
 * Pre-launch audit (2026-07-18): the upload backend (presigned S3 URL → PUT → confirm, with
 * MIME-sniff verification server-side) was fully built but nothing in the UI ever called it.
 * One shared widget so every feature that attaches files (customer files/photos, staff
 * documents, ...) goes through the same upload path instead of each reimplementing it.
 */
export function FileUploadButton({
  onUploaded,
  label = "Upload file",
}: {
  onUploaded: (file: { id: string; filename: string }) => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const createUploadUrl = api.files.createUploadUrl.useMutation();
  const confirmUpload = api.files.confirmUpload.useMutation();

  async function handleFile(file: File) {
    setError(null);

    if (!ALLOWED_MIME_TYPES.includes(file.type as AllowedMimeType)) {
      setError(`Unsupported file type: ${file.type || "unknown"}.`);
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError(`File is too large (max ${Math.round(MAX_FILE_SIZE_BYTES / 1024 / 1024)}MB).`);
      return;
    }

    setIsUploading(true);
    try {
      const { uploadUrl, fileId } = await createUploadUrl.mutateAsync({
        filename: file.name,
        mimeType: file.type as AllowedMimeType,
        sizeBytes: file.size,
      });

      const putResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putResponse.ok) {
        throw new Error("Upload to storage failed.");
      }

      const confirmed = await confirmUpload.mutateAsync({ fileId });
      onUploaded({ id: confirmed.id, filename: confirmed.originalFilename });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept={ALLOWED_MIME_TYPES.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isUploading}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="size-3.5" />
        {isUploading ? "Uploading…" : label}
      </Button>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
