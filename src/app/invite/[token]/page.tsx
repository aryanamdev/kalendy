"use client";

import { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";

export default function AcceptInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const me = api.auth.me.useQuery(undefined, { retry: false });
  const utils = api.useUtils();

  const accept = api.members.acceptInvite.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push("/team");
      router.refresh();
    },
  });

  return (
    <div className="bg-muted/30 flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Join organization</CardTitle>
          <CardDescription>You&apos;ve been invited to Appointment OS.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {me.isLoading && <Skeleton className="h-9 w-full" />}

          {!me.isLoading && me.isError && (
            <>
              <p className="text-muted-foreground text-sm">
                Sign in or create an account to accept.
              </p>
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  nativeButton={false}
                  render={<Link href={`/login?redirect=/invite/${token}`} />}
                >
                  Sign in
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  nativeButton={false}
                  render={<Link href={`/register?redirect=/invite/${token}`} />}
                >
                  Sign up
                </Button>
              </div>
            </>
          )}

          {!me.isLoading && me.data && (
            <>
              {accept.error && (
                <Alert variant="destructive">
                  <AlertDescription>{getErrorMessage(accept.error)}</AlertDescription>
                </Alert>
              )}
              <Button disabled={accept.isPending} onClick={() => accept.mutate({ token })}>
                {accept.isPending ? "Joining…" : "Accept invite"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
