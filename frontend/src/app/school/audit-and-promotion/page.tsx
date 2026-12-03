"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightCircle,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { ClassGroup, PaginatedResponse } from "@/lib/types";

interface AuditLogItem {
  id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  actor_name: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export default function SchoolAuditAndPromotionPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";
  const queryClient = useQueryClient();

  const [sourceClassId, setSourceClassId] = React.useState("");
  const [targetClassId, setTargetClassId] = React.useState("");
  const [auditSearch, setAuditSearch] = React.useState("");
  const [auditPage, setAuditPage] = React.useState(1);

  const classGroupsQuery = useQuery<PaginatedResponse<ClassGroup>>({
    queryKey: ["school", schoolId, "cg-promo"],
    queryFn: () => apiRequest(`/schools/${schoolId}/class-groups?page_size=100`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });
  const classGroups = classGroupsQuery.data?.items || [];

  const auditQuery = useQuery<PaginatedResponse<AuditLogItem>>({
    queryKey: ["school", schoolId, "audit-logs", auditSearch, auditPage],
    queryFn: () => {
      const p = new URLSearchParams({
        page: String(auditPage),
        page_size: "25",
      });
      if (auditSearch.trim()) p.set("q", auditSearch.trim());
      return apiRequest(`/schools/${schoolId}/audit-logs?${p.toString()}`);
    },
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  const promoteMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        promoted_count: number;
        source_class_name: string;
        target_class_name: string;
      }>(`/schools/${schoolId}/enrollments/promote`, {
        method: "POST",
        body: JSON.stringify({
          source_class_group_id: sourceClassId,
          target_class_group_id: targetClassId,
        }),
      }),
    onSuccess: (res) => {
      toast.success(
        `Promoted ${res.promoted_count} student(s) from ${res.source_class_name} to ${res.target_class_name}!`
      );
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "audit-logs"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Promotion failed."
      );
    },
  });

  const logs = auditQuery.data?.items || [];

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={ShieldCheck}
          title="School Administrator access required"
          description="Only School Administrators can run end-of-year class promotions and inspect school audit logs."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Governance &amp; Academic Rollover
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Audit Logs &amp; Class Promotion
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Promote an entire class arm to the next level in 1 click (preserving
              all historical grades) and inspect every audited school action.
            </p>
          </div>

          {/* 1-Click End-of-Year Class Promotion */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowRightCircle className="h-4 w-4 text-primary" />
                1-Click End-of-Year Class Promotion
              </CardTitle>
              <CardDescription>
                Moves all currently active students from the source arm into the
                target arm while retaining all historical records and enrollments.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!sourceClassId || !targetClassId) {
                    toast.error("Select both source and target classes.");
                    return;
                  }
                  if (
                    !window.confirm(
                      "Promote all active students from the source class to the target class?"
                    )
                  ) {
                    return;
                  }
                  promoteMutation.mutate();
                }}
                className="grid gap-3 sm:grid-cols-3 sm:items-end"
              >
                <div className="space-y-1">
                  <Label className="text-xs">Promote From (Current Arm)</Label>
                  <SelectField
                    value={sourceClassId}
                    onChange={(e) => setSourceClassId(e.target.value)}
                    required
                  >
                    <option value="">Select source class...</option>
                    {classGroups.map((cg) => (
                      <option key={cg.id} value={cg.id}>
                        {cg.year_level_name ? `${cg.year_level_name} — ` : ""}
                        {cg.name}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Promote To (Next Arm)</Label>
                  <SelectField
                    value={targetClassId}
                    onChange={(e) => setTargetClassId(e.target.value)}
                    required
                  >
                    <option value="">Select target class...</option>
                    {classGroups.map((cg) => (
                      <option key={cg.id} value={cg.id}>
                        {cg.year_level_name ? `${cg.year_level_name} — ` : ""}
                        {cg.name}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <Button type="submit" disabled={promoteMutation.isPending}>
                  {promoteMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRightCircle className="h-4 w-4" />
                  )}
                  Promote Class
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* School Audit Log Viewer */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  School Activity &amp; Audit Trail
                </CardTitle>
                <CardDescription>
                  Immutable record of grades, attendance, enrollments, roles, and
                  guardian link decisions.
                </CardDescription>
              </div>
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Filter by action (e.g. grade, attendance)..."
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {auditQuery.isLoading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading audit trail...
                </div>
              ) : logs.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="No audit events match"
                  description="School actions will appear here automatically."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Timestamp</th>
                        <th className="px-3 py-2.5 font-semibold">Action</th>
                        <th className="px-3 py-2.5 font-semibold">Actor</th>
                        <th className="px-3 py-2.5 font-semibold">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {logs.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                            {new Date(ev.created_at).toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {ev.action}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-foreground">
                            {ev.actor_name || "System"}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                            {ev.target_type}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <PaginationBar
                meta={auditQuery.data?.meta}
                onPageChange={setAuditPage}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </PortalShell>
  );
}
