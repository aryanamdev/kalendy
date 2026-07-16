"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { createOrganizationSchema } from "@/features/organizations/schemas";

export default function OnboardingPage() {
  const router = useRouter();
  const utils = api.useUtils();
  const me = api.auth.me.useQuery();

  const form = useForm({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: { name: "", timezone: "UTC", defaultCurrency: "USD" },
  });
  const createOrg = api.organizations.create.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push("/team");
      router.refresh();
    },
  });
  const switchActive = api.organizations.switchActive.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push("/team");
      router.refresh();
    },
  });

  if (me.isLoading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const memberships = me.data?.memberships ?? [];

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-12">
      {memberships.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Choose an organization</CardTitle>
            <CardDescription>Pick which business you want to work in.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {memberships.map((m) => (
              <Button
                key={m.organizationId}
                variant="outline"
                className="justify-start"
                disabled={switchActive.isPending}
                onClick={() => switchActive.mutate({ organizationId: m.organizationId })}
              >
                {m.organization.name}
              </Button>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {memberships.length > 0 ? "Or create a new business" : "Set up your business"}
          </CardTitle>
          {memberships.length === 0 && (
            <CardDescription>
              This is the business you&apos;ll run from Appointment OS.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {!me.data?.emailVerified ? (
            <Alert>
              <AlertDescription>
                Verify your email before creating an organization. Check your inbox for the link.
              </AlertDescription>
            </Alert>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={form.handleSubmit((values) => createOrg.mutate(values))}
            >
              <FormField
                id="name"
                label="Business name"
                error={form.formState.errors.name?.message}
              >
                <Input id="name" autoComplete="organization" {...form.register("name")} />
              </FormField>
              {createOrg.error && (
                <Alert variant="destructive">
                  <AlertDescription>{getErrorMessage(createOrg.error)}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" disabled={createOrg.isPending} className="w-full">
                {createOrg.isPending ? "Creating…" : "Create organization"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
