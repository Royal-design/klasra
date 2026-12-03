"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileCheck2,
  FileText,
  ListChecks,
  Loader2,
  PanelLeft,
  Paperclip,
  Plus,
  Save,
  ShieldAlert,
  Table2,
  Trash2,
  Upload,
  X,
  XCircle,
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
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  Assessment,
  AssessmentAnalytics,
  AssessmentAttempt,
  AssessmentStatus,
  AssessmentType,
  BulkQuestionInput,
  BulkQuestionParseResponse,
  PaginatedResponse,
  QuestionType,
  SubjectOffering,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export default function TeacherAssessmentsPage() {
  const { activeMembership } = useAuth();
  const isTeacher = activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [selectedOfferingId, setSelectedOfferingId] = React.useState("");

  // Create assessment form
  const [title, setTitle] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [assessType, setAssessType] = React.useState<AssessmentType>("quiz");
  const [timeLimit, setTimeLimit] = React.useState("30");
  const [maxAttempts, setMaxAttempts] = React.useState("1");
  const [availFrom, setAvailFrom] = React.useState("");
  const [availUntil, setAvailUntil] = React.useState("");
  const [shuffleQ, setShuffleQ] = React.useState(false);
  const [shuffleOpt, setShuffleOpt] = React.useState(false);
  const [showImmediate, setShowImmediate] = React.useState(true);
  const [enableProctoring, setEnableProctoring] = React.useState(false);
  const [maxTabSwitches, setMaxTabSwitches] = React.useState("3");
  const [allowCalculator, setAllowCalculator] = React.useState(false);

  // Question builder dialog
  const [builderAssessmentId, setBuilderAssessmentId] = React.useState<
    string | null
  >(null);
  const [builderTab, setBuilderTab] = React.useState<"single" | "bulk">("single");
  const [bulkSource, setBulkSource] = React.useState<"file" | "paste">("file");
  const [bulkFile, setBulkFile] = React.useState<File | null>(null);
  const [bulkPasteText, setBulkPasteText] = React.useState("");
  const [parsedPreview, setParsedPreview] =
    React.useState<BulkQuestionParseResponse | null>(null);
  const [previewQuestions, setPreviewQuestions] = React.useState<
    BulkQuestionInput[]
  >([]);
  const [qType, setQType] = React.useState<QuestionType>("single_choice");
  const [qPrompt, setQPrompt] = React.useState("");
  const [qPoints, setQPoints] = React.useState("2");
  const [optA, setOptA] = React.useState("");
  const [optB, setOptB] = React.useState("");
  const [optC, setOptC] = React.useState("");
  const [optD, setOptD] = React.useState("");
  const [correctKeys, setCorrectKeys] = React.useState<string[]>(["A"]);

  // Attempts grading dialog (SpeedGrader + Results Table)
  const [attemptsAssessment, setAttemptsAssessment] =
    React.useState<Assessment | null>(null);
  const [attemptViewMode, setAttemptViewMode] = React.useState<
    "speedgrader" | "table" | "analytics"
  >("speedgrader");
  const [attemptFilter, setAttemptFilter] = React.useState<
    "all" | "needs_grading" | "published" | "in_progress"
  >("all");
  const [questionFilter, setQuestionFilter] = React.useState<"all" | "essays">(
    "all"
  );
  const [selectedAttemptId, setSelectedAttemptId] = React.useState("");
  const [manualGrades, setManualGrades] = React.useState<
    Record<string, { points: string; feedback: string }>
  >({});
  const [attemptFeedback, setAttemptFeedback] = React.useState("");
  const [attemptPublished, setAttemptPublished] = React.useState(true);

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

  const [assessmentsPage, setAssessmentsPage] = React.useState(1);

  React.useEffect(() => {
    setAssessmentsPage(1);
  }, [selectedOfferingId]);

  const assessmentsQuery = useQuery<PaginatedResponse<Assessment>>({
    queryKey: ["offering", selectedOfferingId, "assessments", assessmentsPage],
    queryFn: () =>
      apiRequest(
        `/offerings/${selectedOfferingId}/assessments?page=${assessmentsPage}&page_size=15`
      ),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const assessments = assessmentsQuery.data?.items || [];
  const builderAssessment =
    assessments.find((a) => a.id === builderAssessmentId) || null;

  const attemptsQuery = useQuery<PaginatedResponse<AssessmentAttempt>>({
    queryKey: ["assessment", attemptsAssessment?.id, "attempts"],
    queryFn: () =>
      apiRequest(`/assessments/${attemptsAssessment!.id}/attempts?page_size=100`),
    enabled: Boolean(attemptsAssessment),
  });

  const analyticsQuery = useQuery<AssessmentAnalytics>({
    queryKey: ["assessment", attemptsAssessment?.id, "analytics"],
    queryFn: () =>
      apiRequest(`/assessments/${attemptsAssessment!.id}/analytics`),
    enabled: Boolean(attemptsAssessment && attemptViewMode === "analytics"),
  });
  const attempts = attemptsQuery.data?.items || [];

  // Reset modal view/filters when switching assessment
  React.useEffect(() => {
    setAttemptViewMode("speedgrader");
    setAttemptFilter("all");
    setQuestionFilter("all");
    setSelectedAttemptId("");
  }, [attemptsAssessment?.id]);

  const attemptStats = React.useMemo(() => {
    let published = 0;
    let needsGrading = 0;
    let inProgress = 0;
    let pctSum = 0;
    let scoredCount = 0;
    for (const att of attempts) {
      if (att.status === "in_progress") {
        inProgress += 1;
      } else if (att.is_published) {
        published += 1;
      } else {
        needsGrading += 1;
      }
      if (att.status !== "in_progress" && att.max_score > 0) {
        pctSum += ((att.total_score ?? 0) / att.max_score) * 100;
        scoredCount += 1;
      }
    }
    const avgPct =
      scoredCount > 0 ? Math.round((pctSum / scoredCount) * 10) / 10 : null;
    return {
      total: attempts.length,
      published,
      needsGrading,
      inProgress,
      avgPct,
    };
  }, [attempts]);

  const filteredAttempts = React.useMemo(() => {
    if (attemptFilter === "needs_grading") {
      return attempts.filter(
        (a) => a.status !== "in_progress" && !a.is_published
      );
    }
    if (attemptFilter === "published") {
      return attempts.filter((a) => a.is_published);
    }
    if (attemptFilter === "in_progress") {
      return attempts.filter((a) => a.status === "in_progress");
    }
    return attempts;
  }, [attempts, attemptFilter]);

  const selectedAttempt =
    filteredAttempts.find((a) => a.id === selectedAttemptId) ||
    filteredAttempts[0] ||
    null;

  const currentAttemptIdx = selectedAttempt
    ? filteredAttempts.findIndex((a) => a.id === selectedAttempt.id)
    : -1;
  const hasPrevAttempt = currentAttemptIdx > 0;
  const hasNextAttempt =
    currentAttemptIdx >= 0 && currentAttemptIdx < filteredAttempts.length - 1;

  const shortAnswerQuestions = React.useMemo(
    () =>
      (attemptsAssessment?.questions || []).filter(
        (q) => q.question_type === "short_answer"
      ),
    [attemptsAssessment?.questions]
  );

  const liveManualScore = React.useMemo(() => {
    let sum = 0;
    for (const q of shortAnswerQuestions) {
      const val = Number(manualGrades[q.id]?.points);
      if (!Number.isNaN(val) && val > 0) sum += val;
    }
    return Math.round(sum * 100) / 100;
  }, [shortAnswerQuestions, manualGrades]);

  const liveTotalScore = React.useMemo(() => {
    const auto = selectedAttempt?.auto_score ?? 0;
    return Math.round((auto + liveManualScore) * 100) / 100;
  }, [selectedAttempt?.auto_score, liveManualScore]);

  const exportAttemptsCsv = () => {
    if (!attemptsAssessment || attempts.length === 0) return;
    const escape = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      "Student",
      "Attempt",
      "Status",
      "Auto Score",
      "Manual Score",
      "Total Score",
      "Max Score",
      "Percent",
      "Published",
      "Submitted At",
      "Feedback",
    ];
    const rows = attempts.map((att) => {
      const pct =
        att.max_score > 0
          ? `${Math.round(((att.total_score ?? 0) / att.max_score) * 1000) / 10}%`
          : "";
      return [
        att.student_full_name || att.student_user_id,
        att.attempt_number,
        att.status,
        att.auto_score ?? 0,
        att.manual_score ?? 0,
        att.total_score ?? 0,
        att.max_score,
        pct,
        att.is_published ? "Yes" : "No",
        att.submitted_at ? new Date(att.submitted_at).toLocaleString() : "",
        att.teacher_feedback || "",
      ]
        .map(escape)
        .join(",");
    });
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${attemptsAssessment.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-scores.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  React.useEffect(() => {
    if (!selectedAttempt) return;
    if (selectedAttempt.id !== selectedAttemptId) {
      setSelectedAttemptId(selectedAttempt.id);
    }
    const next: Record<string, { points: string; feedback: string }> = {};
    for (const ans of selectedAttempt.answers) {
      next[ans.question_id] = {
        points: String(ans.points_awarded ?? 0),
        feedback: ans.feedback || "",
      };
    }
    setManualGrades(next);
    setAttemptFeedback(selectedAttempt.teacher_feedback || "");
    setAttemptPublished(selectedAttempt.is_published);
  }, [selectedAttempt, selectedAttemptId]);

  const invalidateAssessments = () => {
    queryClient.invalidateQueries({
      queryKey: ["offering", selectedOfferingId, "assessments"],
    });
  };

  const createAssessmentMutation = useMutation({
    mutationFn: () =>
      apiRequest<Assessment>(`/offerings/${selectedOfferingId}/assessments`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          instructions: instructions.trim() || null,
          assessment_type: assessType,
          status: "draft",
          available_from: availFrom ? `${availFrom}T00:00:00Z` : null,
          available_until: availUntil ? `${availUntil}T23:59:00Z` : null,
          time_limit_minutes: timeLimit ? Number(timeLimit) : null,
          max_attempts: Number(maxAttempts) || 1,
          shuffle_questions: shuffleQ,
          shuffle_options: shuffleOpt,
          show_results_immediately: showImmediate,
          enable_proctoring: enableProctoring,
          max_tab_switches:
            enableProctoring && maxTabSwitches ? Number(maxTabSwitches) : null,
          allow_calculator: allowCalculator,
        }),
      }),
    onSuccess: (created) => {
      toast.success("Assessment draft created. Add questions below.");
      setTitle("");
      setInstructions("");
      setAvailFrom("");
      setAvailUntil("");
      invalidateAssessments();
      setBuilderAssessmentId(created.id);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not create assessment."
      );
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({
      assessmentId,
      status,
    }: {
      assessmentId: string;
      status: AssessmentStatus;
    }) =>
      apiRequest<Assessment>(
        `/offerings/${selectedOfferingId}/assessments/${assessmentId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }
      ),
    onSuccess: (_data, vars) => {
      toast.success(`Assessment marked as ${vars.status}.`);
      invalidateAssessments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not update assessment status."
      );
    },
  });

  const addQuestionMutation = useMutation({
    mutationFn: () => {
      if (!builderAssessment) throw new Error("No assessment selected");
      let options: Array<{ key: string; label: string }> | null = null;
      let correct_answers: string[] | null = null;

      if (qType === "true_false") {
        options = [
          { key: "T", label: "True" },
          { key: "F", label: "False" },
        ];
        correct_answers = [correctKeys[0] === "F" ? "F" : "T"];
      } else if (qType === "single_choice" || qType === "multi_select") {
        const raw = [
          { key: "A", label: optA.trim() },
          { key: "B", label: optB.trim() },
          { key: "C", label: optC.trim() },
          { key: "D", label: optD.trim() },
        ].filter((o) => o.label.length > 0);
        options = raw;
        const validKeys = new Set(raw.map((o) => o.key));
        correct_answers = correctKeys.filter((k) => validKeys.has(k));
      }

      return apiRequest(
        `/offerings/${selectedOfferingId}/assessments/${builderAssessment.id}/questions`,
        {
          method: "POST",
          body: JSON.stringify({
            question_type: qType,
            prompt: qPrompt.trim(),
            options,
            correct_answers,
            points: Number(qPoints) || 1,
            display_order: (builderAssessment.questions?.length || 0) + 1,
          }),
        }
      );
    },
    onSuccess: () => {
      toast.success("Question added.");
      setQPrompt("");
      setOptA("");
      setOptB("");
      setOptC("");
      setOptD("");
      setCorrectKeys(qType === "true_false" ? ["T"] : ["A"]);
      invalidateAssessments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not add question."
      );
    },
  });

  const deleteQuestionMutation = useMutation({
    mutationFn: ({
      assessmentId,
      questionId,
    }: {
      assessmentId: string;
      questionId: string;
    }) =>
      apiRequest(
        `/offerings/${selectedOfferingId}/assessments/${assessmentId}/questions/${questionId}`,
        { method: "DELETE" }
      ),
    onSuccess: () => {
      toast.success("Question removed.");
      invalidateAssessments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not remove question."
      );
    },
  });

  const parseQuestionsMutation = useMutation({
    mutationFn: async () => {
      if (!builderAssessment) throw new Error("No assessment selected");
      const formData = new FormData();
      if (bulkSource === "file") {
        if (!bulkFile) throw new Error("Choose a CSV, Excel (.xlsx), Word (.docx), or text file first.");
        formData.append("file", bulkFile);
      } else {
        if (!bulkPasteText.trim()) throw new Error("Paste your numbered questions first.");
        formData.append("raw_text", bulkPasteText);
      }
      return apiRequest<BulkQuestionParseResponse>(
        `/offerings/${selectedOfferingId}/assessments/${builderAssessment.id}/questions/parse`,
        {
          method: "POST",
          body: formData,
        }
      );
    },
    onSuccess: (res) => {
      setParsedPreview(res);
      setPreviewQuestions(res.questions);
      if (res.valid_count > 0 && res.error_count === 0) {
        toast.success(`Parsed ${res.valid_count} question(s) ready to import.`);
      } else if (res.valid_count > 0) {
        toast.warning(
          `Parsed ${res.valid_count} valid question(s) with ${res.error_count} issue(s).`
        );
      } else {
        toast.error("No valid questions found. Review the errors below.");
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Could not parse questions."
      );
    },
  });

  const bulkImportMutation = useMutation({
    mutationFn: () => {
      if (!builderAssessment) throw new Error("No assessment selected");
      return apiRequest(
        `/offerings/${selectedOfferingId}/assessments/${builderAssessment.id}/questions/bulk`,
        {
          method: "POST",
          body: JSON.stringify({ questions: previewQuestions }),
        }
      );
    },
    onSuccess: () => {
      toast.success(`Imported ${previewQuestions.length} question(s)!`);
      setParsedPreview(null);
      setPreviewQuestions([]);
      setBulkFile(null);
      setBulkPasteText("");
      setBuilderTab("single");
      invalidateAssessments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not import questions."
      );
    },
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: ({
      assessmentId,
      fileId,
    }: {
      assessmentId: string;
      fileId: string;
    }) =>
      apiRequest(
        `/offerings/${selectedOfferingId}/assessments/${assessmentId}/attachments/${fileId}`,
        { method: "DELETE" }
      ),
    onSuccess: () => {
      toast.success("Attachment removed.");
      invalidateAssessments();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not remove attachment."
      );
    },
  });

  const downloadSampleQuestionsCsv = () => {
    const csv = [
      "question_type,prompt,option_a,option_b,option_c,option_d,correct_answers,points",
      'single_choice,"What is the powerhouse of the cell?",Nucleus,Mitochondria,Ribosome,Vacuole,B,2',
      'true_false,"Photosynthesis takes place in the chloroplasts.",True,False,,,A,1',
      'multi_select,"Which of the following are prime numbers?",2,3,4,5,"A,B,D",3',
      'short_answer,"Explain Newton\'s second law of motion with an example.",,,,,,5',
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "klasra-questions-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const gradeAttemptMutation = useMutation({
    mutationFn: async (opts?: { advanceNext?: boolean }) => {
      if (!selectedAttempt || !attemptsAssessment) {
        throw new Error("No attempt selected");
      }
      const nextId =
        opts?.advanceNext && hasNextAttempt
          ? filteredAttempts[currentAttemptIdx + 1]?.id
          : undefined;
      const shortAnswerIds = new Set(
        attemptsAssessment.questions
          .filter((q) => q.question_type === "short_answer")
          .map((q) => q.id)
      );
      const answer_grades = Array.from(shortAnswerIds)
        .filter((qid) => manualGrades[qid] !== undefined)
        .map((qid) => ({
          question_id: qid,
          points_awarded: Number(manualGrades[qid].points) || 0,
          feedback: manualGrades[qid].feedback.trim() || null,
        }));

      const saved = await apiRequest<AssessmentAttempt>(
        `/attempts/${selectedAttempt.id}/grade`,
        {
          method: "PUT",
          body: JSON.stringify({
            answer_grades,
            teacher_feedback: attemptFeedback.trim() || null,
            is_published: attemptPublished,
          }),
        }
      );
      return { saved, nextId };
    },
    onSuccess: ({ nextId }) => {
      toast.success(
        attemptPublished ? "Attempt graded & published." : "Draft grading saved."
      );
      queryClient.invalidateQueries({
        queryKey: ["assessment", attemptsAssessment?.id, "attempts"],
      });
      if (nextId) {
        setSelectedAttemptId(nextId);
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save attempt grade."
      );
    },
  });

  const toggleCorrectKey = (key: string) => {
    if (qType === "single_choice" || qType === "true_false") {
      setCorrectKeys([key]);
    } else {
      setCorrectKeys((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
      );
    }
  };

  return (
    <PortalShell>
      {!isTeacher ? (
        <EmptyState
          icon={FileCheck2}
          title="Teacher access required"
          description="Sign in with an active Teacher membership to build quizzes, tests (CA), and exams."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Assessments Engine
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Quizzes, Tests (CA) &amp; Exams
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Build auto-graded objective questions and short-answer essays with
                timed windows and publish controls.
              </p>
            </div>
            {offerings.length > 0 && (
              <div className="w-full sm:w-72">
                <Label htmlFor="assess-offering" className="mb-1 block text-xs">
                  Subject Offering
                </Label>
                <SelectField
                  id="assess-offering"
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
              icon={FileCheck2}
              title="No offerings assigned yet"
              description="Ask your school administrator to assign you to a subject offering first."
            />
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Create Assessment Form */}
              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="text-base">
                    Create Quiz / Test / Exam
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (title.trim().length < 2) {
                        toast.error("Title must be at least 2 characters.");
                        return;
                      }
                      if (availFrom && availUntil && availUntil <= availFrom) {
                        toast.error("Closing date must be after opening date.");
                        return;
                      }
                      createAssessmentMutation.mutate();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="as-title">Title</Label>
                      <Input
                        id="as-title"
                        required
                        placeholder="e.g. First Continuous Assessment (CA 1)"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="as-type">Type</Label>
                        <SelectField
                          id="as-type"
                          value={assessType}
                          onChange={(e) =>
                            setAssessType(e.target.value as AssessmentType)
                          }
                        >
                          <option value="quiz">Quiz</option>
                          <option value="test">Test (CA)</option>
                          <option value="exam">Exam</option>
                        </SelectField>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="as-time">Minutes</Label>
                        <Input
                          id="as-time"
                          type="number"
                          min={1}
                          max={600}
                          placeholder="Untimed"
                          value={timeLimit}
                          onChange={(e) => setTimeLimit(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="as-att">Attempts</Label>
                        <Input
                          id="as-att"
                          type="number"
                          min={1}
                          max={20}
                          required
                          value={maxAttempts}
                          onChange={(e) => setMaxAttempts(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="as-from">Opens (optional)</Label>
                        <DatePicker
                          id="as-from"
                          value={availFrom}
                          onChange={setAvailFrom}
                          placeholder="Immediately"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="as-until">Closes (optional)</Label>
                        <DatePicker
                          id="as-until"
                          value={availUntil}
                          onChange={setAvailUntil}
                          placeholder="No close date"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="as-instr">Instructions (optional)</Label>
                      <textarea
                        id="as-instr"
                        rows={3}
                        placeholder="Answer all questions carefully. Do not refresh..."
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                        className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                    <div className="flex flex-col gap-2 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showImmediate}
                          onChange={(e) => setShowImmediate(e.target.checked)}
                          className="accent-primary"
                        />
                        Auto-publish objective scores immediately on submit
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shuffleQ}
                          onChange={(e) => setShuffleQ(e.target.checked)}
                          className="accent-primary"
                        />
                        Shuffle question order
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shuffleOpt}
                          onChange={(e) => setShuffleOpt(e.target.checked)}
                          className="accent-primary"
                        />
                        Shuffle answer options
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowCalculator}
                          onChange={(e) => setAllowCalculator(e.target.checked)}
                          className="accent-primary"
                        />
                        Enable built-in scientific CBT calculator
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableProctoring}
                          onChange={(e) => setEnableProctoring(e.target.checked)}
                          className="accent-primary"
                        />
                        CBT Integrity Mode (fullscreen, anti-copy &amp; tab-switch monitor)
                      </label>
                      {enableProctoring && (
                        <div className="ml-5 flex items-center gap-2">
                          <Label htmlFor="as-tabs" className="text-[11px] text-muted-foreground">
                            Auto-submit after tab switches (optional):
                          </Label>
                          <Input
                            id="as-tabs"
                            type="number"
                            min={1}
                            max={50}
                            value={maxTabSwitches}
                            onChange={(e) => setMaxTabSwitches(e.target.value)}
                            className="h-7 w-16 font-mono text-xs"
                          />
                        </div>
                      )}
                    </div>
                    <Button
                      type="submit"
                      disabled={createAssessmentMutation.isPending}
                    >
                      {createAssessmentMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                      Create &amp; Add Questions
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Assessments List */}
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="text-base">
                    Assessments ({assessments.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {assessmentsQuery.isLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading assessments...
                    </div>
                  ) : assessments.length === 0 ? (
                    <EmptyState
                      icon={FileCheck2}
                      title="No quizzes or exams yet"
                      description="Create a quiz, continuous assessment test, or term exam on the left."
                    />
                  ) : (
                    assessments.map((a) => (
                      <div
                        key={a.id}
                        className="space-y-3 rounded-2xl border border-border bg-muted/35 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-foreground">
                                {a.title}
                              </p>
                              <Badge variant="outline" className="uppercase">
                                {a.assessment_type}
                              </Badge>
                              <Badge
                                variant={
                                  a.status === "published"
                                    ? "success"
                                    : a.status === "closed"
                                      ? "outline"
                                      : "accent"
                                }
                              >
                                {a.status}
                              </Badge>
                            </div>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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
                              <span>Max {a.max_attempts} attempt(s)</span>
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setBuilderAssessmentId(a.id)}
                            >
                              <ListChecks className="h-3.5 w-3.5" />
                              Questions ({a.question_count})
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setAttemptsAssessment(a);
                                setSelectedAttemptId("");
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Attempts
                            </Button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                          {a.status !== "published" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                a.question_count === 0 ||
                                updateStatusMutation.isPending
                              }
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  assessmentId: a.id,
                                  status: "published",
                                })
                              }
                            >
                              Publish to Students
                            </Button>
                          )}
                          {a.status === "published" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={updateStatusMutation.isPending}
                              onClick={() =>
                                updateStatusMutation.mutate({
                                  assessmentId: a.id,
                                  status: "closed",
                                })
                              }
                            >
                              Close Assessment
                            </Button>
                          )}
                          {a.question_count === 0 && a.status === "draft" && (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400">
                              Add at least 1 question before publishing.
                            </span>
                          )}
                        </div>

                        {/* Exam Paper / Reference Document Attachments */}
                        <div className="space-y-2 border-t border-border/60 pt-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              <Paperclip className="h-3 w-3" />
                              Exam Paper / Reference Files (PDF, Word, Photo)
                            </p>
                          </div>
                          {a.attachments && a.attachments.length > 0 && (
                            <div className="space-y-1.5">
                              <FileAttachmentList files={a.attachments} />
                              <div className="flex flex-wrap gap-1.5">
                                {a.attachments.map((f) => (
                                  <button
                                    key={f.id}
                                    type="button"
                                    onClick={() =>
                                      deleteAttachmentMutation.mutate({
                                        assessmentId: a.id,
                                        fileId: f.id,
                                      })
                                    }
                                    disabled={deleteAttachmentMutation.isPending}
                                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:border-destructive/40 hover:text-destructive transition"
                                  >
                                    <X className="h-3 w-3" />
                                    Remove {f.original_filename}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          <AttachmentUploader
                            uploadPath={`/offerings/${selectedOfferingId}/assessments/${a.id}/attachments`}
                            onUploaded={invalidateAssessments}
                          />
                        </div>
                      </div>
                    ))
                  )}
                  <PaginationBar
                    meta={assessmentsQuery.data?.meta}
                    onPageChange={setAssessmentsPage}
                  />
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* Question Builder Dialog */}
      <Dialog
        open={builderAssessment !== null}
        onOpenChange={(open) => {
          if (!open) setBuilderAssessmentId(null);
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Questions — {builderAssessment?.title}
            </DialogTitle>
            <DialogDescription>
              {builderAssessment?.question_count || 0} questions ·{" "}
              {builderAssessment?.total_points || 0} total points
            </DialogDescription>
          </DialogHeader>

          {builderAssessment && (
            <div className="mt-4 space-y-5">
              {/* Single Question vs Bulk Import Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-xl border border-border bg-muted/40 p-1">
                  <button
                    type="button"
                    onClick={() => setBuilderTab("single")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                      builderTab === "single"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Single Question
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderTab("bulk")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                      builderTab === "bulk"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Bulk Import (CSV / Excel / Word / Paste)
                  </button>
                </div>

                {builderTab === "bulk" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={downloadSampleQuestionsCsv}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Sample CSV
                  </Button>
                )}
              </div>

              {builderTab === "bulk" ? (
                <div className="space-y-4 rounded-2xl border border-border bg-muted/35 p-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkSource("file");
                        setParsedPreview(null);
                        setPreviewQuestions([]);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition",
                        bulkSource === "file"
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload File (.csv, .xlsx, .docx, .txt)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkSource("paste");
                        setParsedPreview(null);
                        setPreviewQuestions([]);
                      }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition",
                        bulkSource === "paste"
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Quick Paste from Word / Docs
                    </button>
                  </div>

                  {bulkSource === "file" ? (
                    <div className="space-y-2">
                      <Label htmlFor="bulk-q-file">
                        Choose question file (.csv, .xlsx, .docx, or .txt)
                      </Label>
                      <Input
                        id="bulk-q-file"
                        type="file"
                        accept=".csv,.xlsx,.docx,.txt"
                        onChange={(e) => {
                          setBulkFile(e.target.files?.[0] || null);
                          setParsedPreview(null);
                          setPreviewQuestions([]);
                        }}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        For spreadsheets, use columns{" "}
                        <span className="font-mono">
                          question_type, prompt, option_a..d, correct_answers, points
                        </span>
                        . For Word (.docx), number questions as{" "}
                        <span className="font-mono">1. ...</span> with{" "}
                        <span className="font-mono">A. / B. / Answer: B</span>.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label htmlFor="bulk-q-paste">
                        Paste numbered questions
                      </Label>
                      <textarea
                        id="bulk-q-paste"
                        rows={7}
                        value={bulkPasteText}
                        onChange={(e) => {
                          setBulkPasteText(e.target.value);
                          setParsedPreview(null);
                          setPreviewQuestions([]);
                        }}
                        placeholder={`1. What is the powerhouse of the cell? [2]\nA. Nucleus\nB. Mitochondria\nC. Ribosome\nD. Vacuole\nAnswer: B\n\n2. Explain Newton's second law of motion. [5]`}
                        className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={parseQuestionsMutation.isPending}
                      onClick={() => parseQuestionsMutation.mutate()}
                    >
                      {parseQuestionsMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ListChecks className="h-4 w-4" />
                      )}
                      Parse &amp; Preview
                    </Button>

                    {previewQuestions.length > 0 && (
                      <Button
                        type="button"
                        disabled={bulkImportMutation.isPending}
                        onClick={() => bulkImportMutation.mutate()}
                      >
                        {bulkImportMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        Import {previewQuestions.length} Question
                        {previewQuestions.length === 1 ? "" : "s"}
                      </Button>
                    )}
                  </div>

                  {parsedPreview && (
                    <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">
                          Found: {parsedPreview.total_found}
                        </Badge>
                        <Badge variant="success">
                          Valid: {previewQuestions.length}
                        </Badge>
                        {parsedPreview.error_count > 0 && (
                          <Badge
                            variant="accent"
                            className="border-destructive/40 bg-destructive/10 text-destructive"
                          >
                            Errors: {parsedPreview.error_count}
                          </Badge>
                        )}
                      </div>

                      {parsedPreview.errors.length > 0 && (
                        <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-xs text-destructive">
                          {parsedPreview.errors.map((err, i) => (
                            <p key={i} className="flex items-start gap-1.5">
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>
                                <strong>Row/Q #{err.row_number}:</strong>{" "}
                                {err.message}
                              </span>
                            </p>
                          ))}
                        </div>
                      )}

                      {previewQuestions.length > 0 && (
                        <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                          {previewQuestions.map((pq, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-border/70 bg-muted/25 p-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono font-bold text-primary">
                                      #{idx + 1}
                                    </span>
                                    <Badge variant="outline" className="text-[10px]">
                                      {pq.question_type}
                                    </Badge>
                                    <Badge variant="secondary" className="font-mono text-[10px]">
                                      {pq.points} pts
                                    </Badge>
                                    {pq.correct_answers &&
                                      pq.correct_answers.length > 0 && (
                                        <Badge variant="success" className="font-mono text-[10px]">
                                          Ans: {pq.correct_answers.join(", ")}
                                        </Badge>
                                      )}
                                  </div>
                                  <p className="mt-1 font-medium text-foreground">
                                    {pq.prompt}
                                  </p>
                                  {pq.options && pq.options.length > 0 && (
                                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                                      {pq.options.map((o) => (
                                        <span key={o.key}>
                                          <strong>{o.key}.</strong> {o.label}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  title="Remove from import"
                                  onClick={() =>
                                    setPreviewQuestions((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Add Single Question Form */
                <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (qPrompt.trim().length < 2) {
                    toast.error("Enter a question prompt.");
                    return;
                  }
                  if (qType === "single_choice" || qType === "multi_select") {
                    const filled = [optA, optB, optC, optD].filter(
                      (o) => o.trim().length > 0
                    );
                    if (filled.length < 2) {
                      toast.error("Provide at least 2 answer options.");
                      return;
                    }
                    if (correctKeys.length === 0) {
                      toast.error("Select at least one correct answer.");
                      return;
                    }
                  }
                  addQuestionMutation.mutate();
                }}
                className="space-y-3 rounded-2xl border border-border bg-muted/35 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="q-type">Question type</Label>
                    <SelectField
                      id="q-type"
                      value={qType}
                      onChange={(e) => {
                        const next = e.target.value as QuestionType;
                        setQType(next);
                        setCorrectKeys(next === "true_false" ? ["T"] : ["A"]);
                      }}
                    >
                      <option value="single_choice">
                        Single Choice (auto-graded)
                      </option>
                      <option value="true_false">
                        True / False (auto-graded)
                      </option>
                      <option value="multi_select">
                        Multi-Select (auto-graded)
                      </option>
                      <option value="short_answer">
                        Short Answer / Essay (teacher-graded)
                      </option>
                    </SelectField>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="q-pts">Points</Label>
                    <Input
                      id="q-pts"
                      type="number"
                      min={0.5}
                      step="0.5"
                      required
                      value={qPoints}
                      onChange={(e) => setQPoints(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="q-prompt">Question prompt</Label>
                  <textarea
                    id="q-prompt"
                    required
                    rows={2}
                    placeholder="Type the question..."
                    value={qPrompt}
                    onChange={(e) => setQPrompt(e.target.value)}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>

                {qType === "true_false" && (
                  <div className="flex gap-2">
                    {[
                      { key: "T", label: "True" },
                      { key: "F", label: "False" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setCorrectKeys([opt.key])}
                        className={cn(
                          "rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                          correctKeys.includes(opt.key)
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-muted-foreground"
                        )}
                      >
                        Correct: {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {(qType === "single_choice" || qType === "multi_select") && (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Fill options (at least 2) and click the letter badge to mark
                      correct answer(s):
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {[
                        { key: "A", val: optA, set: setOptA },
                        { key: "B", val: optB, set: setOptB },
                        { key: "C", val: optC, set: setOptC },
                        { key: "D", val: optD, set: setOptD },
                      ].map((row) => {
                        const isCorrect = correctKeys.includes(row.key);
                        return (
                          <div key={row.key} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleCorrectKey(row.key)}
                              title="Mark as correct"
                              className={cn(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold cursor-pointer transition-colors",
                                isCorrect
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-border bg-card text-muted-foreground hover:border-primary"
                              )}
                            >
                              {row.key}
                            </button>
                            <Input
                              placeholder={`Option ${row.key}`}
                              value={row.val}
                              onChange={(e) => row.set(e.target.value)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <Button type="submit" disabled={addQuestionMutation.isPending}>
                  {addQuestionMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Add Question
                </Button>
              </form>
              )}

              {/* Existing Questions */}
              <div className="space-y-2.5">
                {builderAssessment.questions.length === 0 ? (
                  <p className="text-center text-xs text-muted-foreground py-4">
                    No questions added yet.
                  </p>
                ) : (
                  builderAssessment.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-card p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-primary">
                              Q{idx + 1}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {q.question_type.replace("_", " ")}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {q.points} pts
                            </Badge>
                          </div>
                          <p className="mt-1 text-sm font-medium text-foreground">
                            {q.prompt}
                          </p>
                          {q.options && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {q.options.map((opt) => {
                                const isAns = q.correct_answers?.includes(opt.key);
                                return (
                                  <span
                                    key={opt.key}
                                    className={cn(
                                      "rounded-lg border px-2 py-0.5 text-xs",
                                      isAns
                                        ? "border-emerald-500/40 bg-emerald-500/12 font-semibold text-emerald-700 dark:text-emerald-300"
                                        : "border-border bg-muted/40 text-muted-foreground"
                                    )}
                                  >
                                    {opt.key}: {opt.label}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          disabled={deleteQuestionMutation.isPending}
                          onClick={() =>
                            deleteQuestionMutation.mutate({
                              assessmentId: builderAssessment.id,
                              questionId: q.id,
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Attempts SpeedGrader & Results Table Dialog */}
      <Dialog
        open={attemptsAssessment !== null}
        onOpenChange={(open) => {
          if (!open) setAttemptsAssessment(null);
        }}
      >
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-primary" />
                  <span>{attemptsAssessment?.title}</span>
                </DialogTitle>
                <DialogDescription className="mt-1">
                  {attemptsAssessment?.question_count || 0} questions ·{" "}
                  {attemptsAssessment?.total_points || 0} pts max · Review
                  auto-graded objective answers, grade essays, and publish scores.
                </DialogDescription>
              </div>

              {attempts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-xl border border-border bg-muted/40 p-1">
                    <button
                      type="button"
                      onClick={() => setAttemptViewMode("speedgrader")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                        attemptViewMode === "speedgrader"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <PanelLeft className="h-3.5 w-3.5" />
                      SpeedGrader
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttemptViewMode("table")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                        attemptViewMode === "table"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      Results Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttemptViewMode("analytics")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                        attemptViewMode === "analytics"
                          ? "bg-card text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <BarChart3 className="h-3.5 w-3.5" />
                      Item Analysis
                    </button>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={exportAttemptsCsv}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          {attemptsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading student attempts...
            </div>
          ) : attempts.length === 0 ? (
            <div className="py-6">
              <EmptyState
                icon={FileCheck2}
                title="No attempts submitted yet"
                description="Once students start and submit this assessment, their attempts will appear here."
              />
            </div>
          ) : (
            <div className="mt-2 space-y-4">
              {/* Top Stats Strip + Progress + Filter Pills */}
              <div className="rounded-2xl border border-border bg-muted/25 p-3.5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Total Attempts
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-foreground">
                      {attemptStats.total}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Published
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      {attemptStats.published}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        / {attemptStats.total}
                      </span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Needs Grading
                    </p>
                    <p
                      className={cn(
                        "mt-0.5 font-mono text-lg font-bold",
                        attemptStats.needsGrading > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                      )}
                    >
                      {attemptStats.needsGrading}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Class Average
                    </p>
                    <p className="mt-0.5 font-mono text-lg font-bold text-primary">
                      {attemptStats.avgPct !== null
                        ? `${attemptStats.avgPct}%`
                        : "—"}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: "All", count: attemptStats.total },
                        {
                          id: "needs_grading",
                          label: "Needs Grading",
                          count: attemptStats.needsGrading,
                        },
                        {
                          id: "published",
                          label: "Published",
                          count: attemptStats.published,
                        },
                        {
                          id: "in_progress",
                          label: "In Progress",
                          count: attemptStats.inProgress,
                        },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setAttemptFilter(pill.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition",
                          attemptFilter === pill.id
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "border border-border bg-card text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {pill.label}
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                            attemptFilter === pill.id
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
                            attemptStats.total > 0
                              ? Math.round(
                                  (attemptStats.published / attemptStats.total) *
                                    100
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {attemptStats.total > 0
                        ? Math.round(
                            (attemptStats.published / attemptStats.total) * 100
                          )
                        : 0}
                      % published
                    </span>
                  </div>
                </div>
              </div>

              {filteredAttempts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-10 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No attempts match this filter.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => setAttemptFilter("all")}
                  >
                    Show All ({attemptStats.total})
                  </Button>
                </div>
              ) : attemptViewMode === "analytics" ? (
                /* CBT Question Item Analysis View */
                <div className="space-y-4">
                  {analyticsQuery.isLoading ? (
                    <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Computing item analysis...
                    </div>
                  ) : !analyticsQuery.data ||
                    analyticsQuery.data.submitted_attempts === 0 ? (
                    <EmptyState
                      icon={BarChart3}
                      title="No submitted attempts yet"
                      description="Question accuracy analytics will appear once students submit their attempts."
                    />
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-border bg-card p-3">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Highest Score
                          </p>
                          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                            {analyticsQuery.data.highest_score ?? "—"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-3">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Lowest Score
                          </p>
                          <p className="mt-0.5 font-mono text-lg font-bold text-foreground">
                            {analyticsQuery.data.lowest_score ?? "—"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-3">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Flagged Attempts
                          </p>
                          <p className="mt-0.5 font-mono text-lg font-bold text-rose-600 dark:text-rose-400">
                            {analyticsQuery.data.flagged_attempts}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-3">
                          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Total Tab Switches
                          </p>
                          <p className="mt-0.5 font-mono text-lg font-bold text-amber-600 dark:text-amber-400">
                            {analyticsQuery.data.total_tab_switches}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {analyticsQuery.data.items.map((item, idx) => {
                          const acc = item.accuracy_pct ?? 0;
                          return (
                            <div
                              key={item.question_id}
                              className="rounded-xl border border-border bg-card p-3.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="text-xs font-bold text-foreground">
                                  <span className="mr-1.5 font-mono text-primary">
                                    Q{idx + 1}.
                                  </span>
                                  {item.prompt}
                                </p>
                                <Badge
                                  variant={
                                    acc >= 70
                                      ? "success"
                                      : acc >= 40
                                        ? "accent"
                                        : "outline"
                                  }
                                  className="font-mono text-xs"
                                >
                                  {item.accuracy_pct !== null
                                    ? `${item.accuracy_pct}% correct (${item.correct_count}/${item.attempted_count})`
                                    : "No responses"}
                                </Badge>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    acc >= 70
                                      ? "bg-emerald-500"
                                      : acc >= 40
                                        ? "bg-amber-500"
                                        : "bg-rose-500"
                                  )}
                                  style={{ width: `${acc}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              ) : attemptViewMode === "table" ? (
                /* Results Table View */
                <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Student</th>
                        <th className="px-3 py-3 font-semibold">Attempt</th>
                        <th className="px-3 py-3 font-semibold">Status</th>
                        <th className="px-3 py-3 font-semibold">Auto</th>
                        <th className="px-3 py-3 font-semibold">Manual</th>
                        <th className="px-3 py-3 font-semibold">Total</th>
                        <th className="px-3 py-3 font-semibold">%</th>
                        <th className="px-3 py-3 font-semibold">Visibility</th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filteredAttempts.map((att) => {
                        const pct =
                          att.max_score > 0 && att.status !== "in_progress"
                            ? Math.round(
                                ((att.total_score ?? 0) / att.max_score) * 1000
                              ) / 10
                            : null;
                        return (
                          <tr
                            key={att.id}
                            onClick={() => {
                              setSelectedAttemptId(att.id);
                              setAttemptViewMode("speedgrader");
                            }}
                            className="cursor-pointer transition hover:bg-muted/35"
                          >
                            <td className="px-4 py-3 font-semibold text-foreground">
                              {att.student_full_name || att.student_user_id}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              #{att.attempt_number}
                            </td>
                            <td className="px-3 py-3">
                              <Badge
                                variant={
                                  att.status === "graded"
                                    ? "success"
                                    : att.status === "in_progress"
                                      ? "accent"
                                      : "outline"
                                }
                                className="capitalize"
                              >
                                {att.status.replace("_", " ")}
                              </Badge>
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              {att.auto_score ?? 0}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              {att.manual_score ?? 0}
                            </td>
                            <td className="px-3 py-3 font-mono font-semibold text-foreground whitespace-nowrap">
                              {att.status === "in_progress"
                                ? "—"
                                : `${att.total_score ?? 0} / ${att.max_score}`}
                            </td>
                            <td className="px-3 py-3 font-mono text-xs text-muted-foreground">
                              {pct !== null ? `${pct}%` : "—"}
                            </td>
                            <td className="px-3 py-3">
                              {att.is_published ? (
                                <Badge variant="success">Published</Badge>
                              ) : (
                                <Badge variant="accent">Draft</Badge>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant={att.is_published ? "outline" : "default"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAttemptId(att.id);
                                  setAttemptViewMode("speedgrader");
                                }}
                              >
                                {att.is_published ? "Review" : "Grade"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* SpeedGrader 2-Pane View: Left Queue + Right Answer Review & Grading */
                <div className="grid gap-4 lg:grid-cols-12">
                  {/* Left Queue */}
                  <div className="flex flex-col rounded-2xl border border-border bg-muted/20 p-3 lg:col-span-4">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Students ({currentAttemptIdx + 1}/
                        {filteredAttempts.length})
                      </p>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 w-7 p-0"
                          disabled={!hasPrevAttempt}
                          title="Previous student"
                          onClick={() => {
                            if (hasPrevAttempt) {
                              setSelectedAttemptId(
                                filteredAttempts[currentAttemptIdx - 1].id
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
                          disabled={!hasNextAttempt}
                          title="Next student"
                          onClick={() => {
                            if (hasNextAttempt) {
                              setSelectedAttemptId(
                                filteredAttempts[currentAttemptIdx + 1].id
                              );
                            }
                          }}
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="max-h-[58vh] space-y-1.5 overflow-y-auto pr-1">
                      {filteredAttempts.map((att) => {
                        const isActive = selectedAttempt?.id === att.id;
                        const pct =
                          att.max_score > 0
                            ? Math.round(
                                ((att.total_score ?? 0) / att.max_score) * 100
                              )
                            : 0;
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => setSelectedAttemptId(att.id)}
                            className={cn(
                              "w-full rounded-xl border p-2.5 text-left transition",
                              isActive
                                ? "border-primary bg-primary/10 shadow-sm"
                                : "border-border/70 bg-card hover:bg-muted/40"
                            )}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {att.student_full_name || att.student_user_id}
                              </p>
                              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                                #{att.attempt_number}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {att.status === "in_progress" ? (
                                <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                  In Progress
                                </span>
                              ) : att.is_published ? (
                                <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  {att.total_score ?? 0}/{att.max_score} · {pct}%
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                  Draft · {att.total_score ?? 0}/{att.max_score}
                                </span>
                              )}
                              {(att.tab_switch_count ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                  <ShieldAlert className="h-2.5 w-2.5" />
                                  {att.tab_switch_count}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Pane: Answer Breakdown & Grading Form */}
                  <div className="lg:col-span-8">
                    {selectedAttempt && attemptsAssessment && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          gradeAttemptMutation.mutate({ advanceNext: false });
                        }}
                        className="space-y-4 rounded-2xl border border-border bg-card p-4"
                      >
                        {/* Student & Live Score Banner */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                          <div>
                            <p className="text-sm font-bold text-foreground">
                              {selectedAttempt.student_full_name ||
                                selectedAttempt.student_user_id}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Attempt #{selectedAttempt.attempt_number} ·{" "}
                              {selectedAttempt.submitted_at
                                ? `Submitted ${new Date(
                                    selectedAttempt.submitted_at
                                  ).toLocaleString()}`
                                : "Still in progress"}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="font-mono text-xs">
                              Auto: {selectedAttempt.auto_score ?? 0}
                            </Badge>
                            {shortAnswerQuestions.length > 0 && (
                              <Badge variant="outline" className="font-mono text-xs">
                                Essays: {liveManualScore}
                              </Badge>
                            )}
                            <Badge variant="success" className="font-mono text-xs">
                              Total: {liveTotalScore} / {selectedAttempt.max_score}
                              {selectedAttempt.max_score > 0
                                ? ` (${
                                    Math.round(
                                      (liveTotalScore /
                                        selectedAttempt.max_score) *
                                        1000
                                    ) / 10
                                  }%)`
                                : ""}
                            </Badge>
                          </div>
                        </div>

                        {/* Question Filter Toggle (when essays exist) */}
                        {shortAnswerQuestions.length > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
                              <button
                                type="button"
                                onClick={() => setQuestionFilter("all")}
                                className={cn(
                                  "rounded-md px-2.5 py-1 text-xs font-semibold transition",
                                  questionFilter === "all"
                                    ? "bg-card text-foreground shadow-sm"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                All Questions ({attemptsAssessment.questions.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuestionFilter("essays")}
                                className={cn(
                                  "rounded-md px-2.5 py-1 text-xs font-semibold transition",
                                  questionFilter === "essays"
                                    ? "bg-card text-foreground shadow-sm"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                Essays Only ({shortAnswerQuestions.length})
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Scrollable Question Cards */}
                        <div className="max-h-[40vh] space-y-3 overflow-y-auto pr-1">
                          {attemptsAssessment.questions
                            .map((q, idx) => ({ q, idx }))
                            .filter(({ q }) =>
                              questionFilter === "essays"
                                ? q.question_type === "short_answer"
                                : true
                            )
                            .map(({ q, idx }) => {
                              const ans = selectedAttempt.answers.find(
                                (a) => a.question_id === q.id
                              );
                              const mg = manualGrades[q.id] || {
                                points: "0",
                                feedback: "",
                              };
                              const optionMap = new Map(
                                (q.options || []).map((o) => [o.key, o.label])
                              );
                              return (
                                <div
                                  key={q.id}
                                  className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-3.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-bold leading-relaxed text-foreground">
                                      <span className="mr-1 font-mono text-primary">
                                        Q{idx + 1}.
                                      </span>
                                      {q.prompt}
                                    </p>
                                    <Badge
                                      variant="outline"
                                      className="shrink-0 font-mono text-[11px]"
                                    >
                                      {q.question_type === "short_answer"
                                        ? `${Number(mg.points) || 0} / ${q.points} pts`
                                        : `${ans?.points_awarded ?? 0} / ${q.points} pts`}
                                    </Badge>
                                  </div>

                                  {q.question_type === "short_answer" ? (
                                    <div className="space-y-2.5">
                                      <div className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                                        {ans?.text_answer || (
                                          <span className="italic text-muted-foreground">
                                            No response submitted.
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <div className="w-24">
                                          <Input
                                            type="number"
                                            min={0}
                                            max={q.points}
                                            step="0.5"
                                            placeholder={`0–${q.points}`}
                                            value={mg.points}
                                            onChange={(e) =>
                                              setManualGrades((prev) => ({
                                                ...prev,
                                                [q.id]: {
                                                  ...mg,
                                                  points: e.target.value,
                                                },
                                              }))
                                            }
                                            className="h-8 font-mono text-xs"
                                          />
                                        </div>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-8 px-2 text-[11px]"
                                          onClick={() =>
                                            setManualGrades((prev) => ({
                                              ...prev,
                                              [q.id]: {
                                                ...mg,
                                                points: String(q.points),
                                              },
                                            }))
                                          }
                                        >
                                          Full ({q.points})
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-8 px-2 text-[11px]"
                                          onClick={() =>
                                            setManualGrades((prev) => ({
                                              ...prev,
                                              [q.id]: { ...mg, points: "0" },
                                            }))
                                          }
                                        >
                                          0
                                        </Button>
                                        <Input
                                          className="h-8 flex-1 min-w-[160px] text-xs"
                                          placeholder="Question feedback (optional)"
                                          value={mg.feedback}
                                          onChange={(e) =>
                                            setManualGrades((prev) => ({
                                              ...prev,
                                              [q.id]: {
                                                ...mg,
                                                feedback: e.target.value,
                                              },
                                            }))
                                          }
                                        />
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {ans?.is_correct ? (
                                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                        ) : (
                                          <XCircle className="h-4 w-4 text-rose-500" />
                                        )}
                                        <span className="text-muted-foreground">
                                          Student answered:
                                        </span>
                                        <span className="font-semibold text-foreground">
                                          {ans?.selected_options?.length
                                            ? ans.selected_options
                                                .map((k) =>
                                                  optionMap.get(k)
                                                    ? `${k}. ${optionMap.get(k)}`
                                                    : k
                                                )
                                                .join(", ")
                                            : "No answer"}
                                        </span>
                                      </div>
                                      {!ans?.is_correct &&
                                        q.correct_answers &&
                                        q.correct_answers.length > 0 && (
                                          <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                            Correct:{" "}
                                            {q.correct_answers
                                              .map((k) =>
                                                optionMap.get(k)
                                                  ? `${k}. ${optionMap.get(k)}`
                                                  : k
                                              )
                                              .join(", ")}
                                          </span>
                                        )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                        </div>

                        {/* Overall Feedback + Publish + Save Controls */}
                        <div className="space-y-3 border-t border-border pt-3">
                          <div className="space-y-1">
                            <Label htmlFor="att-fb" className="text-xs">
                              Overall teacher feedback
                            </Label>
                            <textarea
                              id="att-fb"
                              rows={2}
                              value={attemptFeedback}
                              onChange={(e) => setAttemptFeedback(e.target.value)}
                              placeholder="Constructive summary visible to student and approved parents when published..."
                              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                              <input
                                type="checkbox"
                                checked={attemptPublished}
                                onChange={(e) =>
                                  setAttemptPublished(e.target.checked)
                                }
                                className="accent-primary"
                              />
                              Publish score &amp; feedback to student and parents
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                              {hasNextAttempt && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={gradeAttemptMutation.isPending}
                                  onClick={() =>
                                    gradeAttemptMutation.mutate({
                                      advanceNext: true,
                                    })
                                  }
                                >
                                  {gradeAttemptMutation.isPending ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  )}
                                  Save &amp; Next Student
                                </Button>
                              )}
                              <Button
                                type="submit"
                                size="sm"
                                variant={hasNextAttempt ? "outline" : "default"}
                                disabled={gradeAttemptMutation.isPending}
                              >
                                {gradeAttemptMutation.isPending ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Save className="h-3.5 w-3.5" />
                                )}
                                {attemptPublished
                                  ? "Save & Publish"
                                  : "Save Draft"}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PortalShell>
  );
}
