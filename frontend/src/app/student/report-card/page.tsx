"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, Loader2 } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import {
  ReportCardSheet,
  type ReportCardData,
} from "@/components/report-cards/report-card-sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";

export default function StudentReportCardPage() {
  const { activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";

  const reportQuery = useQuery<ReportCardData>({
    queryKey: ["student", "me", "report-card"],
    queryFn: () => apiRequest("/students/me/report-card"),
    enabled: isStudent,
  });

  return (
    <PortalShell>
      {!isStudent ? (
        <EmptyState
          icon={Award}
          title="Student access required"
          description="Sign in with an active Student account to view and print your official term report card."
        />
      ) : (
        <div className="space-y-6">
          <div className="print:hidden">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Official Term Summary
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              My Term Report Card
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              View your weighted subject averages, attendance rate, affective
              ratings, and teacher remarks.
            </p>
          </div>

          {reportQuery.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating your report card...
            </div>
          ) : !reportQuery.data ? (
            <EmptyState
              icon={Award}
              title="No report card available yet"
              description="Your term report card will appear once your school configures a term and publishes grades."
            />
          ) : (
            <ReportCardSheet report={reportQuery.data} />
          )}
        </div>
      )}
    </PortalShell>
  );
}
