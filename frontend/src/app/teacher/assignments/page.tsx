"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  PanelLeft,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { AttachmentUploader } from "@/components/media/lesson-uploader";
import { FileAttachmentList } from "@/components/media/video-embed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { FormattedText, RichTextEditor } from "@/components/ui/rich-text-editor";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  Assignment,
  Grade,
  PaginatedResponse,
  SubjectOffering,
  Submission,
} from "@/lib/types";
import { cn } from "@/lib/utils";

function suggestLetterGrade(score: number, maxScore: number): string {
  if (!maxScore || maxScore <= 0 || Number.isNaN(score)) return "";
  const pct = (score / maxScore) * 100;
  if (pct >= 90) return "A+";
  if (pct >= 80) return "A";
  if (pct >= 70) return "B";
  if (pct >= 60) return "C";
  if (pct >= 50) return "D";
  return "F";
}

export default function TeacherAssignmentsPage() {
  const { activeMembership } = useAuth();
  const isTeacher = activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [selectedOfferingId, setSelectedOfferingId] = React.useState("");

  // Create assignment form
  const [title, setTitle] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [dueDate, setDueDate] = React.useState("");
  const [maxScore, setMaxScore] = React.useState("100");
  const [allowLate, setAllowLate] = React.useState(true);
  const [allowResubmit, setAllowResubmit] = React.useState(true);
  const [assignStatus, setAssignStatus] = React.useState<"published" | "draft">(
    "published"
  );

  // Edit dialog
  const [editing, setEditing] = React.useState<Assignment | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editInstructions, setEditInstructions] = React.useState("");
  const [editDueDate, setEditDueDate] = React.useState("");
  const [editMaxScore, setEditMaxScore] = React.useState("100");
  const [editAllowLate, setEditAllowLate] = React.useState(true);
  const [editAllowResubmit, setEditAllowResubmit] = React.useState(true);
  const [editStatus, setEditStatus] = React.useState<"published" | "draft">(
    "published"
  );

  // Split-screen SpeedGrader & Grades Table dialog
  const [gradingAssignment, setGradingAssignment] =
    React.useState<Assignment | null>(null);
  const [gradeViewMode, setGradeViewMode] = React.useState<
    "speedgrader" | "table"
  >("speedgrader");
  const [gradeFilter, setGradeFilter] = React.useState<
    "all" | "ungraded" | "graded" | "draft"
  >("all");
  const [isEditingGrade, setIsEditingGrade] = React.useState(false);
  const [letterManuallyEdited, setLetterManuallyEdited] = React.useState(false);
  const [selectedSubmissionId, setSelectedSubmissionId] = React.useState("");
  const [gradeScore, setGradeScore] = React.useState("");
  const [gradeLetter, setGradeLetter] = React.useState("");
  const [gradeFeedback, setGradeFeedback] = React.useState("");
  const [gradePublished, setGradePublished] = React.useState(true);

  const offeringsQuery = useQuery<PaginatedResponse<SubjectOffering>>({
    queryKey: ["teacher", "offerings"],
    queryFn: () => apiRequest("/teacher/offerings?page_size=100"),
    enabled: isTeacher,
  });

  const offerings = offeringsQuery.data?.items || [];

  React.useEffect(() => {
    if (!selectedOfferingId && offerings.length > 0) {
      setSelectedOfferingId(offerings[0].id);
    }
  }, [offerings, selectedOfferingId]);

  const [assignmentsPage, setAssignmentsPage] = React.useState(1);
  const [expandedAssignments, setExpandedAssignments] = React.useState<
    Record<string, boolean>
  >({});

  React.useEffect(() => {
    setAssignmentsPage(1);
    setExpandedAssignments({});
  }, [selectedOfferingId]);

  const assignmentsQuery = useQuery<PaginatedResponse<Assignment>>({
    queryKey: ["offering", selectedOfferingId, "assignments", assignmentsPage],
    queryFn: () =>
      apiRequest(
        `/offerings/${selectedOfferingId}/assignments?page=${assignmentsPage}&page_size=15`
      ),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const submissionsQuery = useQuery<PaginatedResponse<Submission>>({
    queryKey: ["assignment", gradingAssignment?.id, "submissions"],
    queryFn: () =>
      apiRequest(
        `/assignments/${gradingAssignment!.id}/submissions?page_size=100`
      ),
    enabled: Boolean(gradingAssignment),
  });

  const gradesQuery = useQuery<PaginatedResponse<Grade>>({
    queryKey: ["assignment", gradingAssignment?.id, "grades"],
    queryFn: () =>
      apiRequest(`/assignments/${gradingAssignment!.id}/grades?page_size=100`),
    enabled: Boolean(gradingAssignment),
  });

  const assignments = assignmentsQuery.data?.items || [];
  const submissions = submissionsQuery.data?.items || [];
  const grades = gradesQuery.data?.items || [];

  const gradeBySubmissionId = React.useMemo(() => {
    const map = new Map<string, Grade>();
    for (const g of grades) {
      map.set(g.submission_id, g);
    }
    return map;
  }, [grades]);

  // Reset modal view/filter when opening a different assignment
  React.useEffect(() => {
    setGradeViewMode("speedgrader");
    setGradeFilter("all");
    setSelectedSubmissionId("");
    setIsEditingGrade(false);
    setLetterManuallyEdited(false);
  }, [gradingAssignment?.id]);

  // Live grading statistics for the open assignment
  const gradingStats = React.useMemo(() => {
    const total = submissions.length;
    let graded = 0;
    let drafts = 0;
    let pctSum = 0;
    for (const s of submissions) {
      const g = gradeBySubmissionId.get(s.id);
      if (g) {
        graded += 1;
        if (!g.is_published) drafts += 1;
        if (g.max_score > 0) {
          pctSum += (g.score / g.max_score) * 100;
        }
      }
    }
    const ungraded = total - graded;
    const avgPct = graded > 0 ? Math.round((pctSum / graded) * 10) / 10 : null;
    return { total, graded, ungraded, drafts, avgPct };
  }, [submissions, gradeBySubmissionId]);

  const filteredSubmissions = React.useMemo(() => {
    if (gradeFilter === "ungraded") {
      return submissions.filter((s) => !gradeBySubmissionId.has(s.id));
    }
    if (gradeFilter === "graded") {
      return submissions.filter((s) => gradeBySubmissionId.has(s.id));
    }
    if (gradeFilter === "draft") {
      return submissions.filter((s) => {
        const g = gradeBySubmissionId.get(s.id);
        return Boolean(g && !g.is_published);
      });
    }
    return submissions;
  }, [submissions, gradeBySubmissionId, gradeFilter]);

  const selectedSubmission =
    filteredSubmissions.find((s) => s.id === selectedSubmissionId) ||
    filteredSubmissions[0] ||
    null;

  const selectedGrade = selectedSubmission
    ? gradeBySubmissionId.get(selectedSubmission.id) || null
    : null;

  const currentSubmissionIdx = selectedSubmission
    ? filteredSubmissions.findIndex((s) => s.id === selectedSubmission.id)
    : -1;
  const hasPrevSubmission = currentSubmissionIdx > 0;
  const hasNextSubmission =
    currentSubmissionIdx >= 0 &&
    currentSubmissionIdx < filteredSubmissions.length - 1;

  const populateGradeForm = React.useCallback((existing: Grade | null) => {
    if (existing) {
      setGradeScore(String(existing.score));
      setGradeLetter(existing.letter_grade || "");
      setGradeFeedback(existing.feedback || "");
      setGradePublished(existing.is_published);
      setIsEditingGrade(false);
      setLetterManuallyEdited(Boolean(existing.letter_grade));
    } else {
      setGradeScore("");
      setGradeLetter("");
      setGradeFeedback("");
      setGradePublished(true);
      setIsEditingGrade(true);
      setLetterManuallyEdited(false);
    }
  }, []);

  React.useEffect(() => {
    if (!selectedSubmission) return;
    if (selectedSubmission.id !== selectedSubmissionId) {
      setSelectedSubmissionId(selectedSubmission.id);
    }
    populateGradeForm(gradeBySubmissionId.get(selectedSubmission.id) || null);
  }, [
    selectedSubmission?.id,
    selectedGrade?.updated_at,
    populateGradeForm,
    gradeBySubmissionId,
    selectedSubmissionId,
    selectedSubmission,
  ]);

  const invalidateAssignments = () => {
    queryClient.invalidateQueries({
      queryKey: ["offering", selectedOfferingId, "assignments"],
    });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<Assignment>(`/offerings/${selectedOfferingId}/assignments`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          instructions: instructions.trim(),
          due_at: dueDate ? `${dueDate}T23:59:00Z` : null,
          max_score: Number(maxScore) || 100,
          allow_late_submissions: allowLate,
          allow_resubmissions: allowResubmit,
          status: assignStatus,
        }),
      }),
    onSuccess: () => {
      toast.success("Assignment created.");
      setTitle("");
      setInstructions("");
      setDueDate("");
      invalidateAssignments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not create assignment."
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      assignmentId,
      body,
    }: {
      assignmentId: string;
      body: Record<string, unknown>;
    }) =>
      apiRequest<Assignment>(
        `/offerings/${selectedOfferingId}/assignments/${assignmentId}`,
        {
          method: "PATCH",
          body: JSON.stringify(body),
        }
      ),
    onSuccess: () => {
      toast.success("Assignment updated.");
      setEditing(null);
      invalidateAssignments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not update assignment."
      );
    },
  });

  const gradeMutation = useMutation({
    mutationFn: async (opts?: { advanceNext?: boolean }) => {
      if (!selectedSubmission) throw new Error("No submission selected");
      const nextSubId =
        opts?.advanceNext && hasNextSubmission
          ? filteredSubmissions[currentSubmissionIdx + 1]?.id
          : undefined;
      const saved = await apiRequest<Grade>(
        `/submissions/${selectedSubmission.id}/grade`,
        {
          method: "PUT",
          body: JSON.stringify({
            score: Number(gradeScore),
            letter_grade: gradeLetter.trim() || null,
            feedback: gradeFeedback.trim() || null,
            is_published: gradePublished,
          }),
        }
      );
      return { saved, nextSubId };
    },
    onSuccess: ({ nextSubId }) => {
      toast.success(
        gradePublished ? "Grade published to student & parents." : "Draft grade saved."
      );
      setIsEditingGrade(false);
      queryClient.invalidateQueries({
        queryKey: ["assignment", gradingAssignment?.id, "grades"],
      });
      if (nextSubId) {
        setSelectedSubmissionId(nextSubId);
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save grade."
      );
    },
  });

  const handleSaveGrade = (advanceNext = false) => {
    const numericScore = Number(gradeScore);
    if (
      gradeScore === "" ||
      Number.isNaN(numericScore) ||
      numericScore < 0 ||
      (gradingAssignment && numericScore > gradingAssignment.max_score)
    ) {
      toast.error(
        `Score must be between 0 and ${gradingAssignment?.max_score}.`
      );
      return;
    }
    gradeMutation.mutate({ advanceNext });
  };

  const openEdit = (a: Assignment) => {
    setEditing(a);
    setEditTitle(a.title);
    setEditInstructions(a.instructions);
    setEditDueDate(a.due_at ? a.due_at.slice(0, 10) : "");
    setEditMaxScore(String(a.max_score));
    setEditAllowLate(a.allow_late_submissions);
    setEditAllowResubmit(a.allow_resubmissions);
    setEditStatus(a.status === "draft" ? "draft" : "published");
  };

  return (
    <PortalShell>
      {!isTeacher ? (
        <EmptyState
          icon={ClipboardList}
          title="Teacher access required"
          description="Sign in with an active Teacher membership to manage assignments and grading."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Teacher Grading
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Assignments &amp; Split-Screen Grading
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Create assignments, attach worksheets, and review student submissions
                with draft-to-publish grading.
              </p>
            </div>
            {offerings.length > 0 && (
              <div className="w-full sm:w-72">
                <Label htmlFor="assign-offering" className="mb-1 block text-xs">
                  Subject Offering
                </Label>
                <SelectField
                  id="assign-offering"
                  value={selectedOfferingId}
                  onChange={(e) => setSelectedOfferingId(e.target.value)}
                >
                  {offerings.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.subject_code} · {o.subject_name} (
                      {o.year_level_name ? `${o.year_level_name} — ` : ""}
                      {o.class_group_name})
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
          </div>

          {offerings.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No offerings assigned yet"
              description="Once your school admin assigns you to a subject offering, you can publish assignments here."
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Create Assignment */}
              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="text-base">New Assignment</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (title.trim().length < 2) {
                        toast.error("Title must be at least 2 characters.");
                        return;
                      }
                      if (!instructions.trim()) {
                        toast.error("Instructions are required.");
                        return;
                      }
                      if (!Number(maxScore) || Number(maxScore) <= 0) {
                        toast.error("Max score must be greater than 0.");
                        return;
                      }
                      createMutation.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="a-title">Title</Label>
                      <Input
                        id="a-title"
                        required
                        placeholder="e.g. Lab Report #1 — Pendulum Motion"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="a-instr">Instructions</Label>
                      <RichTextEditor
                        id="a-instr"
                        required
                        rows={7}
                        placeholder="Paste or type your assignment questions, rubric expectations, and instructions..."
                        value={instructions}
                        onChange={setInstructions}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="a-due">Due date (optional)</Label>
                        <DatePicker
                          id="a-due"
                          value={dueDate}
                          onChange={setDueDate}
                          placeholder="No due date"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="a-max">Max score</Label>
                        <Input
                          id="a-max"
                          type="number"
                          min={1}
                          step="0.5"
                          required
                          value={maxScore}
                          onChange={(e) => setMaxScore(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowLate}
                          onChange={(e) => setAllowLate(e.target.checked)}
                          className="accent-primary"
                        />
                        Allow late submissions
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowResubmit}
                          onChange={(e) => setAllowResubmit(e.target.checked)}
                          className="accent-primary"
                        />
                        Allow resubmissions
                      </label>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="a-status">Visibility</Label>
                      <SelectField
                        id="a-status"
                        value={assignStatus}
                        onChange={(e) =>
                          setAssignStatus(
                            e.target.value === "draft" ? "draft" : "published"
                          )
                        }
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                      </SelectField>
                    </div>
                    <Button type="submit" disabled={createMutation.isPending}>
                      {createMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                      Create Assignment
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Assignments List */}
              <Card className="lg:col-span-7">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    Assignments ({assignmentsQuery.data?.meta.total ?? assignments.length})
                  </CardTitle>
                  {assignments.length > 1 && (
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
                        ? "Collapse All"
                        : "Expand All"}
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {assignmentsQuery.isLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading assignments...
                    </div>
                  ) : assignments.length === 0 ? (
                    <EmptyState
                      icon={ClipboardList}
                      title="No assignments yet"
                      description="Create an assignment to collect text and file submissions from students."
                    />
                  ) : (
                    assignments.map((a, idx) => {
                      const isOpen = expandedAssignments[a.id] ?? idx === 0;
                      return (
                        <div
                          key={a.id}
                          className="overflow-hidden rounded-2xl border border-border bg-muted/30"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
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
                                  <Badge
                                    variant={
                                      a.status === "published" ? "success" : "accent"
                                    }
                                    className="text-[10px]"
                                  >
                                    {a.status}
                                  </Badge>
                                  <Badge variant="outline" className="font-mono text-[10px]">
                                    Max {a.max_score} pts
                                  </Badge>
                                  {a.attachments.length > 0 && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                      <Paperclip className="h-2.5 w-2.5" />
                                      {a.attachments.length}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3" />
                                    {a.due_at
                                      ? `Due ${a.due_at.slice(0, 10)}`
                                      : "No due date"}
                                  </span>
                                  <span>·</span>
                                  <span>
                                    {a.allow_late_submissions
                                      ? "Late allowed"
                                      : "No late"}
                                  </span>
                                  <span>·</span>
                                  <span>
                                    {a.allow_resubmissions
                                      ? "Resubmit allowed"
                                      : "Single submit"}
                                  </span>
                                </p>
                              </div>
                            </button>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setGradingAssignment(a);
                                  setSelectedSubmissionId("");
                                }}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Review &amp; Grade
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  updateMutation.mutate({
                                    assignmentId: a.id,
                                    body: {
                                      status:
                                        a.status === "published"
                                          ? "draft"
                                          : "published",
                                    },
                                  })
                                }
                              >
                                {a.status === "published" ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit ${a.title}`}
                                onClick={() => openEdit(a)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>

                          {isOpen && (
                            <div className="space-y-3 border-t border-border/60 bg-background/40 px-4 py-3.5">
                              <FormattedText text={a.instructions} />
                              <FileAttachmentList files={a.attachments} />
                              <AttachmentUploader
                                uploadPath={`/offerings/${selectedOfferingId}/assignments/${a.id}/attachments`}
                                onUploaded={invalidateAssignments}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                  <PaginationBar
                    meta={assignmentsQuery.data?.meta}
                    onPageChange={setAssignmentsPage}
                  />
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* SpeedGrader & Grades Table Dialog */}
      <Dialog
        open={gradingAssignment !== null}
        onOpenChange={(open) => {
          if (!open) setGradingAssignment(null);
        }}
      >
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-primary" />
                  <span>{gradingAssignment?.title}</span>
                </DialogTitle>
                <DialogDescription className="mt-1">
                  Max score: {gradingAssignment?.max_score} pts ·{" "}
                  {gradingAssignment?.allow_resubmissions
                    ? "Multiple submissions allowed"
                    : "Single submission"}
                </DialogDescription>
              </div>

              {submissions.length > 0 && (
                <div className="inline-flex items-center rounded-xl border border-border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => setGradeViewMode("speedgrader")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                      gradeViewMode === "speedgrader"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <PanelLeft className="h-3.5 w-3.5" />
                    SpeedGrader
                  </button>
                  <button
                    type="button"
                    onClick={() => setGradeViewMode("table")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                      gradeViewMode === "table"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    Grades Table
                  </button>
                </div>
              )}
            </div>
          </DialogHeader>

          {submissionsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading student submissions...
            </div>
          ) : submissions.length === 0 ? (
            <div className="py-6">
              <EmptyState
                icon={FileText}
                title="No submissions yet"
                description="Student submissions will appear here as soon as enrolled students submit their work."
              />
            </div>
          ) : (
            <div className="mt-2 space-y-4">
              {/* Top Progress Strip */}
              <div className="rounded-2xl border border-border bg-muted/25 p-3.5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Submitted
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-foreground">
                      {gradingStats.total}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Graded
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      {gradingStats.graded}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        / {gradingStats.total}
                      </span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Ungraded
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 font-mono text-lg font-bold",
                        gradingStats.ungraded > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                      )}
                    >
                      {gradingStats.ungraded}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Average Score
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-primary">
                      {gradingStats.avgPct !== null
                        ? `${gradingStats.avgPct}%`
                        : "—"}
                    </p>
                  </div>
                </div>

                {/* Progress Bar + Filter Pills */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: "All", count: gradingStats.total },
                        {
                          id: "ungraded",
                          label: "Ungraded",
                          count: gradingStats.ungraded,
                        },
                        {
                          id: "graded",
                          label: "Graded",
                          count: gradingStats.graded,
                        },
                        {
                          id: "draft",
                          label: "Drafts",
                          count: gradingStats.drafts,
                        },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setGradeFilter(pill.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition",
                          gradeFilter === pill.id
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "bg-card text-muted-foreground border border-border hover:text-foreground"
                        )}
                      >
                        {pill.label}
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.2 font-mono text-[10px]",
                            gradeFilter === pill.id
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          {pill.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{
                          width: `${
                            gradingStats.total > 0
                              ? Math.round(
                                  (gradingStats.graded / gradingStats.total) *
                                    100
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {gradingStats.total > 0
                        ? Math.round(
                            (gradingStats.graded / gradingStats.total) * 100
                          )
                        : 0}
                      % graded
                    </span>
                  </div>
                </div>
              </div>

              {filteredSubmissions.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No submissions match this filter.
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Switch back to All to see every submitted student.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => setGradeFilter("all")}
                  >
                    Show All ({gradingStats.total})
                  </Button>
                </div>
              ) : gradeViewMode === "table" ? (
                /* Grades Table View */
                <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-3 py-3 font-semibold">Ver</th>
                        <th className="px-3 py-3 font-semibold">Submitted</th>
                        <th className="px-3 py-3 font-semibold">Score</th>
                        <th className="px-3 py-3 font-semibold">%</th>
                        <th className="px-3 py-3 font-semibold">Status</th>
                        <th className="px-3 py-3 font-semibold">Feedback</th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredSubmissions.map((s) => {
                        const g = gradeBySubmissionId.get(s.id);
                        const pct =
                          g && g.max_score > 0
                            ? Math.round((g.score / g.max_score) * 1000) / 10
                            : null;
                        return (
                          <tr
                            key={s.id}
                            onClick={() => {
                              setSelectedSubmissionId(s.id);
                              setGradeViewMode("speedgrader");
                            }}
                            className="cursor-pointer transition hover:bg-muted/35"
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-foreground">
                                {s.student_full_name || s.student_email}
                              </p>
                              {s.is_late && (
                                <Badge variant="accent" className="mt-0.5 text-[10px]">
                                  Late
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              v{s.version_number}
                            </td>
                            <td className="px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">
                              {new Date(s.submitted_at).toLocaleDateString()}
                            </td>
                            <td className="px-3 py-3 font-mono font-semibold text-foreground whitespace-nowrap">
                              {g ? (
                                <>
                                  {g.score} / {g.max_score}
                                  {g.letter_grade ? (
                                    <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-bold">
                                      {g.letter_grade}
                                    </span>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              {pct !== null ? `${pct}%` : "—"}
                            </td>
                            <td className="px-3 py-3">
                              {g ? (
                                g.is_published ? (
                                  <Badge variant="success">Published</Badge>
                                ) : (
                                  <Badge variant="accent">Draft</Badge>
                                )
                              ) : (
                                <Badge variant="outline">Ungraded</Badge>
                              )}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-3 text-xs text-muted-foreground">
                              {g?.feedback || "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant={g ? "outline" : "default"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedSubmissionId(s.id);
                                  setGradeViewMode("speedgrader");
                                }}
                              >
                                {g ? "View / Edit" : "Grade"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* SpeedGrader 3-Pane View */
                <div className="grid gap-4 lg:grid-cols-12">
                  {/* Left Queue: Filtered Student List */}
                  <div className="flex flex-col rounded-2xl border border-border bg-muted/20 p-3 lg:col-span-3">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Queue ({currentSubmissionIdx + 1}/
                        {filteredSubmissions.length})
                      </p>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 w-7 p-0"
                          disabled={!hasPrevSubmission}
                          title="Previous student"
                          onClick={() => {
                            if (hasPrevSubmission) {
                              setSelectedSubmissionId(
                                filteredSubmissions[currentSubmissionIdx - 1].id
                              );
                            }
                          }}
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 w-7 p-0"
                          disabled={!hasNextSubmission}
                          title="Next student"
                          onClick={() => {
                            if (hasNextSubmission) {
                              setSelectedSubmissionId(
                                filteredSubmissions[currentSubmissionIdx + 1].id
                              );
                            }
                          }}
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="max-h-[54vh] space-y-1.5 overflow-y-auto pr-1">
                      {filteredSubmissions.map((s) => {
                        const g = gradeBySubmissionId.get(s.id);
                        const isActive = selectedSubmission?.id === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedSubmissionId(s.id)}
                            className={cn(
                              "w-full rounded-xl border p-2.5 text-left transition",
                              isActive
                                ? "border-primary bg-primary/10 shadow-sm"
                                : "border-border/70 bg-card hover:bg-muted/40"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {s.student_full_name || s.student_email}
                              </p>
                              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                                v{s.version_number}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {g ? (
                                g.is_published ? (
                                  <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    {g.score}/{g.max_score}
                                    {g.letter_grade ? ` · ${g.letter_grade}` : ""}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                    Draft · {g.score}/{g.max_score}
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Ungraded
                                </span>
                              )}
                              {s.is_late && (
                                <span className="inline-flex items-center rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                  Late
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Center Pane: Student Submission Content */}
                  <div className="lg:col-span-5">
                    {selectedSubmission && (
                      <div className="space-y-3 rounded-2xl border border-border bg-muted/25 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-foreground">
                              {selectedSubmission.student_full_name ||
                                selectedSubmission.student_email}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Submitted{" "}
                              {new Date(
                                selectedSubmission.submitted_at
                              ).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <Badge variant="outline" className="font-mono">
                              v{selectedSubmission.version_number}
                            </Badge>
                            {selectedSubmission.is_late && (
                              <Badge variant="accent">Late</Badge>
                            )}
                          </div>
                        </div>

                        <div className="max-h-[42vh] overflow-y-auto rounded-xl border border-border bg-card p-3.5 text-sm text-foreground">
                          {selectedSubmission.text_content ? (
                            <FormattedText
                              text={selectedSubmission.text_content}
                            />
                          ) : (
                            <span className="italic text-muted-foreground">
                              No typed text content submitted.
                            </span>
                          )}
                        </div>

                        <FileAttachmentList
                          files={selectedSubmission.attachments}
                        />
                      </div>
                    )}
                  </div>

                  {/* Right Pane: Grade Summary Card OR Interactive Grading Form */}
                  <div className="lg:col-span-4">
                    {selectedSubmission &&
                      (selectedGrade && !isEditingGrade ? (
                        <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                              Saved Grade
                            </p>
                            {selectedGrade.is_published ? (
                              <Badge variant="success">Published</Badge>
                            ) : (
                              <Badge variant="accent">Draft</Badge>
                            )}
                          </div>

                          <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <div>
                                <span className="font-mono text-2xl font-bold text-foreground">
                                  {selectedGrade.score}
                                </span>
                                <span className="ml-1 font-mono text-sm text-muted-foreground">
                                  / {selectedGrade.max_score}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {selectedGrade.max_score > 0 && (
                                  <Badge variant="outline" className="font-mono">
                                    {Math.round(
                                      (selectedGrade.score /
                                        selectedGrade.max_score) *
                                        1000
                                    ) / 10}
                                    %
                                  </Badge>
                                )}
                                {selectedGrade.letter_grade && (
                                  <Badge variant="secondary" className="font-mono font-bold">
                                    {selectedGrade.letter_grade}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <p className="text-xs font-semibold text-muted-foreground">
                              Teacher Feedback
                            </p>
                            <div className="rounded-xl border border-border/60 bg-background/60 p-3 text-sm text-foreground">
                              {selectedGrade.feedback ? (
                                <p className="whitespace-pre-wrap">
                                  {selectedGrade.feedback}
                                </p>
                              ) : (
                                <span className="italic text-muted-foreground">
                                  No feedback provided.
                                </span>
                              )}
                            </div>
                          </div>

                          <p className="text-[11px] text-muted-foreground">
                            Graded{" "}
                            {new Date(selectedGrade.graded_at).toLocaleString()}
                            {selectedGrade.updated_at !==
                              selectedGrade.graded_at &&
                              ` · Updated ${new Date(
                                selectedGrade.updated_at
                              ).toLocaleString()}`}
                          </p>

                          <div className="flex flex-col gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full"
                              onClick={() => setIsEditingGrade(true)}
                            >
                              <Pencil className="h-4 w-4" />
                              Edit Grade
                            </Button>
                            {hasNextSubmission && (
                              <Button
                                type="button"
                                className="w-full"
                                onClick={() =>
                                  setSelectedSubmissionId(
                                    filteredSubmissions[
                                      currentSubmissionIdx + 1
                                    ].id
                                  )
                                }
                              >
                                Next Student
                                <ArrowRight className="h-4 w-4" />
                              </Button>
                            )}
                          </div>

                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            Re-grading updates this submission&apos;s grade and
                            records the change in the audit log.
                          </p>
                        </div>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveGrade(false);
                          }}
                          className="space-y-4 rounded-2xl border border-border bg-card p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                              {selectedGrade
                                ? "Edit Grade"
                                : "Grade & Feedback"}
                            </p>
                            {selectedGrade && (
                              <button
                                type="button"
                                onClick={() => populateGradeForm(selectedGrade)}
                                className="text-xs font-medium text-muted-foreground hover:text-foreground"
                              >
                                Cancel
                              </button>
                            )}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1">
                                <Label htmlFor="g-score">
                                  Score (0–{gradingAssignment?.max_score})
                                </Label>
                                {gradeScore !== "" &&
                                  !Number.isNaN(Number(gradeScore)) &&
                                  gradingAssignment &&
                                  gradingAssignment.max_score > 0 && (
                                    <span className="font-mono text-[11px] font-semibold text-primary">
                                      {Math.round(
                                        (Number(gradeScore) /
                                          gradingAssignment.max_score) *
                                          1000
                                      ) / 10}
                                      %
                                    </span>
                                  )}
                              </div>
                              <Input
                                id="g-score"
                                type="number"
                                min={0}
                                max={gradingAssignment?.max_score}
                                step="0.5"
                                required
                                value={gradeScore}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setGradeScore(val);
                                  if (
                                    !letterManuallyEdited &&
                                    gradingAssignment
                                  ) {
                                    if (val === "") {
                                      setGradeLetter("");
                                    } else {
                                      setGradeLetter(
                                        suggestLetterGrade(
                                          Number(val),
                                          gradingAssignment.max_score
                                        )
                                      );
                                    }
                                  }
                                }}
                                className="font-mono"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="g-letter">Letter (auto)</Label>
                              <Input
                                id="g-letter"
                                placeholder="e.g. A+"
                                maxLength={10}
                                value={gradeLetter}
                                onChange={(e) => {
                                  setGradeLetter(e.target.value);
                                  setLetterManuallyEdited(
                                    e.target.value.trim().length > 0
                                  );
                                }}
                                className="font-mono uppercase"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor="g-feedback">Teacher feedback</Label>
                            <textarea
                              id="g-feedback"
                              rows={4}
                              placeholder="Constructive feedback visible to student and approved parents when published..."
                              value={gradeFeedback}
                              onChange={(e) => setGradeFeedback(e.target.value)}
                              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </div>

                          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={gradePublished}
                              onChange={(e) =>
                                setGradePublished(e.target.checked)
                              }
                              className="accent-primary"
                            />
                            Publish grade &amp; feedback immediately
                          </label>

                          <div className="flex flex-col gap-2">
                            {hasNextSubmission && (
                              <Button
                                type="button"
                                className="w-full"
                                disabled={gradeMutation.isPending}
                                onClick={() => handleSaveGrade(true)}
                              >
                                {gradeMutation.isPending ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <ArrowRight className="h-4 w-4" />
                                )}
                                Save &amp; Next Student
                              </Button>
                            )}
                            <Button
                              type="submit"
                              variant={hasNextSubmission ? "outline" : "default"}
                              className="w-full"
                              disabled={gradeMutation.isPending}
                            >
                              {gradeMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Save className="h-4 w-4" />
                              )}
                              {gradePublished
                                ? "Save & Publish Grade"
                                : "Save Draft Grade"}
                            </Button>
                          </div>
                        </form>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Assignment Dialog */}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !updateMutation.isPending) setEditing(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Assignment</DialogTitle>
            <DialogDescription>
              Update instructions, deadline, scoring, or submission policy.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateMutation.mutate({
                  assignmentId: editing.id,
                  body: {
                    title: editTitle.trim(),
                    instructions: editInstructions.trim(),
                    due_at: editDueDate ? `${editDueDate}T23:59:00Z` : null,
                    max_score: Number(editMaxScore) || 100,
                    allow_late_submissions: editAllowLate,
                    allow_resubmissions: editAllowResubmit,
                    status: editStatus,
                  },
                });
              }}
              className="mt-4 space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="ea-title">Title</Label>
                <Input
                  id="ea-title"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ea-instr">Instructions</Label>
                <RichTextEditor
                  id="ea-instr"
                  required
                  rows={7}
                  value={editInstructions}
                  onChange={setEditInstructions}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ea-due">Due date</Label>
                  <DatePicker
                    id="ea-due"
                    value={editDueDate}
                    onChange={setEditDueDate}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ea-max">Max score</Label>
                  <Input
                    id="ea-max"
                    type="number"
                    min={1}
                    step="0.5"
                    required
                    value={editMaxScore}
                    onChange={(e) => setEditMaxScore(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editAllowLate}
                    onChange={(e) => setEditAllowLate(e.target.checked)}
                    className="accent-primary"
                  />
                  Allow late
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editAllowResubmit}
                    onChange={(e) => setEditAllowResubmit(e.target.checked)}
                    className="accent-primary"
                  />
                  Allow resubmit
                </label>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ea-status">Status</Label>
                <SelectField
                  id="ea-status"
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(
                      e.target.value === "draft" ? "draft" : "published"
                    )
                  }
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </SelectField>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </PortalShell>
  );
}
