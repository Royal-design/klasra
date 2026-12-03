"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Loader2, Printer, Search } from "lucide-react";
import {
  IdCardVisual,
  type IdCardData,
} from "@/components/id-cards/id-card-visual";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { ClassGroup, PaginatedResponse } from "@/lib/types";

export default function SchoolIdCardsPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";

  const [roleFilter, setRoleFilter] = React.useState("");
  const [classGroupId, setClassGroupId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    setPage(1);
  }, [roleFilter, classGroupId, search]);

  const classGroupsQuery = useQuery<PaginatedResponse<ClassGroup>>({
    queryKey: ["school", schoolId, "class-groups-id-filter"],
    queryFn: () =>
      apiRequest(`/schools/${schoolId}/class-groups?page_size=100`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  const cardsQuery = useQuery<PaginatedResponse<IdCardData>>({
    queryKey: ["school", schoolId, "id-cards", roleFilter, classGroupId, search, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "24",
      });
      if (roleFilter) params.set("role", roleFilter);
      if (classGroupId) params.set("class_group_id", classGroupId);
      if (search.trim()) params.set("q", search.trim());
      return apiRequest(`/schools/${schoolId}/id-cards?${params.toString()}`);
    },
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  const cards = cardsQuery.data?.items || [];
  const classGroups = classGroupsQuery.data?.items || [];

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={CreditCard}
          title="School Administrator access required"
          description="Only School Administrators can generate and bulk-print school ID cards."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Campus Identity &amp; QR Verification
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Digital ID Cards &amp; Bulk Print
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Auto-generated ID cards with scannable QR verification codes for
                students and staff. Filter by class arm and print sheets in 1 click.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => window.print()}
              disabled={cards.length === 0}
            >
              <Printer className="h-4 w-4" />
              Print / Save PDF ({cards.length})
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3.5 print:hidden">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search student or staff name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
            <SelectField
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 w-40 text-xs"
            >
              <option value="">All Roles</option>
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
              <option value="school_admin">School Admins</option>
            </SelectField>
            <SelectField
              value={classGroupId}
              onChange={(e) => setClassGroupId(e.target.value)}
              className="h-9 w-48 text-xs"
            >
              <option value="">All Classes / Arms</option>
              {classGroups.map((cg) => (
                <option key={cg.id} value={cg.id}>
                  {cg.year_level_name ? `${cg.year_level_name} — ` : ""}
                  {cg.name}
                </option>
              ))}
            </SelectField>
          </div>

          {cardsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating ID cards...
            </div>
          ) : cards.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="No active members match"
              description="Adjust your filters or enroll students and staff first."
            />
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-2 print:gap-4">
                {cards.map((card) => (
                  <IdCardVisual key={card.membership_id} card={card} />
                ))}
              </div>
              <div className="print:hidden">
                <PaginationBar
                  meta={cardsQuery.data?.meta}
                  onPageChange={setPage}
                />
              </div>
            </>
          )}
        </div>
      )}
    </PortalShell>
  );
}
