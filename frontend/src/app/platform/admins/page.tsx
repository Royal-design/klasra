"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Mail,
  Send,
  Shield,
  ShieldOff,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { PaginatedResponse } from "@/lib/types";

interface PlatformAdminItem {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

interface PlatformAdminInviteItem {
  id: string;
  email: string;
  full_name: string;
  status: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export default function PlatformAdminsPage() {
  const { user } = useAuth();
  const isPlatformAdmin = Boolean(user?.is_platform_admin);
  const queryClient = useQueryClient();

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [revokeTarget, setRevokeTarget] =
    React.useState<PlatformAdminItem | null>(null);
  const [adminsPage, setAdminsPage] = React.useState(1);
  const [invitesPage, setInvitesPage] = React.useState(1);

  const adminsQuery = useQuery<PaginatedResponse<PlatformAdminItem>>({
    queryKey: ["platform", "admins", adminsPage],
    queryFn: () =>
      apiRequest(`/platform/admins?page=${adminsPage}&page_size=15`),
    enabled: isPlatformAdmin,
  });

  const invitesQuery = useQuery<PaginatedResponse<PlatformAdminInviteItem>>({
    queryKey: ["platform", "admins", "invitations", invitesPage],
    queryFn: () =>
      apiRequest(
        `/platform/admins/invitations?page=${invitesPage}&page_size=15`
      ),
    enabled: isPlatformAdmin,
  });

  const admins = adminsQuery.data?.items || [];
  const invites = invitesQuery.data?.items || [];

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["platform", "admins"] });
  };

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest<PlatformAdminInviteItem>("/platform/admins/invitations", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
        }),
      }),
    onSuccess: (created) => {
      toast.success(`Invitation email sent to ${created.email}.`);
      setFullName("");
      setEmail("");
      invalidateAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not send invitation."
      );
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      apiRequest(`/platform/admins/invitations/${invitationId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Invitation revoked.");
      invalidateAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not revoke invitation."
      );
    },
  });

  const revokeAdminMutation = useMutation({
    mutationFn: (userId: string) =>
      apiRequest(`/platform/admins/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Platform Administrator access revoked.");
      setRevokeTarget(null);
      invalidateAll();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not revoke Platform Admin."
      );
      setRevokeTarget(null);
    },
  });

  return (
    <PortalShell>
      {!isPlatformAdmin ? (
        <EmptyState
          icon={Shield}
          title="Platform Administrator access required"
          description="Only Platform Administrators can invite or manage other Platform Administrators."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Platform Governance
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Platform Administrators
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Invite trusted co-administrators by email to manage schools and
              platform operations. Every grant and revocation is audited.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Invite Form */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserPlus className="h-4 w-4 text-primary" />
                  Invite Platform Admin
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (fullName.trim().length < 2) {
                      toast.error("Full name must be at least 2 characters.");
                      return;
                    }
                    if (!email.trim()) {
                      toast.error("Email address is required.");
                      return;
                    }
                    inviteMutation.mutate();
                  }}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="pa-name">Full name</Label>
                    <Input
                      id="pa-name"
                      required
                      placeholder="e.g. Chinedu Eze"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pa-email">Email address</Label>
                    <Input
                      id="pa-email"
                      type="email"
                      required
                      placeholder="ops@klasra.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    We will email a single-use activation link (valid for 72 hours)
                    so they can set their own password securely.
                  </p>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={inviteMutation.isPending}
                  >
                    {inviteMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Send Platform Admin Invite
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Active Platform Admins */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">
                  Active Platform Admins ({admins.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {adminsQuery.isLoading ? (
                  <CardListSkeleton rows={2} />
                ) : (
                  admins.map((admin) => {
                    const isSelf = admin.id === user?.id;
                    return (
                      <div
                        key={admin.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {admin.full_name}
                            </p>
                            {isSelf && <Badge variant="default">You</Badge>}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {admin.email}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="success">Active</Badge>
                          {!isSelf && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={admins.length <= 1}
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() => setRevokeTarget(admin)}
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <PaginationBar
                  meta={adminsQuery.data?.meta}
                  onPageChange={setAdminsPage}
                />
              </CardContent>
            </Card>
          </div>

          {/* Invitations Log */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4 text-primary" />
                Platform Admin Invitations ({invitesQuery.data?.meta.total ?? invites.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {invitesQuery.isLoading ? (
                <CardListSkeleton rows={2} />
              ) : invites.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No platform administrator invitations have been sent yet.
                </p>
              ) : (
                invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        {inv.full_name}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({inv.email})
                        </span>
                      </p>
                      <p className="text-muted-foreground">
                        Sent {new Date(inv.created_at).toLocaleString()} · Expires{" "}
                        {new Date(inv.expires_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          inv.status === "accepted"
                            ? "success"
                            : inv.status === "pending"
                              ? "accent"
                              : "outline"
                        }
                      >
                        {inv.status}
                      </Badge>
                      {inv.status === "pending" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={revokeInviteMutation.isPending}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => revokeInviteMutation.mutate(inv.id)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
              <PaginationBar
                meta={invitesQuery.data?.meta}
                onPageChange={setInvitesPage}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title="Revoke Platform Admin access?"
        description={
          revokeTarget
            ? `Remove Platform Administrator privileges from ${revokeTarget.full_name} (${revokeTarget.email})? All their active sessions will be signed out immediately.`
            : ""
        }
        confirmLabel="Revoke Access"
        variant="destructive"
        isPending={revokeAdminMutation.isPending}
        onConfirm={() => {
          if (revokeTarget) revokeAdminMutation.mutate(revokeTarget.id);
        }}
      />
    </PortalShell>
  );
}
