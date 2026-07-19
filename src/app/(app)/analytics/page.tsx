"use client";

import { useMemo, useState } from "react";
import { Download, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

function money(minor: number): string {
  return (minor / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(n: number): string {
  return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function BarRow({
  label,
  value,
  max,
  formatted,
}: {
  label: string;
  value: number;
  max: number;
  formatted: string;
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-32 shrink-0 truncate">{label}</span>
      <div className="bg-muted h-5 flex-1 overflow-hidden rounded">
        <div className="bg-primary h-full rounded" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-muted-foreground w-20 shrink-0 text-right text-xs">{formatted}</span>
    </div>
  );
}

export default function AnalyticsPage() {
  const locations = api.locations.list.useQuery();
  const [locationId, setLocationId] = useState("");
  const activeLocationId =
    locationId || locations.data?.find((l) => l.isPrimary)?.id || locations.data?.[0]?.id || "";
  const [from, setFrom] = useState(daysAgoIso(29));
  const [to, setTo] = useState(todayIso());

  const range = { locationId: activeLocationId, from, to };
  const enabled = !!activeLocationId;

  const revenue = api.analytics.revenueByDay.useQuery(range, { enabled });
  const topServices = api.analytics.topServices.useQuery(range, { enabled });
  const topStaff = api.analytics.topStaff.useQuery(range, { enabled });
  const paymentMix = api.analytics.paymentMethodMix.useQuery(range, { enabled });
  const growth = api.analytics.customerGrowth.useQuery(range, { enabled });
  const inventory = api.analytics.inventorySnapshot.useQuery(
    { locationId: activeLocationId },
    { enabled },
  );
  const profit = api.analytics.grossProfit.useQuery(range, { enabled });
  const forecast = api.analytics.revenueForecast.useQuery(
    { locationId: activeLocationId },
    { enabled },
  );
  const insights = api.ai.generateBusinessInsights.useMutation();

  const totalRevenue = useMemo(
    () => revenue.data?.reduce((s, d) => s + d.revenueMinor, 0) ?? 0,
    [revenue.data],
  );
  const maxDayRevenue = useMemo(
    () => Math.max(1, ...(revenue.data?.map((d) => d.revenueMinor) ?? [1])),
    [revenue.data],
  );
  const maxServiceRevenue = useMemo(
    () => Math.max(1, ...(topServices.data?.map((s) => s.revenueMinor) ?? [1])),
    [topServices.data],
  );
  const maxStaffRevenue = useMemo(
    () => Math.max(1, ...(topStaff.data?.map((s) => s.revenueMinor) ?? [1])),
    [topStaff.data],
  );
  const maxMethodRevenue = useMemo(
    () => Math.max(1, ...(paymentMix.data?.map((m) => m.revenueMinor) ?? [1])),
    [paymentMix.data],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analytics"
        description="Revenue, services, staff, payments, and inventory at a glance."
      />

      <div className="flex flex-wrap items-end gap-3">
        <Select
          value={activeLocationId}
          onValueChange={(v) => setLocationId(v as string)}
          items={locations.data?.map((l) => ({ label: l.name, value: l.id }))}
        >
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Location" />
          </SelectTrigger>
          <SelectContent>
            {locations.data?.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          className="w-40"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        <Button
          variant="outline"
          onClick={() =>
            downloadCsv(`revenue-${from}-to-${to}.csv`, [
              ["date", "revenue"],
              ...(revenue.data ?? []).map((d) => [d.date, (d.revenueMinor / 100).toFixed(2)]),
            ])
          }
        >
          <Download className="size-3.5" />
          Export revenue CSV
        </Button>
      </div>

      {!enabled ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Revenue</p>
                <p className="text-xl font-medium">{money(totalRevenue)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Gross profit</p>
                <p className="text-xl font-medium">
                  {profit.data ? money(profit.data.grossProfitMinor) : "—"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">New customers</p>
                <p className="text-xl font-medium">
                  {growth.data?.current ?? "—"}
                  {growth.data && (
                    <span className="text-muted-foreground ml-1 text-xs">
                      ({growth.data.growthPercent >= 0 ? "+" : ""}
                      {growth.data.growthPercent.toFixed(0)}%)
                    </span>
                  )}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-xs">Inventory value</p>
                <p className="text-xl font-medium">
                  {inventory.data ? money(inventory.data.valueMinor) : "—"}
                </p>
                {inventory.data && inventory.data.lowStockCount > 0 && (
                  <p className="text-destructive text-xs">
                    {inventory.data.lowStockCount} low stock
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex flex-col gap-3 pt-6">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">AI insights</p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={insights.isPending}
                  onClick={() => insights.mutate({ locationId: activeLocationId, from, to })}
                >
                  <Sparkles className="size-3.5" />
                  {insights.isPending ? "Thinking…" : "Generate insights"}
                </Button>
              </div>
              {insights.error && (
                <Alert variant="destructive">
                  <AlertDescription>{getErrorMessage(insights.error)}</AlertDescription>
                </Alert>
              )}
              {insights.data && <p className="text-sm whitespace-pre-wrap">{insights.data}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3 pt-6">
              <p className="text-sm font-medium">Revenue by day</p>
              <div className="flex h-32 items-end gap-1">
                {revenue.data?.map((d) => (
                  <div
                    key={d.date}
                    className="bg-primary min-w-1 flex-1 rounded-t"
                    style={{
                      height: `${Math.max(2, Math.round((d.revenueMinor / maxDayRevenue) * 100))}%`,
                    }}
                    title={`${d.date}: ${money(d.revenueMinor)}`}
                  />
                ))}
              </div>
              <p className="text-muted-foreground text-xs">
                30-day average {forecast.data ? money(forecast.data.avgDailyRevenueMinor) : "—"}/day
                — projected next 30 days:{" "}
                {forecast.data ? money(forecast.data.projected30DayMinor) : "—"} (estimate)
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="flex flex-col gap-3 pt-6">
                <p className="text-sm font-medium">Top services</p>
                {topServices.data?.length === 0 && (
                  <p className="text-muted-foreground text-sm">No data yet.</p>
                )}
                {topServices.data?.slice(0, 8).map((s) => (
                  <BarRow
                    key={s.serviceId}
                    label={s.name}
                    value={s.revenueMinor}
                    max={maxServiceRevenue}
                    formatted={money(s.revenueMinor)}
                  />
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-3 pt-6">
                <p className="text-sm font-medium">Top staff</p>
                {topStaff.data?.length === 0 && (
                  <p className="text-muted-foreground text-sm">No data yet.</p>
                )}
                {topStaff.data?.slice(0, 8).map((s) => (
                  <BarRow
                    key={s.staffId}
                    label={s.name}
                    value={s.revenueMinor}
                    max={maxStaffRevenue}
                    formatted={money(s.revenueMinor)}
                  />
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex flex-col gap-3 pt-6">
              <p className="text-sm font-medium">Payment method mix</p>
              {paymentMix.data?.length === 0 && (
                <p className="text-muted-foreground text-sm">No data yet.</p>
              )}
              {paymentMix.data?.map((m) => (
                <BarRow
                  key={m.method}
                  label={m.method}
                  value={m.revenueMinor}
                  max={maxMethodRevenue}
                  formatted={money(m.revenueMinor)}
                />
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Service</TableHead>
                    <TableHead>Count</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {topServices.data?.map((s) => (
                    <TableRow key={s.serviceId}>
                      <TableCell>{s.name}</TableCell>
                      <TableCell>{s.count}</TableCell>
                      <TableCell className="text-right">{money(s.revenueMinor)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
