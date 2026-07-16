"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { loginSchema } from "@/features/auth/schemas";

const mfaSchema = z.object({ code: z.string().length(6, "Enter the 6-digit code.") });

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const oauthError = searchParams.get("error");
  const redirectParam = searchParams.get("redirect");
  const destination = redirectParam?.startsWith("/") ? redirectParam : "/";
  const [mfaToken, setMfaToken] = useState<string | null>(null);

  const utils = api.useUtils();
  const loginForm = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const mfaForm = useForm({ resolver: zodResolver(mfaSchema), defaultValues: { code: "" } });

  const login = api.auth.login.useMutation({
    onSuccess: async (result) => {
      if (result.requiresMfa) {
        setMfaToken(result.mfaToken);
        return;
      }
      await utils.invalidate();
      router.push(destination);
      router.refresh();
    },
  });

  const verifyMfa = api.auth.verifyMfaLogin.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push(destination);
      router.refresh();
    },
  });

  if (mfaToken) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Two-factor authentication</CardTitle>
          <CardDescription>Enter the 6-digit code from your authenticator app.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={mfaForm.handleSubmit((values) =>
              verifyMfa.mutate({ mfaToken, code: values.code }),
            )}
          >
            <FormField
              id="code"
              label="Authentication code"
              error={mfaForm.formState.errors.code?.message}
            >
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                {...mfaForm.register("code")}
              />
            </FormField>
            {verifyMfa.error && (
              <Alert variant="destructive">
                <AlertDescription>{getErrorMessage(verifyMfa.error)}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={verifyMfa.isPending} className="w-full">
              {verifyMfa.isPending ? "Verifying…" : "Verify"}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Welcome back to Appointment OS.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={loginForm.handleSubmit((values) => login.mutate(values))}
        >
          {oauthError === "VerifyOriginalAccountFirst" && (
            <Alert variant="destructive">
              <AlertDescription>
                An account with this email already exists. Sign in with your password and verify
                your email before using Google.
              </AlertDescription>
            </Alert>
          )}
          <FormField id="email" label="Email" error={loginForm.formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...loginForm.register("email")} />
          </FormField>
          <FormField
            id="password"
            label="Password"
            error={loginForm.formState.errors.password?.message}
          >
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...loginForm.register("password")}
            />
          </FormField>
          <div className="-mt-1 text-right">
            <Link href="/forgot-password" className="text-muted-foreground text-xs hover:underline">
              Forgot password?
            </Link>
          </div>
          {login.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(login.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={login.isPending} className="w-full">
            {login.isPending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <p className="text-muted-foreground mt-6 text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="text-foreground font-medium hover:underline">
            Sign up
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
