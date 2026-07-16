"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { FormField } from "@/components/layout/form-field";
import { api } from "@/lib/trpc/client";
import { getErrorMessage } from "@/lib/trpc/error";
import { registerSchema } from "@/features/auth/schemas";
import { checkPasswordStrength } from "@/lib/password";
import { cn } from "@/lib/utils";

const STRENGTH_LABELS = ["Very weak", "Weak", "Fair", "Good", "Strong"];

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const destination = redirectParam?.startsWith("/") ? redirectParam : "/";
  const utils = api.useUtils();
  const [password, setPassword] = useState("");
  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  const register = api.auth.register.useMutation({
    onSuccess: async () => {
      await utils.invalidate();
      router.push(destination);
      router.refresh();
    },
  });

  const strength = password
    ? checkPasswordStrength(password, [form.getValues("name"), form.getValues("email")])
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>Run your entire business from one platform.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((values) => register.mutate(values))}
        >
          <FormField id="name" label="Full name" error={form.formState.errors.name?.message}>
            <Input id="name" autoComplete="name" {...form.register("name")} />
          </FormField>
          <FormField id="email" label="Email" error={form.formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
          </FormField>
          <FormField id="password" label="Password" error={form.formState.errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              {...form.register("password", { onChange: (e) => setPassword(e.target.value) })}
            />
            {strength && (
              <div className="mt-1 flex flex-col gap-1">
                <div className="bg-muted flex h-1 gap-1 overflow-hidden rounded-full">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className={cn(
                        "h-full flex-1 rounded-full transition-colors",
                        i < strength.score
                          ? strength.score <= 1
                            ? "bg-destructive"
                            : strength.score === 2
                              ? "bg-yellow-500"
                              : "bg-primary"
                          : "bg-transparent",
                      )}
                    />
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">
                  {STRENGTH_LABELS[strength.score]}
                  {strength.warning ? ` — ${strength.warning}` : ""}
                </p>
              </div>
            )}
          </FormField>
          {register.error && (
            <Alert variant="destructive">
              <AlertDescription>{getErrorMessage(register.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={register.isPending} className="w-full">
            {register.isPending ? "Creating account…" : "Create account"}
          </Button>
        </form>
        <p className="text-muted-foreground mt-6 text-center text-sm">
          Already have an account?{" "}
          <Link href="/login" className="text-foreground font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
