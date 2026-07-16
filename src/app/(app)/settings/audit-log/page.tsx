"use client";

import { useState } from "react";
import { Download, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function AuditLogPage() {
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [history, setHistory] = useState<string[]>([]);
  const list = api.auditLogs.list.useQuery({ cursor, limit: 25 });
  const exportLogs = api.auditLogs.export.useMutation({
    onSuccess: (data) => {
      const blob = new Blob([data.csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Audit Log"
        description="Every security-relevant action taken in this organization."
        action={
          <Button
            variant="outline"
            disabled={exportLogs.isPending}
            onClick={() => exportLogs.mutate()}
          >
            <Download className="size-3.5" />
            {exportLogs.isPending ? "Exporting…" : "Export CSV"}
          </Button>
        }
      />

      {exportLogs.error && (
        <Alert variant="destructive">
          <AlertDescription>{getErrorMessage(exportLogs.error)}</AlertDescription>
        </Alert>
      )}

      {list.isLoading ? (
        <div className="flex flex-col gap-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : list.data?.rows.length === 0 ? (
        <EmptyState icon={ScrollText} title="No activity yet" />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data?.rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-muted-foreground text-xs">
                    {new Date(row.createdAt).toLocaleString()}
                  </TableCell>
                  <TableCell>{row.actorName}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{row.action}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {row.entityType} · {row.entityId.slice(0, 8)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex justify-center">
            {list.data?.nextCursor ? (
              <Button
                variant="outline"
                onClick={() => {
                  setHistory((h) => [...h, cursor ?? ""]);
                  setCursor(list.data!.nextCursor);
                }}
              >
                Load more
              </Button>
            ) : history.length > 0 ? (
              <Button
                variant="ghost"
                onClick={() => {
                  const prev = [...history];
                  const last = prev.pop();
                  setHistory(prev);
                  setCursor(last || undefined);
                }}
              >
                Back to start
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
