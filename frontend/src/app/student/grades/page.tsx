"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, ClipboardList, FileCheck2, Loader2 } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  AssessmentAttempt,
  Grade,
  PaginatedResponse,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export default function StudentGradesPage() {
  const { activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";
  const [tab, setTab] = React.useState<"assignments" | "assessments">(
    "assignments"
  );
  const [gradesPage, setGradesPage] = React.useState(1);
  const [assessmentsPage, setAssessmentsPage] = React.useState(1);

  const gradesQuery = useQuery<PaginatedResponse<Grade>>({
    queryKey: ["student", "me", "grades", gradesPage],
    queryFn: () =>
      apiRequest(`/students/me/grades?page=${gradesPage}&page_size=20`),
    enabled: isStudent,
  });

  const assessmentsQuery = useQuery<PaginatedResponse<AssessmentAttempt>>({
    queryKey: ["student", "me", "assessments", assessmentsPage],
    queryFn: () =>
      apiRequest(
        `/students/me/assessments?page=${assessmentsPage}&page_size=20`
      ),
    enabled: isStudent,
  });

  const grades = gradesQuery.data?.items || [];
  const attempts = assessmentsQuery.data?.items || [];

  return (
    <PortalShell>
      {!isStudent ? (
        <EmptyState
          icon={Award}
          title="Student access required"
          description="Sign in with an active Student membership to view your published grades and feedback."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Academic Progress
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              My Grades &amp; Results
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              View your published assignment grades, quiz/test/exam scores, and
              teacher feedback.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
            <button
              type="button"
              onClick={() => setTab("assignments")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                tab === "assignments"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Assignments ({grades.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("assessments")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                tab === "assessments"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Quizzes, Tests &amp; Exams ({attempts.length})
            </button>
          </div>

          {tab === "assignments" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Published Assignment Grades ({grades.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {gradesQuery.isLoading ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading grades...
                  </div>
                ) : grades.length === 0 ? (
                  <EmptyState
                    icon={Award}
                    title="No published grades yet"
                    description="Grades will appear here once your teachers review and publish your assignment scores."
                  />
                ) : (
                  grades.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-border bg-muted/35 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-foreground">
                            {g.assignment_title}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {g.subject_code} · {g.subject_name} · {g.class_group_name}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="success" className="font-mono">
                            {g.score} / {g.max_score}
                          </Badge>
                          {g.letter_grade && (
                            <Badge variant="outline" className="font-mono">
                              {g.letter_grade}
                            </Badge>
                          )}
                        </div>
                      </div>
                      {g.feedback && (
                        <p className="rounded-xl border border-border bg-card p-3 text-xs text-foreground/90">
                          <span className="font-semibold text-primary">
                            Teacher feedback:
                          </span>{" "}
                          {g.feedback}
                        </p>
                      )}
                    </div>
                  ))
                )}
                <PaginationBar
                  meta={gradesQuery.data?.meta}
                  onPageChange={setGradesPage}
                />
              </CardContent>
            </Card>
          )}

          {tab === "assessments" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Published Quiz, Test &amp; Exam Results ({attempts.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {assessmentsQuery.isLoading ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading assessment results...
                  </div>
                ) : attempts.length === 0 ? (
                  <EmptyState
                    icon={FileCheck2}
                    title="No published assessment results yet"
                    description="Published quiz, CA test, and exam scores will appear here."
                  />
                ) : (
                  attempts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-2xl border border-border bg-muted/35 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-bold text-foreground">
                              {a.assessment_title}
                            </p>
                            {a.assessment_type && (
                              <Badge variant="outline" className="uppercase">
                                {a.assessment_type}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {a.subject_code} · {a.subject_name} · Attempt #
                            {a.attempt_number}
                          </p>
                        </div>
                        <Badge variant="success" className="font-mono">
                          {a.total_score ?? 0} / {a.max_score}
                        </Badge>
                      </div>
                      {a.teacher_feedback && (
                        <p className="rounded-xl border border-border bg-card p-3 text-xs text-foreground/90">
                          <span className="font-semibold text-primary">
                            Feedback:
                          </span>{" "}
                          {a.teacher_feedback}
                        </p>
                      )}
                    </div>
                  ))
                )}
                <PaginationBar
                  meta={assessmentsQuery.data?.meta}
                  onPageChange={setAssessmentsPage}
                />
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </PortalShell>
  );
}
