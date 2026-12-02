"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  Film,
  Loader2,
  Paperclip,
  Play,
  RotateCcw,
  Send,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { FileAttachmentList, VideoEmbed } from "@/components/media/video-embed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { FormattedText, RichTextEditor } from "@/components/ui/rich-text-editor";
import { GridCardsSkeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  Assessment,
  AssessmentAttempt,
  Assignment,
  CourseModule,
  Lesson,
  PaginatedResponse,
  SubjectOffering,
  Submission,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type ClassTab = "lessons" | "assignments" | "assessments";

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function StudentClassesPage() {
  const { activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";
  const queryClient = useQueryClient();

  const [selectedOfferingId, setSelectedOfferingId] = React.useState("");
  const [activeTab, setActiveTab] = React.useState<ClassTab>("lessons");
  const [expandedModules, setExpandedModules] = React.useState<Record<string, boolean>>({});
  const [expandedLessons, setExpandedLessons] = React.useState<Record<string, boolean>>({});
  const [expandedAssignments, setExpandedAssignments] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setExpandedModules({});
    setExpandedLessons({});
    setExpandedAssignments({});
  }, [selectedOfferingId]);

  // Assignment submission dialog
  const [submittingAssignment, setSubmittingAssignment] =
    React.useState<Assignment | null>(null);
  const [subText, setSubText] = React.useState("");
  const [subFile, setSubFile] = React.useState<File | null>(null);

  // Live Quiz/Exam Runner dialog
  const [runningAssessment, setRunningAssessment] =
    React.useState<Assessment | null>(null);
  const [activeAttempt, setActiveAttempt] =
    React.useState<AssessmentAttempt | null>(null);
  const [answers, setAnswers] = React.useState<
    Record<string, { selected?: string[]; text?: string }>
  >({});
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null);
  const [submittedResult, setSubmittedResult] =
    React.useState<AssessmentAttempt | null>(null);

  const offeringsQuery = useQuery<PaginatedResponse<SubjectOffering>>({
    queryKey: ["student", "offerings"],
    queryFn: () => apiRequest("/student/offerings?page_size=100"),
    enabled: isStudent,
  });
  const offerings = offeringsQuery.data?.items || [];

  React.useEffect(() => {
    if (!selectedOfferingId && offerings.length > 0) {
      setSelectedOfferingId(offerings[0].id);
    }
  }, [offerings, selectedOfferingId]);

  const activeOffering =
    offerings.find((o) => o.id === selectedOfferingId) || null;

  const modulesQuery = useQuery<PaginatedResponse<CourseModule>>({
    queryKey: ["student", "offering", selectedOfferingId, "modules"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/modules?page_size=100`),
    enabled: Boolean(isStudent && selectedOfferingId),
  });

  const lessonsQuery = useQuery<PaginatedResponse<Lesson>>({
    queryKey: ["student", "offering", selectedOfferingId, "lessons"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/lessons?page_size=100`),
    enabled: Boolean(isStudent && selectedOfferingId),
  });

  const assignmentsQuery = useQuery<PaginatedResponse<Assignment>>({
    queryKey: ["student", "offering", selectedOfferingId, "assignments"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/assignments?page_size=100`),
    enabled: Boolean(isStudent && selectedOfferingId),
  });

  const assessmentsQuery = useQuery<PaginatedResponse<Assessment>>({
    queryKey: ["student", "offering", selectedOfferingId, "assessments"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/assessments?page_size=100`),
    enabled: Boolean(isStudent && selectedOfferingId),
  });

  const mySubmissionsQuery = useQuery<PaginatedResponse<Submission>>({
    queryKey: ["student", "assignment", submittingAssignment?.id, "submissions"],
    queryFn: () =>
      apiRequest(
        `/assignments/${submittingAssignment!.id}/submissions?page_size=50`
      ),
    enabled: Boolean(submittingAssignment),
  });

  const modules = modulesQuery.data?.items || [];
  const lessons = lessonsQuery.data?.items || [];
  const assignments = assignmentsQuery.data?.items || [];
  const assessments = assessmentsQuery.data?.items || [];
  const mySubmissions = mySubmissionsQuery.data?.items || [];

  const groupedLessons = React.useMemo(() => {
    const sections: Array<{ id: string; title: string; items: Lesson[] }> = [];
    for (const mod of modules) {
      const items = lessons.filter((l) => l.module_id === mod.id);
      if (items.length > 0) sections.push({ id: mod.id, title: mod.title, items });
    }
    const ungrouped = lessons.filter(
      (l) => !l.module_id || !modules.some((m) => m.id === l.module_id)
    );
    if (ungrouped.length > 0) {
      sections.push({
        id: "general",
        title: modules.length > 0 ? "General Lessons" : "Lessons",
        items: ungrouped,
      });
    }
    return sections;
  }, [modules, lessons]);

  // Countdown timer for active timed attempt
  React.useEffect(() => {
    if (!activeAttempt?.deadline_at || submittedResult) {
      setSecondsLeft(null);
      return;
    }
    const deadlineMs = new Date(activeAttempt.deadline_at).getTime();
    const tick = () => {
      const diff = Math.floor((deadlineMs - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, diff));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt, submittedResult]);

  const submitAssignmentMutation = useMutation({
    mutationFn: () => {
      if (!submittingAssignment) throw new Error("No assignment selected");
      const formData = new FormData();
      if (subText.trim()) formData.append("text_content", subText.trim());
      if (subFile) formData.append("files", subFile);
      return apiRequest<Submission>(
        `/assignments/${submittingAssignment.id}/submissions`,
        {
          method: "POST",
          body: formData,
        }
      );
    },
    onSuccess: (created) => {
      toast.success(`Submitted version v${created.version_number} successfully.`);
      if (submittingAssignment && typeof window !== "undefined") {
        window.localStorage.removeItem(
          `klasra-draft-assignment-${submittingAssignment.id}`
        );
      }
      setSubText("");
      setSubFile(null);
      queryClient.invalidateQueries({
        queryKey: ["student", "assignment", submittingAssignment?.id, "submissions"],
      });
      queryClient.invalidateQueries({
        queryKey: ["student", "offering", selectedOfferingId, "assignments"],
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not submit work."
      );
    },
  });

  const startAttemptMutation = useMutation({
    mutationFn: (assessment: Assessment) =>
      apiRequest<AssessmentAttempt>(`/assessments/${assessment.id}/attempts`, {
        method: "POST",
      }),
    onSuccess: (attempt, assessment) => {
      setRunningAssessment(assessment);
      setActiveAttempt(attempt);
      setSubmittedResult(null);
      setAnswers({});
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not start assessment."
      );
    },
  });

  const submitAttemptMutation = useMutation({
    mutationFn: () => {
      if (!activeAttempt || !runningAssessment) {
        throw new Error("No active attempt");
      }
      const payloadAnswers = runningAssessment.questions.map((q) => {
        const ans = answers[q.id];
        return {
          question_id: q.id,
          selected_options:
            q.question_type === "short_answer" ? null : ans?.selected || [],
          text_answer:
            q.question_type === "short_answer" ? ans?.text?.trim() || "" : null,
        };
      });
      return apiRequest<AssessmentAttempt>(
        `/attempts/${activeAttempt.id}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ answers: payloadAnswers }),
        }
      );
    },
    onSuccess: (result) => {
      setSubmittedResult(result);
      toast.success("Assessment submitted!");
      queryClient.invalidateQueries({ queryKey: ["student", "assessments"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not submit assessment."
      );
    },
  });

  const toggleAnswerOption = (
    questionId: string,
    key: string,
    multi: boolean
  ) => {
    setAnswers((prev) => {
      const current = prev[questionId]?.selected || [];
      const nextSelected = multi
        ? current.includes(key)
          ? current.filter((k) => k !== key)
          : [...current, key]
        : [key];
      return { ...prev, [questionId]: { ...prev[questionId], selected: nextSelected } };
    });
  };

  return (
    <PortalShell>
      {!isStudent ? (
        <EmptyState
          icon={BookOpen}
          title="Student access required"
          description="Sign in with an active Student membership to access your enrolled classes, lessons, assignments, and exams."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Student Classroom
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                My Classes
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Watch lesson videos, download study materials, submit assignments, and
                take quizzes or exams.
              </p>
            </div>
            {activeMembership?.class_group_name && (
              <Badge variant="default" className="w-fit px-3 py-1 text-xs">
                Class:{" "}
                {activeMembership.year_level_name
                  ? `${activeMembership.year_level_name} — `
                  : ""}
                {activeMembership.class_group_name}
              </Badge>
            )}
          </div>

          {offeringsQuery.isLoading ? (
            <GridCardsSkeleton cards={3} />
          ) : offerings.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={
                activeMembership?.class_group_name
                  ? `Enrolled in ${
                      activeMembership.year_level_name
                        ? `${activeMembership.year_level_name} — `
                        : ""
                    }${activeMembership.class_group_name}`
                  : "No active classes yet"
              }
              description={
                activeMembership?.class_group_name
                  ? "Your class is active, and your subjects will appear here as soon as your school creates subject offerings for this class."
                  : "Once your school administrator enrolls you in a class group with active subject offerings, they will appear here."
              }
            />
          ) : (
            <>
              {/* Class Cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {offerings.map((o) => {
                  const selected = o.id === selectedOfferingId;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOfferingId(o.id)}
                      className={cn(
                        "rounded-2xl border p-4 text-left transition-all cursor-pointer",
                        selected
                          ? "border-primary bg-primary/8 ring-2 ring-primary/25"
                          : "border-border bg-card hover:border-primary/40"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="font-mono">
                          {o.subject_code}
                        </Badge>
                        {o.term_name && (
                          <span className="text-[11px] text-muted-foreground">
                            {o.term_name}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 truncate font-display text-sm font-bold text-foreground">
                        {o.subject_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {o.year_level_name ? `${o.year_level_name} — ` : ""}
                        {o.class_group_name}
                        {o.teachers.length > 0
                          ? ` · ${o.teachers.map((t) => t.full_name).join(", ")}`
                          : ""}
                      </p>
                    </button>
                  );
                })}
              </div>

              {activeOffering && (
                <>
                  {activeOffering.description && (
                    <Card className="border-primary/20 bg-primary/5">
                      <CardContent className="p-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                          Course Overview
                        </p>
                        <p className="mt-1 whitespace-pre-line text-sm text-foreground">
                          {activeOffering.description}
                        </p>
                      </CardContent>
                    </Card>
                  )}

                  {/* Sub-tabs */}
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
                    {[
                      {
                        key: "lessons" as ClassTab,
                        label: `Lessons (${lessons.length})`,
                        icon: BookOpen,
                      },
                      {
                        key: "assignments" as ClassTab,
                        label: `Assignments (${assignments.length})`,
                        icon: ClipboardList,
                      },
                      {
                        key: "assessments" as ClassTab,
                        label: `Quizzes & Exams (${assessments.length})`,
                        icon: FileCheck2,
                      },
                    ].map((t) => {
                      const Icon = t.icon;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => setActiveTab(t.key)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                            activeTab === t.key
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

                  {/* 1. Lessons */}
                  {activeTab === "lessons" && (
                    <div className="space-y-3">
                      {lessons.length === 0 ? (
                        <EmptyState
                          icon={BookOpen}
                          title="No lessons published yet"
                          description="Your teacher hasn't published any lessons for this subject yet."
                        />
                      ) : (
                        <>
                          {groupedLessons.length > 1 && (
                            <div className="flex justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const allOpen = groupedLessons.every(
                                    (s, idx) => expandedModules[s.id] ?? idx === 0
                                  );
                                  const next: Record<string, boolean> = {};
                                  for (const s of groupedLessons) {
                                    next[s.id] = !allOpen;
                                  }
                                  setExpandedModules(next);
                                }}
                              >
                                {groupedLessons.every(
                                  (s, idx) => expandedModules[s.id] ?? idx === 0
                                )
                                  ? "Collapse All Modules"
                                  : "Expand All Modules"}
                              </Button>
                            </div>
                          )}

                          {groupedLessons.map((section, sIdx) => {
                            const isModOpen = expandedModules[section.id] ?? sIdx === 0;
                            return (
                              <div
                                key={section.id}
                                className="overflow-hidden rounded-2xl border border-border bg-card"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedModules((prev) => ({
                                      ...prev,
                                      [section.id]: !isModOpen,
                                    }))
                                  }
                                  className="flex w-full items-center justify-between gap-2 bg-muted/35 px-4 py-3 text-left cursor-pointer hover:bg-muted/55 transition-colors"
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    {isModOpen ? (
                                      <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                                    )}
                                    <span className="truncate text-xs font-bold uppercase tracking-wider text-foreground">
                                      {section.title}
                                    </span>
                                  </div>
                                  <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                                    {section.items.length} lesson
                                    {section.items.length === 1 ? "" : "s"}
                                  </Badge>
                                </button>

                                {isModOpen && (
                                  <div className="divide-y divide-border">
                                    {section.items.map((lesson, lIdx) => {
                                      const isLessonOpen =
                                        expandedLessons[lesson.id] ??
                                        (sIdx === 0 && lIdx === 0);
                                      return (
                                        <div key={lesson.id} className="bg-background/40">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedLessons((prev) => ({
                                                ...prev,
                                                [lesson.id]: !isLessonOpen,
                                              }))
                                            }
                                            className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left cursor-pointer hover:bg-muted/30 transition-colors"
                                          >
                                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                              {isLessonOpen ? (
                                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-primary" />
                                              ) : (
                                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                              )}
                                              <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <p className="truncate text-sm font-semibold text-foreground">
                                                    {lesson.title}
                                                  </p>
                                                  {lesson.video_url && (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                                      <Film className="h-2.5 w-2.5" />
                                                      Video
                                                    </span>
                                                  )}
                                                  {lesson.attachments.length > 0 && (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                      <Paperclip className="h-2.5 w-2.5" />
                                                      {lesson.attachments.length} file
                                                      {lesson.attachments.length === 1 ? "" : "s"}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                            <span className="text-[11px] text-muted-foreground">
                                              {lesson.published_at
                                                ? new Date(
                                                    lesson.published_at
                                                  ).toLocaleDateString()
                                                : ""}
                                            </span>
                                          </button>

                                          {isLessonOpen && (
                                            <div className="space-y-4 border-t border-border/60 bg-muted/15 px-4 py-4">
                                              <p className="text-xs text-muted-foreground">
                                                By {lesson.author_full_name || "Teacher"}
                                                {lesson.published_at
                                                  ? ` · Published ${new Date(
                                                      lesson.published_at
                                                    ).toLocaleDateString()}`
                                                  : ""}
                                              </p>
                                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                                                {lesson.content}
                                              </p>
                                              {lesson.video_url && (
                                                <div className="space-y-1.5">
                                                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                                    <Film className="h-3.5 w-3.5 text-primary" />
                                                    Lesson Video
                                                  </p>
                                                  <VideoEmbed
                                                    url={lesson.video_url}
                                                    title={lesson.title}
                                                  />
                                                </div>
                                              )}
                                              <FileAttachmentList files={lesson.attachments} />
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  )}

                  {/* 2. Assignments */}
                  {activeTab === "assignments" && (
                    <div className="space-y-3">
                      {assignments.length === 0 ? (
                        <EmptyState
                          icon={ClipboardList}
                          title="No assignments yet"
                          description="Published assignments for this subject will appear here."
                        />
                      ) : (
                        <>
                          {assignments.length > 1 && (
                            <div className="flex justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const allOpen = assignments.every(
                                    (a, idx) => expandedAssignments[a.id] ?? idx === 0
                                  );
                                  const next: Record<string, boolean> = {};
                                  for (const a of assignments) next[a.id] = !allOpen;
                                  setExpandedAssignments(next);
                                }}
                              >
                                {assignments.every(
                                  (a, idx) => expandedAssignments[a.id] ?? idx === 0
                                )
                                  ? "Collapse All Assignments"
                                  : "Expand All Assignments"}
                              </Button>
                            </div>
                          )}

                          {assignments.map((a, idx) => {
                            const isOpen = expandedAssignments[a.id] ?? idx === 0;
                            const subCount = a.my_submission_count || 0;
                            const hasSubmitted = subCount > 0;
                            const isSingleLocked = hasSubmitted && !a.allow_resubmissions;
                            return (
                              <div
                                key={a.id}
                                className="overflow-hidden rounded-2xl border border-border bg-card"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedAssignments((prev) => ({
                                        ...prev,
                                        [a.id]: !isOpen,
                                      }))
                                    }
                                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
                                  >
                                    {isOpen ? (
                                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                    ) : (
                                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-bold text-foreground">
                                          {a.title}
                                        </p>
                                        {hasSubmitted && (
                                          <Badge variant="success" className="text-[10px]">
                                            <CheckCircle2 className="h-3 w-3" />
                                            {subCount > 1
                                              ? `Submitted (v${subCount})`
                                              : "Submitted"}
                                          </Badge>
                                        )}
                                        {a.my_latest_submission?.is_late && (
                                          <Badge variant="accent" className="text-[10px]">
                                            Late
                                          </Badge>
                                        )}
                                        <Badge variant="outline" className="font-mono text-[10px]">
                                          Max {a.max_score} pts
                                        </Badge>
                                        {a.attachments.length > 0 && (
                                          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                            <Paperclip className="h-2.5 w-2.5" />
                                            {a.attachments.length} file
                                            {a.attachments.length === 1 ? "" : "s"}
                                          </span>
                                        )}
                                      </div>
                                      <p className="mt-1 text-xs text-muted-foreground">
                                        {a.due_at
                                          ? `Due ${a.due_at.slice(0, 10)}`
                                          : "No due date"}{" "}
                                        ·{" "}
                                        {a.allow_resubmissions
                                          ? "Resubmissions allowed"
                                          : "Single submission"}
                                        {a.my_latest_submission
                                          ? ` · Turned in ${new Date(
                                              a.my_latest_submission.submitted_at
                                            ).toLocaleDateString()}`
                                          : ""}
                                      </p>
                                    </div>
                                  </button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={hasSubmitted ? "outline" : "default"}
                                    onClick={() => {
                                      setSubmittingAssignment(a);
                                      const savedDraft =
                                        !isSingleLocked && typeof window !== "undefined"
                                          ? window.localStorage.getItem(
                                              `klasra-draft-assignment-${a.id}`
                                            ) || ""
                                          : "";
                                      setSubText(savedDraft);
                                      setSubFile(null);
                                    }}
                                  >
                                    {isSingleLocked ? (
                                      <>
                                        <Eye className="h-3.5 w-3.5" />
                                        View Submission
                                      </>
                                    ) : hasSubmitted ? (
                                      <>
                                        <Eye className="h-3.5 w-3.5" />
                                        View / Resubmit
                                      </>
                                    ) : (
                                      <>
                                        <Upload className="h-3.5 w-3.5" />
                                        Submit Work
                                      </>
                                    )}
                                  </Button>
                                </div>

                                {isOpen && (
                                  <div className="space-y-3 border-t border-border/60 bg-muted/15 px-4 py-4">
                                    <FormattedText text={a.instructions} />
                                    <FileAttachmentList files={a.attachments} />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  )}

                  {/* 3. Quizzes & Exams */}
                  {activeTab === "assessments" && (
                    <div className="space-y-3">
                      {assessments.length === 0 ? (
                        <EmptyState
                          icon={FileCheck2}
                          title="No quizzes or exams available"
                          description="When your teacher publishes a quiz, CA test, or exam, you can take it here."
                        />
                      ) : (
                        assessments.map((a) => {
                          const used = a.my_attempt_count ?? 0;
                          const isInProgress = Boolean(a.my_in_progress_attempt_id);
                          const isCompleted = !isInProgress && used >= a.max_attempts;
                          const canStart =
                            !isInProgress && !isCompleted && a.status === "published";

                          return (
                            <Card key={a.id}>
                              <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-bold text-foreground">
                                      {a.title}
                                    </p>
                                    <Badge variant="outline" className="uppercase">
                                      {a.assessment_type}
                                    </Badge>
                                    {isInProgress ? (
                                      <Badge variant="accent">In Progress</Badge>
                                    ) : isCompleted ? (
                                      <Badge variant="success">
                                        <CheckCircle2 className="mr-1 h-3 w-3" />
                                        Completed
                                      </Badge>
                                    ) : (
                                      <Badge
                                        variant={
                                          a.status === "published"
                                            ? "success"
                                            : "outline"
                                        }
                                      >
                                        {a.status}
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                    <span className="font-mono">
                                      {a.question_count} questions · {a.total_points} pts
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
                                  {isCompleted &&
                                    (a.my_latest_is_published &&
                                    a.my_latest_score !== null &&
                                    a.my_latest_score !== undefined ? (
                                      <>
                                        <Badge variant="success" className="font-mono">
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
                                      <Badge variant="outline">Awaiting Grade</Badge>
                                    ))}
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
                        })
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Submit / View Assignment Dialog */}
      <Dialog
        open={submittingAssignment !== null}
        onOpenChange={(open) => {
          if (!open && !submitAssignmentMutation.isPending) {
            setSubmittingAssignment(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          {(() => {
            const existingCount = Math.max(
              submittingAssignment?.my_submission_count || 0,
              mySubmissions.length
            );
            const isLocked = Boolean(
              submittingAssignment &&
                !submittingAssignment.allow_resubmissions &&
                existingCount > 0
            );
            return (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {isLocked
                      ? `Your Submission — ${submittingAssignment?.title}`
                      : `Submit Work — ${submittingAssignment?.title}`}
                  </DialogTitle>
                  <DialogDescription>
                    {isLocked
                      ? "This assignment allows a single submission. Your submitted work is shown below."
                      : "Type or paste your formatted answer below, and optionally attach a supporting file (PDF, DOCX, PPTX, image, TXT — 10 MB max). Every submission is versioned."}
                  </DialogDescription>
                </DialogHeader>

                {!isLocked && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!subText.trim() && !subFile) {
                        toast.error(
                          "Provide typed text or attach a file before submitting."
                        );
                        return;
                      }
                      submitAssignmentMutation.mutate();
                    }}
                    className="mt-4 space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="stu-sub-text">
                        Write or paste your answer (no file required)
                      </Label>
                      <RichTextEditor
                        id="stu-sub-text"
                        rows={10}
                        placeholder="Write or paste your full answer here... Use the toolbar for headings, bold, lists, or formulas."
                        value={subText}
                        onChange={setSubText}
                        draftKey={
                          submittingAssignment
                            ? `klasra-draft-assignment-${submittingAssignment.id}`
                            : undefined
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="stu-sub-file">Attach file (optional)</Label>
                      <input
                        id="stu-sub-file"
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.txt,.docx,.pptx"
                        onChange={(e) => setSubFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary/12 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={submitAssignmentMutation.isPending}
                      className="w-full"
                    >
                      {submitAssignmentMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      {existingCount > 0 ? "Submit New Version" : "Submit Assignment"}
                    </Button>
                  </form>
                )}

                {mySubmissionsQuery.isLoading ? (
                  <div className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading your submission...
                  </div>
                ) : (
                  mySubmissions.length > 0 && (
                    <div
                      className={cn(
                        "space-y-3",
                        !isLocked ? "mt-5 border-t border-border pt-4" : "mt-4"
                      )}
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {mySubmissions.length === 1
                          ? "Submitted Work"
                          : `Your Submission History (${mySubmissions.length})`}
                      </p>
                      {mySubmissions.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-xl border border-border bg-muted/35 p-4 text-xs space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-foreground">
                              v{s.version_number} {s.is_latest ? "(Latest)" : ""}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {s.is_late && <Badge variant="accent">Late</Badge>}
                              <span className="text-muted-foreground">
                                {new Date(s.submitted_at).toLocaleString()}
                              </span>
                            </div>
                          </div>
                          {s.text_content && (
                            <div className="rounded-lg border border-border bg-card p-3">
                              <FormattedText text={s.text_content} />
                            </div>
                          )}
                          <FileAttachmentList files={s.attachments} />
                        </div>
                      ))}
                    </div>
                  )
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Live Timed Quiz / Exam Runner Dialog */}
      <Dialog
        open={runningAssessment !== null && activeAttempt !== null}
        onOpenChange={(open) => {
          if (!open && !submitAttemptMutation.isPending) {
            setRunningAssessment(null);
            setActiveAttempt(null);
            setSubmittedResult(null);
          }
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle>{runningAssessment?.title}</DialogTitle>
                <DialogDescription>
                  Attempt #{activeAttempt?.attempt_number} ·{" "}
                  {runningAssessment?.total_points} pts
                </DialogDescription>
              </div>
              {secondsLeft !== null && !submittedResult && (
                <Badge
                  variant={secondsLeft < 120 ? "accent" : "outline"}
                  className="font-mono text-sm px-3 py-1"
                >
                  <Clock className="mr-1.5 h-3.5 w-3.5" />
                  {formatCountdown(secondsLeft)}
                </Badge>
              )}
            </div>
          </DialogHeader>

          {submittedResult ? (
            <div className="mt-4 space-y-4 rounded-2xl border border-border bg-muted/35 p-5 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h3 className="font-display text-lg font-bold text-foreground">
                Assessment Submitted!
              </h3>
              {submittedResult.is_published && submittedResult.total_score !== null ? (
                <p className="font-mono text-xl font-bold text-primary">
                  Score: {submittedResult.total_score} / {submittedResult.max_score}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your answers have been recorded. Scores will appear in{" "}
                  <span className="font-semibold text-foreground">My Grades</span>{" "}
                  once your teacher reviews and publishes results.
                </p>
              )}
              <Button
                type="button"
                onClick={() => {
                  setRunningAssessment(null);
                  setActiveAttempt(null);
                  setSubmittedResult(null);
                }}
              >
                Close
              </Button>
            </div>
          ) : (
            runningAssessment && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitAttemptMutation.mutate();
                }}
                className="mt-4 space-y-4"
              >
                {runningAssessment.attachments &&
                  runningAssessment.attachments.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                        Exam Paper / Reference Attachments
                      </p>
                      <FileAttachmentList
                        files={runningAssessment.attachments}
                      />
                    </div>
                  )}
                {runningAssessment.instructions && (
                  <p className="rounded-xl border border-border bg-muted/35 p-3 text-xs text-muted-foreground">
                    {runningAssessment.instructions}
                  </p>
                )}

                {runningAssessment.questions.map((q, idx) => {
                  const current = answers[q.id];
                  return (
                    <div
                      key={q.id}
                      className="space-y-2.5 rounded-2xl border border-border bg-card p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">
                          <span className="mr-1.5 font-mono text-primary">
                            Q{idx + 1}.
                          </span>
                          {q.prompt}
                        </p>
                        <Badge variant="outline" className="shrink-0 font-mono">
                          {q.points} pts
                        </Badge>
                      </div>

                      {q.question_type === "short_answer" ? (
                        <textarea
                          rows={3}
                          placeholder="Type your answer..."
                          value={current?.text || ""}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: { ...prev[q.id], text: e.target.value },
                            }))
                          }
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      ) : (
                        <div className="space-y-1.5">
                          {(q.options || []).map((opt) => {
                            const selected =
                              current?.selected?.includes(opt.key) || false;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() =>
                                  toggleAnswerOption(
                                    q.id,
                                    opt.key,
                                    q.question_type === "multi_select"
                                  )
                                }
                                className={cn(
                                  "flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer",
                                  selected
                                    ? "border-primary bg-primary/10 font-semibold text-foreground"
                                    : "border-border bg-muted/30 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                )}
                              >
                                <span
                                  className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold",
                                    selected
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-card text-muted-foreground"
                                  )}
                                >
                                  {opt.key}
                                </span>
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="submit"
                    disabled={submitAttemptMutation.isPending}
                  >
                    {submitAttemptMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Submit Answers
                  </Button>
                </div>
              </form>
            )
          )}
        </DialogContent>
      </Dialog>
    </PortalShell>
  );
}
