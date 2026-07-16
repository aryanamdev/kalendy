"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { FormField } from "@/components/layout/form-field";
import { PageHeader } from "@/components/layout/page-header";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import {
  changePasswordSchema,
  changeEmailSchema,
  verifyMfaEnrollmentSchema,
  disableMfaSchema,
} from "@/features/auth/schemas";

export default function SecuritySettingsPage() {
  const utils = api.useUtils();
  const me = api.auth.me.useQuery();

  const passwordForm = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "" },
  });
  const changePassword = api.auth.changePassword.useMutation({
    onSuccess: () => passwordForm.reset(),
  });

  const emailForm = useForm({
    resolver: zodResolver(changeEmailSchema),
    defaultValues: { newEmail: "", currentPassword: "" },
  });
  const changeEmail = api.auth.changeEmail.useMutation({
    onSuccess: () => emailForm.reset(),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Account & security" />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <form onSubmit={passwordForm.handleSubmit((values) => changePassword.mutate(values))}>
          <CardContent className="flex flex-col gap-4">
            <FormField
              id="current-password"
              label="Current password"
              error={passwordForm.formState.errors.currentPassword?.message}
            >
              <Input
                id="current-password"
                type="password"
                {...passwordForm.register("currentPassword")}
              />
            </FormField>
            <FormField
              id="new-password"
              label="New password"
              error={passwordForm.formState.errors.newPassword?.message}
            >
              <Input id="new-password" type="password" {...passwordForm.register("newPassword")} />
            </FormField>
            {changePassword.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(changePassword.error)}</AlertDescription>
              </Alert>
            )}
            {changePassword.isSuccess && (
              <Alert>
                <AlertDescription>
                  Password updated. Other sessions were signed out.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={changePassword.isPending} className="ml-auto">
              {changePassword.isPending ? "Updating…" : "Update password"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Change email</CardTitle>
          <CardDescription>Current: {me.data?.email}</CardDescription>
        </CardHeader>
        <form onSubmit={emailForm.handleSubmit((values) => changeEmail.mutate(values))}>
          <CardContent className="flex flex-col gap-4">
            <FormField
              id="new-email"
              label="New email"
              error={emailForm.formState.errors.newEmail?.message}
            >
              <Input id="new-email" type="email" {...emailForm.register("newEmail")} />
            </FormField>
            <FormField
              id="email-current-password"
              label="Confirm password"
              error={emailForm.formState.errors.currentPassword?.message}
            >
              <Input
                id="email-current-password"
                type="password"
                {...emailForm.register("currentPassword")}
              />
            </FormField>
            {changeEmail.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(changeEmail.error)}</AlertDescription>
              </Alert>
            )}
            {changeEmail.isSuccess && (
              <Alert>
                <AlertDescription>Check your new inbox to confirm the change.</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={changeEmail.isPending} className="ml-auto">
              {changeEmail.isPending ? "Sending…" : "Send confirmation"}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <MfaCard
        mfaEnabled={me.data?.mfaEnabled ?? false}
        onChanged={() => utils.auth.me.invalidate()}
      />
    </div>
  );
}

function MfaCard({ mfaEnabled, onChanged }: { mfaEnabled: boolean; onChanged: () => void }) {
  const [enrollment, setEnrollment] = useState<{ secret: string; qrCodeDataUrl: string } | null>(
    null,
  );
  const enroll = api.auth.enrollMfa.useMutation({ onSuccess: (data) => setEnrollment(data) });

  const verifyForm = useForm({
    resolver: zodResolver(verifyMfaEnrollmentSchema),
    defaultValues: { code: "" },
  });
  const verify = api.auth.verifyMfaEnrollment.useMutation({
    onSuccess: () => {
      setEnrollment(null);
      onChanged();
    },
  });

  const disableForm = useForm({
    resolver: zodResolver(disableMfaSchema),
    defaultValues: { currentPassword: "" },
  });
  const disable = api.auth.disableMfa.useMutation({ onSuccess: () => onChanged() });

  if (mfaEnabled) {
    return (
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>Enabled on your account.</CardDescription>
        </CardHeader>
        <form onSubmit={disableForm.handleSubmit((values) => disable.mutate(values))}>
          <CardContent className="flex flex-col gap-4">
            <FormField
              id="disable-mfa-password"
              label="Confirm password to disable"
              error={disableForm.formState.errors.currentPassword?.message}
            >
              <Input
                id="disable-mfa-password"
                type="password"
                {...disableForm.register("currentPassword")}
              />
            </FormField>
            {disable.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(disable.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter>
            <Button
              type="submit"
              variant="destructive"
              disabled={disable.isPending}
              className="ml-auto"
            >
              {disable.isPending ? "Disabling…" : "Disable two-factor"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  if (enrollment) {
    return (
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Scan this QR code</CardTitle>
          <CardDescription>Use Google Authenticator, 1Password, or any TOTP app.</CardDescription>
        </CardHeader>
        <form onSubmit={verifyForm.handleSubmit((values) => verify.mutate(values))}>
          <CardContent className="flex flex-col items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- data: URL, Next/Image optimization doesn't apply */}
            <img src={enrollment.qrCodeDataUrl} alt="MFA QR code" width={180} height={180} />
            <p className="text-muted-foreground font-mono text-xs">{enrollment.secret}</p>
            <div className="w-full max-w-40">
              <FormField
                id="mfa-code"
                label="6-digit code"
                error={verifyForm.formState.errors.code?.message}
              >
                <Input id="mfa-code" inputMode="numeric" {...verifyForm.register("code")} />
              </FormField>
            </div>
            {verify.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(verify.error)}</AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={verify.isPending} className="ml-auto">
              {verify.isPending ? "Verifying…" : "Verify & enable"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Two-factor authentication</CardTitle>
        <CardDescription>Add an extra layer of security to your account.</CardDescription>
      </CardHeader>
      <CardFooter>
        <Button disabled={enroll.isPending} onClick={() => enroll.mutate()} className="ml-auto">
          {enroll.isPending ? "Starting…" : "Enable two-factor"}
        </Button>
      </CardFooter>
    </Card>
  );
}
