"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Save,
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

  // Split-screen grading dialog
  const [gradingAssignment, setGradingAssignment] =
    React.useState<Assignment | null>(null);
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

  const selectedSubmission =
    submissions.find((s) => s.id === selectedSubmissionId) || submissions[0] || null;

  React.useEffect(() => {
    if (!selectedSubmission) return;
    if (selectedSubmission.id !== selectedSubmissionId) {
      setSelectedSubmissionId(selectedSubmission.id);
    }
    const existing = gradeBySubmissionId.get(selectedSubmission.id);
    if (existing) {
      setGradeScore(String(existing.score));
      setGradeLetter(existing.letter_grade || "");
      setGradeFeedback(existing.feedback || "");
      setGradePublished(existing.is_published);
    } else {
      setGradeScore("");
      setGradeLetter("");
      setGradeFeedback("");
      setGradePublished(true);
    }
  }, [selectedSubmission, selectedSubmissionId, gradeBySubmissionId]);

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
    mutationFn: () => {
      if (!selectedSubmission) throw new Error("No submission selected");
      return apiRequest<Grade>(`/submissions/${selectedSubmission.id}/grade`, {
        method: "PUT",
        body: JSON.stringify({
          score: Number(gradeScore),
          letter_grade: gradeLetter.trim() || null,
          feedback: gradeFeedback.trim() || null,
          is_published: gradePublished,
        }),
      });
    },
    onSuccess: () => {
      toast.success(
        gradePublished ? "Grade published to student & parents." : "Draft grade saved."
      );
      queryClient.invalidateQueries({
        queryKey: ["assignment", gradingAssignment?.id, "grades"],
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save grade."
      );
    },
  });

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

      {/* Split-Screen Grading Dialog */}
      <Dialog
        open={gradingAssignment !== null}
        onOpenChange={(open) => {
          if (!open) setGradingAssignment(null);
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Grade Submissions — {gradingAssignment?.title}
            </DialogTitle>
            <DialogDescription>
              Max score: {gradingAssignment?.max_score} pts · Review student work on
              the left and save draft or published grades on the right.
            </DialogDescription>
          </DialogHeader>

          {submissionsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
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
            <div className="mt-4 grid gap-5 lg:grid-cols-12">
              {/* Left Pane: Submission List & Content */}
              <div className="space-y-4 lg:col-span-7">
                <div className="space-y-1.5">
                  <Label htmlFor="sub-select">
                    Student submission ({submissions.length})
                  </Label>
                  <SelectField
                    id="sub-select"
                    value={selectedSubmission?.id || ""}
                    onChange={(e) => setSelectedSubmissionId(e.target.value)}
                  >
                    {submissions.map((s) => {
                      const g = gradeBySubmissionId.get(s.id);
                      return (
                        <option key={s.id} value={s.id}>
                          {s.student_full_name || s.student_email} · v
                          {s.version_number}
                          {s.is_late ? " (Late)" : ""}
                          {g
                            ? ` — ${g.score}/${g.max_score} (${g.is_published ? "Published" : "Draft"})`
                            : " — Ungraded"}
                        </option>
                      );
                    })}
                  </SelectField>
                </div>

                {selectedSubmission && (
                  <div className="space-y-3 rounded-2xl border border-border bg-muted/35 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {selectedSubmission.student_full_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Submitted{" "}
                          {new Date(selectedSubmission.submitted_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Badge variant="outline" className="font-mono">
                          v{selectedSubmission.version_number}
                        </Badge>
                        {selectedSubmission.is_late && (
                          <Badge variant="accent">Late</Badge>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-border bg-card p-3.5 text-sm text-foreground">
                      {selectedSubmission.text_content ? (
                        <FormattedText text={selectedSubmission.text_content} />
                      ) : (
                        <span className="italic text-muted-foreground">
                          No typed text content submitted.
                        </span>
                      )}
                    </div>

                    <FileAttachmentList files={selectedSubmission.attachments} />
                  </div>
                )}
              </div>

              {/* Right Pane: Grading Form */}
              <div className="lg:col-span-5">
                {selectedSubmission && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const numericScore = Number(gradeScore);
                      if (
                        gradeScore === "" ||
                        Number.isNaN(numericScore) ||
                        numericScore < 0 ||
                        (gradingAssignment &&
                          numericScore > gradingAssignment.max_score)
                      ) {
                        toast.error(
                          `Score must be between 0 and ${gradingAssignment?.max_score}.`
                        );
                        return;
                      }
                      gradeMutation.mutate();
                    }}
                    className="space-y-4 rounded-2xl border border-border bg-card p-4"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                      Grade &amp; Feedback
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="g-score">
                          Score (0–{gradingAssignment?.max_score})
                        </Label>
                        <Input
                          id="g-score"
                          type="number"
                          min={0}
                          max={gradingAssignment?.max_score}
                          step="0.5"
                          required
                          value={gradeScore}
                          onChange={(e) => setGradeScore(e.target.value)}
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="g-letter">Letter (optional)</Label>
                        <Input
                          id="g-letter"
                          placeholder="e.g. A1"
                          maxLength={10}
                          value={gradeLetter}
                          onChange={(e) => setGradeLetter(e.target.value)}
                          className="font-mono uppercase"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="g-feedback">Teacher feedback</Label>
                      <textarea
                        id="g-feedback"
                        rows={5}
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
                        onChange={(e) => setGradePublished(e.target.checked)}
                        className="accent-primary"
                      />
                      Publish grade &amp; feedback immediately
                    </label>
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={gradeMutation.isPending}
                    >
                      {gradeMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {gradePublished ? "Save & Publish Grade" : "Save Draft Grade"}
                    </Button>
                  </form>
                )}
              </div>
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
