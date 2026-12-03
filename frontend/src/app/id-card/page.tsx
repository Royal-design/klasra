"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Loader2, Printer } from "lucide-react";
import {
  IdCardVisual,
  type IdCardData,
} from "@/components/id-cards/id-card-visual";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";

export default function MyIdCardPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;

  const cardQuery = useQuery<IdCardData>({
    queryKey: ["me", "id-card", schoolId],
    queryFn: () =>
      apiRequest(
        schoolId ? `/me/id-card?school_id=${schoolId}` : "/me/id-card"
      ),
    enabled: Boolean(activeMembership),
  });

  return (
    <PortalShell>
      <div className="mx-auto max-w-lg space-y-6">
        <div className="flex items-end justify-between gap-3 print:hidden">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Digital Campus Pass
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              My School ID Card
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Show this digital card at the school gate, library, or CBT exam hall.
            </p>
          </div>
          {cardQuery.data && (
            <Button type="button" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
          )}
        </div>

        {cardQuery.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading your ID card...
          </div>
        ) : !cardQuery.data ? (
          <EmptyState
            icon={CreditCard}
            title="No active school ID card"
            description="Digital ID cards are generated automatically for active students and staff."
          />
        ) : (
          <IdCardVisual card={cardQuery.data} />
        )}
      </div>
    </PortalShell>
  );
}
