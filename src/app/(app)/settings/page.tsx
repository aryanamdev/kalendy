"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FormField } from "@/components/layout/form-field";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { updateOrganizationSchema } from "@/features/organizations/schemas";

const DIGEST_OPTIONS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "off", label: "Off" },
] as const;

export default function SettingsPage() {
  const utils = api.useUtils();
  const org = api.organizations.get.useQuery();
  const settings = api.settings.get.useQuery();
  const canUpdate = org.data?.permissions.includes("organization:update") ?? false;
  const canUpdateSettings = org.data?.permissions.includes("settings:update") ?? false;

  const form = useForm({
    resolver: zodResolver(updateOrganizationSchema),
    defaultValues: { name: "", slug: "", timezone: "UTC", defaultCurrency: "USD" },
  });

  useEffect(() => {
    if (org.data) {
      form.reset({
        name: org.data.name,
        slug: org.data.slug,
        timezone: org.data.timezone,
        defaultCurrency: org.data.defaultCurrency,
        description: org.data.description ?? "",
        brandColor: org.data.brandColor ?? "",
        logoUrl: org.data.logoUrl ?? "",
        coverImageUrl: org.data.coverImageUrl ?? "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.data]);

  const updateOrg = api.organizations.update.useMutation({
    onSuccess: () => utils.organizations.get.invalidate(),
  });
  const updateSettings = api.settings.update.useMutation({
    onSuccess: () => utils.settings.get.invalidate(),
  });

  if (org.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full max-w-lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Organization profile and preferences." />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Organization profile</CardTitle>
        </CardHeader>
        <form onSubmit={form.handleSubmit((values) => updateOrg.mutate(values))}>
          <CardContent className="flex flex-col gap-4">
            <FormField
              id="org-name"
              label="Business name"
              error={form.formState.errors.name?.message}
            >
              <Input id="org-name" disabled={!canUpdate} {...form.register("name")} />
            </FormField>
            <FormField id="org-slug" label="Slug" error={form.formState.errors.slug?.message}>
              <Input id="org-slug" disabled={!canUpdate} {...form.register("slug")} />
            </FormField>
            <FormField
              id="org-timezone"
              label="Timezone"
              error={form.formState.errors.timezone?.message}
            >
              <Input id="org-timezone" disabled={!canUpdate} {...form.register("timezone")} />
            </FormField>
            <FormField
              id="org-currency"
              label="Default currency"
              error={form.formState.errors.defaultCurrency?.message}
            >
              <Input
                id="org-currency"
                disabled={!canUpdate}
                {...form.register("defaultCurrency")}
              />
            </FormField>
            <FormField
              id="org-description"
              label="Description"
              error={form.formState.errors.description?.message}
            >
              <Textarea
                id="org-description"
                rows={3}
                disabled={!canUpdate}
                {...form.register("description")}
              />
            </FormField>
            <FormField
              id="org-logo-url"
              label="Logo URL"
              error={form.formState.errors.logoUrl?.message}
            >
              <Input id="org-logo-url" disabled={!canUpdate} {...form.register("logoUrl")} />
            </FormField>
            <FormField
              id="org-cover-url"
              label="Cover image URL"
              error={form.formState.errors.coverImageUrl?.message}
            >
              <Input id="org-cover-url" disabled={!canUpdate} {...form.register("coverImageUrl")} />
            </FormField>
            <FormField
              id="org-brand-color"
              label="Brand color"
              error={form.formState.errors.brandColor?.message}
            >
              <div className="flex items-center gap-2">
                <Input
                  id="org-brand-color"
                  placeholder="#0EA5A4"
                  disabled={!canUpdate}
                  {...form.register("brandColor")}
                />
                {form.watch("brandColor") &&
                  /^#[0-9a-fA-F]{6}$/.test(form.watch("brandColor") ?? "") && (
                    <span
                      className="size-6 shrink-0 rounded-full border"
                      style={{ backgroundColor: form.watch("brandColor") ?? undefined }}
                      aria-hidden
                    />
                  )}
              </div>
            </FormField>
            {updateOrg.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(updateOrg.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          {canUpdate && (
            <CardFooter>
              <Button type="submit" disabled={updateOrg.isPending} className="ml-auto">
                {updateOrg.isPending ? "Saving…" : "Save changes"}
              </Button>
            </CardFooter>
          )}
        </form>
      </Card>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <CardDescription>
            How often you get a summary email for this organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            value={settings.data?.digestFrequency ?? "weekly"}
            disabled={!canUpdateSettings}
            onValueChange={(v) =>
              updateSettings.mutate({ digestFrequency: v as "daily" | "weekly" | "off" })
            }
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIGEST_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>
    </div>
  );
}
