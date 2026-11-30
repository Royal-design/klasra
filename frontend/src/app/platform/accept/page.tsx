"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Shield } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { extractFieldErrors, staffAcceptSchema } from "@/lib/validation";

function PlatformAcceptForm() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const [activated, setActivated] = React.useState(false);

  if (!token) {
    return (
      <div className="space-y-4 rounded-2xl border border-destructive/25 bg-destructive/5 p-5 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
        <p className="text-sm font-semibold text-foreground">
          Invalid or missing invitation link
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Open the activation link directly from your Klasra Platform
          Administrator invitation email.
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Back to Sign In</Link>
        </Button>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = staffAcceptSchema.safeParse({
      token,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      await apiRequest("/platform/admins/invitations/accept", {
        method: "POST",
        body: JSON.stringify({
          token: parsed.data.token,
          password: parsed.data.password,
        }),
      });
      setActivated(true);
      toast.success("Platform Administrator access activated!");
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Invitation link is invalid or expired."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (activated) {
    return (
      <div className="space-y-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <p className="text-sm font-bold text-foreground">
          Platform Admin account ready
        </p>
        <p className="text-xs text-muted-foreground">
          You can now sign in to manage schools and platform operations.
        </p>
        <Button asChild className="w-full">
          <Link href="/login">Sign In Now</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pa-new-pw">Choose password (or enter existing password)</Label>
        <PasswordInput
          id="pa-new-pw"
          required
          minLength={12}
          autoComplete="new-password"
          placeholder="Minimum 12 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {fieldErrors.password && (
          <p className="text-xs text-destructive">{fieldErrors.password}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pa-confirm-pw">Confirm password</Label>
        <PasswordInput
          id="pa-confirm-pw"
          required
          minLength={12}
          autoComplete="new-password"
          placeholder="Re-enter password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        {fieldErrors.confirmPassword && (
          <p className="text-xs text-destructive">
            {fieldErrors.confirmPassword}
          </p>
        )}
      </div>

      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Shield className="h-4 w-4" />
        )}
        Activate Platform Admin Access
      </Button>
    </form>
  );
}

export default function PlatformAcceptPage() {
  return (
    <AuthShell
      badge="Platform Operations"
      title="Accept Platform Admin Invitation"
      subtitle="Set a strong password to activate your Klasra Platform Administrator access."
    >
      <React.Suspense
        fallback={
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading invitation...
          </div>
        }
      >
        <PlatformAcceptForm />
      </React.Suspense>
    </AuthShell>
  );
}
