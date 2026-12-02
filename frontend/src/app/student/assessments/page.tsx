"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Paperclip,
  Play,
  RotateCcw,
  Search,
} from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { Assessment, PaginatedResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | "available" | "in_progress" | "completed";

function classifyAssessment(a: Assessment): Exclude<StatusFilter, "all"> {
  if (a.my_in_progress_attempt_id) return "in_progress";
  const used = a.my_attempt_count ?? 0;
  if (used >= a.max_attempts) return "completed";
  return "available";
}

export default function StudentAssessmentsPage() {
  const { activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    setPage(1);
  }, [typeFilter, search]);

  const query = useQuery<PaginatedResponse<Assessment>>({
    queryKey: ["student", "available-assessments", typeFilter, search, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "50",
      });
      if (typeFilter) params.set("assessment_type", typeFilter);
      if (search.trim()) params.set("q", search.trim());
      return apiRequest(`/students/me/available-assessments?${params.toString()}`);
    },
    enabled: isStudent,
  });

  const allItems = query.data?.items || [];

  const counts = React.useMemo(() => {
    let available = 0;
    let inProgress = 0;
    let completed = 0;
    for (const a of allItems) {
      const state = classifyAssessment(a);
      if (state === "in_progress") inProgress += 1;
      else if (state === "completed") completed += 1;
      else if (a.status === "published") available += 1;
    }
    return { all: allItems.length, available, inProgress, completed };
  }, [allItems]);

  const visibleItems = React.useMemo(() => {
    if (statusFilter === "all") return allItems;
    return allItems.filter((a) => {
      const state = classifyAssessment(a);
      if (statusFilter === "available") {
        return state === "available" && a.status === "published";
      }
      return state === statusFilter;
    });
  }, [allItems, statusFilter]);

  return (
    <PortalShell>
      {!isStudent ? (
        <EmptyState
          icon={FileCheck2}
          title="Student access required"
          description="Sign in with an active Student membership to take quizzes, CA tests, and exams."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Student Assessments
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Quizzes, Tests &amp; Exams
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              All published quizzes, continuous assessments, and exams across your
              enrolled subjects in one place.
            </p>
          </div>

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All", count: counts.all },
                  { id: "available", label: "Available", count: counts.available },
                  {
                    id: "in_progress",
                    label: "In Progress",
                    count: counts.inProgress,
                  },
                  { id: "completed", label: "Completed", count: counts.completed },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                    statusFilter === pill.id
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "border border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  {pill.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                      statusFilter === pill.id
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {pill.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search assessments..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <SelectField
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 w-36 text-xs"
              >
                <option value="">All Types</option>
                <option value="quiz">Quiz</option>
                <option value="test">Test (CA)</option>
                <option value="exam">Exam</option>
              </SelectField>
            </div>
          </div>

          {query.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your assessments...
            </div>
          ) : visibleItems.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title={
                statusFilter === "all"
                  ? "No quizzes or exams yet"
                  : `No ${statusFilter.replace("_", " ")} assessments`
              }
              description={
                statusFilter === "all"
                  ? "When your teachers publish quizzes, CA tests, or exams for your classes, they will appear here."
                  : "Switch to All to see every assessment across your subjects."
              }
            />
          ) : (
            <div className="space-y-3">
              {visibleItems.map((a) => {
                const used = a.my_attempt_count ?? 0;
                const isInProgress = Boolean(a.my_in_progress_attempt_id);
                const isCompleted = !isInProgress && used >= a.max_attempts;
                const canStart =
                  !isInProgress && !isCompleted && a.status === "published";

                return (
                  <Card key={a.id} className="transition hover:border-primary/35">
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {a.subject_code && (
                            <Badge variant="secondary" className="font-mono text-[11px]">
                              {a.subject_code}
                            </Badge>
                          )}
                          <p className="text-sm font-bold text-foreground">
                            {a.title}
                          </p>
                          <Badge variant="outline" className="uppercase text-[10px]">
                            {a.assessment_type}
                          </Badge>
                          {isInProgress && (
                            <Badge variant="accent">In Progress</Badge>
                          )}
                          {isCompleted && (
                            <Badge variant="success">
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Completed
                            </Badge>
                          )}
                          {!isInProgress && !isCompleted && a.status === "closed" && (
                            <Badge variant="outline">Closed</Badge>
                          )}
                        </div>

                        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {a.subject_name && (
                            <>
                              <span className="font-medium text-foreground/80">
                                {a.subject_name}
                              </span>
                              <span>·</span>
                            </>
                          )}
                          <span className="font-mono">
                            {a.question_count} Qs · {a.total_points} pts
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {a.time_limit_minutes
                              ? `${a.time_limit_minutes} min`
                              : "Untimed"}
                          </span>
                          <span>·</span>
                          <span>
                            {used} / {a.max_attempts} attempt
                            {a.max_attempts === 1 ? "" : "s"} used
                          </span>
                          {a.attachments && a.attachments.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-primary">
                                <Paperclip className="h-3 w-3" />
                                {a.attachments.length} file
                                {a.attachments.length === 1 ? "" : "s"}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isInProgress && (
                          <Button asChild size="sm">
                            <Link href={`/student/assessments/${a.id}/take`}>
                              <RotateCcw className="h-3.5 w-3.5" />
                              Resume {a.assessment_type}
                            </Link>
                          </Button>
                        )}

                        {isCompleted && (
                          <>
                            {a.my_latest_is_published &&
                            a.my_latest_score !== null &&
                            a.my_latest_score !== undefined ? (
                              <>
                                <Badge variant="success" className="font-mono text-xs px-2.5 py-1">
                                  Score: {a.my_latest_score} /{" "}
                                  {a.my_latest_max_score ?? a.total_points}
                                </Badge>
                                <Button asChild size="sm" variant="outline">
                                  <Link href="/student/grades">
                                    <Award className="h-3.5 w-3.5" />
                                    View Result
                                  </Link>
                                </Button>
                              </>
                            ) : (
                              <Badge variant="outline" className="text-xs px-2.5 py-1">
                                Awaiting Grade
                              </Badge>
                            )}
                          </>
                        )}

                        {canStart && (
                          <Button asChild size="sm">
                            <Link href={`/student/assessments/${a.id}/take`}>
                              <Play className="h-3.5 w-3.5" />
                              {used > 0
                                ? `Start Attempt ${used + 1} of ${a.max_attempts}`
                                : `Start ${a.assessment_type}`}
                            </Link>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}

              <PaginationBar
                meta={query.data?.meta}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      )}
    </PortalShell>
  );
}
