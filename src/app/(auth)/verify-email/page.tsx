"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailForm />
    </Suspense>
  );
}

function VerifyEmailForm() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"pending" | "success" | "error">("pending");
  const [error, setError] = useState<string | null>(null);
  const attempted = useRef(false);
  const verifyEmail = api.auth.verifyEmail.useMutation();
  const resend = api.auth.resendVerification.useMutation();

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    verifyEmail.mutate(
      { token },
      {
        onSuccess: () => setState("success"),
        onError: (err) => {
          setError(getErrorMessage(err));
          setState("error");
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verify your email</CardTitle>
      </CardHeader>
      <CardContent>
        {!token && <CardDescription>This link is missing a verification token.</CardDescription>}
        {token && state === "pending" && <CardDescription>Verifying…</CardDescription>}
        {state === "success" && (
          <div className="flex flex-col gap-4">
            <CardDescription>Your email is verified.</CardDescription>
            <Button nativeButton={false} render={<Link href="/" />}>
              Continue
            </Button>
          </div>
        )}
        {state === "error" && (
          <div className="flex flex-col gap-4">
            <CardDescription>{error ?? "This link is invalid or expired."}</CardDescription>
            <Button
              variant="outline"
              disabled={resend.isPending || resend.isSuccess}
              onClick={() => resend.mutate()}
            >
              {resend.isSuccess
                ? "New link sent"
                : resend.isPending
                  ? "Sending…"
                  : "Send a new link"}
            </Button>
            {resend.error && (
              <CardDescription className="text-destructive">
                {getErrorMessage(resend.error)}
              </CardDescription>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
