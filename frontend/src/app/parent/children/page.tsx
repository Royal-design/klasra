"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Building2,
  CalendarCheck2,
  ClipboardList,
  FileCheck2,
  HeartHandshake,
  Loader2,
} from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { GridCardsSkeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  AssessmentAttempt,
  AttendanceRecord,
  Grade,
  PaginatedResponse,
  ParentChildSummary,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type ParentTab = "grades" | "assessments" | "attendance";

function ParentChildrenContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const hasParentRole = Boolean(
    user?.has_guardian_links ||
      user?.memberships.some((m) => m.role === "parent" && m.status === "active")
  );

  const [selectedStudentId, setSelectedStudentId] = React.useState("");
  const [tab, setTab] = React.useState<ParentTab>(
    tabParam === "assessments" || tabParam === "attendance" || tabParam === "grades"
      ? tabParam
      : "grades"
  );

  React.useEffect(() => {
    if (
      tabParam === "grades" ||
      tabParam === "assessments" ||
      tabParam === "attendance"
    ) {
      setTab(tabParam);
    }
  }, [tabParam]);
  const [gradesPage, setGradesPage] = React.useState(1);
  const [assessmentsPage, setAssessmentsPage] = React.useState(1);
  const [attendancePage, setAttendancePage] = React.useState(1);

  React.useEffect(() => {
    setGradesPage(1);
    setAssessmentsPage(1);
    setAttendancePage(1);
  }, [selectedStudentId]);

  const childrenQuery = useQuery<PaginatedResponse<ParentChildSummary>>({
    queryKey: ["parent", "children"],
    queryFn: () => apiRequest("/parent/children?page_size=100"),
    enabled: Boolean(user),
  });

  const children = childrenQuery.data?.items || [];

  React.useEffect(() => {
    if (!selectedStudentId && children.length > 0) {
      setSelectedStudentId(children[0].student_user_id);
    }
  }, [children, selectedStudentId]);

  const activeChild =
    children.find((c) => c.student_user_id === selectedStudentId) || null;

  const gradesQuery = useQuery<PaginatedResponse<Grade>>({
    queryKey: ["parent", "child", selectedStudentId, "grades", gradesPage],
    queryFn: () =>
      apiRequest(
        `/parent/children/${selectedStudentId}/grades?page=${gradesPage}&page_size=20`
      ),
    enabled: Boolean(selectedStudentId),
  });

  const assessmentsQuery = useQuery<PaginatedResponse<AssessmentAttempt>>({
    queryKey: [
      "parent",
      "child",
      selectedStudentId,
      "assessments",
      assessmentsPage,
    ],
    queryFn: () =>
      apiRequest(
        `/parent/children/${selectedStudentId}/assessments?page=${assessmentsPage}&page_size=20`
      ),
    enabled: Boolean(selectedStudentId),
  });

  const attendanceQuery = useQuery<PaginatedResponse<AttendanceRecord>>({
    queryKey: [
      "parent",
      "child",
      selectedStudentId,
      "attendance",
      attendancePage,
    ],
    queryFn: () =>
      apiRequest(
        `/parent/children/${selectedStudentId}/attendance?page=${attendancePage}&page_size=25`
      ),
    enabled: Boolean(selectedStudentId),
  });

  const grades = gradesQuery.data?.items || [];
  const attempts = assessmentsQuery.data?.items || [];
  const attendance = attendanceQuery.data?.items || [];

  const attSummary = React.useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const r of attendance) {
      if (r.status in c) c[r.status as keyof typeof c] += 1;
    }
    const rate =
      attendance.length > 0
        ? Math.round(((c.present + c.late) / attendance.length) * 100)
        : 100;
    return { ...c, rate };
  }, [attendance]);

  return (
    <PortalShell>
      {!hasParentRole && children.length === 0 && !childrenQuery.isLoading ? (
        <EmptyState
          icon={HeartHandshake}
          title="Parent / Guardian access required"
          description="Verify a guardian invitation from your child's school to view approved progress, grades, and attendance."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Multi-School Family Portal
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              My Children
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Switch between your approved children across schools to review
              published grades, exam scores, teacher feedback, and attendance.
            </p>
          </div>

          {childrenQuery.isLoading ? (
            <GridCardsSkeleton cards={2} />
          ) : children.length === 0 ? (
            <EmptyState
              icon={HeartHandshake}
              title="No approved child links yet"
              description="Once your child's school administrator approves your verified guardian link, their progress will appear here."
            />
          ) : (
            <>
              {/* Multi-School Child Switcher */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {children.map((child) => {
                  const selected = child.student_user_id === selectedStudentId;
                  return (
                    <button
                      key={child.link_id}
                      type="button"
                      onClick={() => setSelectedStudentId(child.student_user_id)}
                      className={cn(
                        "rounded-2xl border p-4 text-left transition-all cursor-pointer",
                        selected
                          ? "border-primary bg-primary/8 ring-2 ring-primary/25"
                          : "border-border bg-card hover:border-primary/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline">
                          <Building2 className="mr-1 h-3 w-3" />
                          {child.school_name}
                        </Badge>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {child.relationship_label}
                        </span>
                      </div>
                      <p className="mt-2 truncate font-display text-base font-bold text-foreground">
                        {child.student_full_name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Approved link · Read-only progress view
                      </p>
                    </button>
                  );
                })}
              </div>

              {activeChild && (
                <>
                  {/* Sub-tabs */}
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
                    {[
                      {
                        key: "grades" as ParentTab,
                        label: `Assignments (${grades.length})`,
                        icon: ClipboardList,
                      },
                      {
                        key: "assessments" as ParentTab,
                        label: `Quizzes & Exams (${attempts.length})`,
                        icon: FileCheck2,
                      },
                      {
                        key: "attendance" as ParentTab,
                        label: `Attendance (${attSummary.rate}%)`,
                        icon: CalendarCheck2,
                      },
                    ].map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setTab(t.key)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                            tab === t.key
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 1. Assignment Grades */}
                  {tab === "grades" && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">
                          Published Assignment Grades — {activeChild.student_full_name}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {grades.length === 0 ? (
                          <EmptyState
                            icon={Award}
                            title="No published assignment grades yet"
                            description="Published grades and teacher feedback will appear here."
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
                                    {g.subject_code} · {g.subject_name} ·{" "}
                                    {g.class_group_name}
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

                  {/* 2. Quizzes, Tests & Exams */}
                  {tab === "assessments" && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">
                          Published Quiz, Test &amp; Exam Results —{" "}
                          {activeChild.student_full_name}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {attempts.length === 0 ? (
                          <EmptyState
                            icon={FileCheck2}
                            title="No published exam or quiz results yet"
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
                                    {a.subject_code} · {a.subject_name}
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

                  {/* 3. Attendance */}
                  {tab === "attendance" && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">
                          Attendance — {activeChild.student_full_name}
                        </CardTitle>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                          <Badge variant="success" className="font-mono">
                            Present: {attSummary.present}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="border-destructive/40 bg-destructive/12 font-mono text-destructive"
                          >
                            Absent: {attSummary.absent}
                          </Badge>
                          <Badge variant="accent" className="font-mono">
                            Late: {attSummary.late}
                          </Badge>
                          <Badge variant="outline" className="font-mono">
                            Excused: {attSummary.excused}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {attendance.length === 0 ? (
                          <EmptyState
                            icon={CalendarCheck2}
                            title="No attendance recorded yet"
                            description="Class attendance entries will appear here once recorded."
                          />
                        ) : (
                          attendance.map((rec) => (
                            <div
                              key={rec.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-4 py-2.5 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-foreground">
                                  {rec.subject_code} · {rec.subject_name}
                                </span>{" "}
                                <span className="font-mono text-muted-foreground">
                                  · {rec.attendance_date}
                                </span>
                                {rec.notes && (
                                  <span className="text-muted-foreground">
                                    {" "}
                                    — {rec.notes}
                                  </span>
                                )}
                              </div>
                              <Badge
                                variant={
                                  rec.status === "present"
                                    ? "success"
                                    : rec.status === "late"
                                      ? "accent"
                                      : "outline"
                                }
                                className={cn(
                                  rec.status === "absent" &&
                                    "border-destructive/40 bg-destructive/12 text-destructive"
                                )}
                              >
                                {rec.status}
                              </Badge>
                            </div>
                          ))
                        )}
                        <PaginationBar
                          meta={attendanceQuery.data?.meta}
                          onPageChange={setAttendancePage}
                        />
                      </CardContent>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </PortalShell>
  );
}

export default function ParentChildrenPage() {
  return (
    <React.Suspense
      fallback={
        <PortalShell>
          <GridCardsSkeleton cards={2} />
        </PortalShell>
      }
    >
      <ParentChildrenContent />
    </React.Suspense>
  );
}
