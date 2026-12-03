"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  FileCheck2,
  LayoutGrid,
  List,
  Loader2,
  Maximize2,
  Send,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { ScientificCalculator } from "@/components/cbt/scientific-calculator";
import { FileAttachmentList } from "@/components/media/video-embed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { Assessment, AssessmentAttempt, AssessmentQuestion } from "@/lib/types";
import { cn } from "@/lib/utils";

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function StudentExamRunnerPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading, activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";
  const assessmentId = params?.id || "";

  const [attempt, setAttempt] = React.useState<AssessmentAttempt | null>(null);
  const [startError, setStartError] = React.useState<string | null>(null);
  const [submittedResult, setSubmittedResult] =
    React.useState<AssessmentAttempt | null>(null);
  const [answers, setAnswers] = React.useState<
    Record<string, { selected: string[]; text: string }>
  >({});
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null);
  const [viewMode, setViewMode] = React.useState<"focus" | "all">("focus");
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [tabSwitchCount, setTabSwitchCount] = React.useState(0);
  const [showCalculator, setShowCalculator] = React.useState(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<string | null>(null);
  const startedRef = React.useRef(false);
  const autoSubmittedRef = React.useRef(false);

  React.useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [authLoading, user, router]);

  const assessmentQuery = useQuery<Assessment>({
    queryKey: ["student", "assessment-detail", assessmentId],
    queryFn: () => apiRequest(`/assessments/${assessmentId}`),
    enabled: Boolean(isStudent && assessmentId),
  });

  const assessment = assessmentQuery.data || null;
  const alreadyCompleted = Boolean(
    assessment &&
      !assessment.my_in_progress_attempt_id &&
      (assessment.my_attempt_count ?? 0) >= assessment.max_attempts
  );

  const startAttemptMutation = useMutation({
    mutationFn: () =>
      apiRequest<AssessmentAttempt>(`/assessments/${assessmentId}/attempts`, {
        method: "POST",
      }),
    onSuccess: (att) => {
      setAttempt(att);
      setStartError(null);
      // Restore draft answers from localStorage if available
      try {
        const saved = localStorage.getItem(`klasra_attempt_${att.id}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === "object") {
            setAnswers(parsed);
          }
        }
      } catch {
        // Ignore storage errors
      }
      if (att.deadline_at) {
        const diff = Math.floor(
          (new Date(att.deadline_at).getTime() - Date.now()) / 1000
        );
        setSecondsLeft(Math.max(0, diff));
      } else {
        setSecondsLeft(null);
      }
    },
    onError: (err) => {
      setStartError(
        err instanceof ApiClientError
          ? err.message
          : "Could not start this assessment."
      );
    },
  });

  React.useEffect(() => {
    if (
      assessment &&
      !alreadyCompleted &&
      assessment.status === "published" &&
      !attempt &&
      !startedRef.current
    ) {
      startedRef.current = true;
      startAttemptMutation.mutate();
    }
  }, [assessment, alreadyCompleted, attempt, startAttemptMutation]);

  // Persist draft answers to localStorage
  React.useEffect(() => {
    if (!attempt || submittedResult) return;
    try {
      localStorage.setItem(
        `klasra_attempt_${attempt.id}`,
        JSON.stringify(answers)
      );
    } catch {
      // Ignore storage errors
    }
  }, [attempt, answers, submittedResult]);

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!attempt || !assessment) throw new Error("No active attempt");
      const payload = assessment.questions.map((q) => {
        const entry = answers[q.id] || { selected: [], text: "" };
        return {
          question_id: q.id,
          selected_options:
            q.question_type === "short_answer" ? null : entry.selected,
          text_answer:
            q.question_type === "short_answer" ? entry.text.trim() || null : null,
        };
      });
      return apiRequest<AssessmentAttempt>(`/attempts/${attempt.id}/submit`, {
        method: "POST",
        body: JSON.stringify({
          answers: payload,
          tab_switch_count: tabSwitchCount,
        }),
      });
    },
    onSuccess: (result) => {
      if (attempt) {
        try {
          localStorage.removeItem(`klasra_attempt_${attempt.id}`);
        } catch {
          // Ignore
        }
      }
      setSubmittedResult(result);
      toast.success("Assessment submitted!");
      queryClient.invalidateQueries({ queryKey: ["student"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not submit assessment."
      );
    },
  });

  // 30-second background server autosave
  const syncAnswersToServer = React.useCallback(
    async (switchesOverride?: number) => {
      if (!attempt || !assessment || submittedResult) return;
      const payload = assessment.questions.map((q) => {
        const entry = answers[q.id] || { selected: [], text: "" };
        return {
          question_id: q.id,
          selected_options:
            q.question_type === "short_answer" ? null : entry.selected,
          text_answer:
            q.question_type === "short_answer"
              ? entry.text.trim() || null
              : null,
        };
      });
      try {
        await apiRequest(`/attempts/${attempt.id}/autosave`, {
          method: "POST",
          body: JSON.stringify({
            answers: payload,
            tab_switch_count: switchesOverride ?? tabSwitchCount,
          }),
        });
        setLastSyncedAt(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      } catch {
        // Silent background retry next cycle
      }
    },
    [attempt, assessment, submittedResult, answers, tabSwitchCount]
  );

  React.useEffect(() => {
    if (!attempt || submittedResult) return;
    const interval = window.setInterval(() => {
      void syncAnswersToServer();
    }, 30000);
    return () => window.clearInterval(interval);
  }, [attempt, submittedResult, syncAnswersToServer]);

  // CBT Integrity Mode: track tab switches & optionally auto-submit
  React.useEffect(() => {
    if (!attempt || !assessment?.enable_proctoring || submittedResult) return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        setTabSwitchCount((prev) => {
          const next = prev + 1;
          void syncAnswersToServer(next);
          if (
            assessment.max_tab_switches &&
            next >= assessment.max_tab_switches &&
            !autoSubmittedRef.current
          ) {
            autoSubmittedRef.current = true;
            toast.error(
              `Maximum tab switches (${assessment.max_tab_switches}) reached. Submitting your exam...`
            );
            submitMutation.mutate();
          } else {
            toast.warning(
              `Tab switch #${next} recorded.${
                assessment.max_tab_switches
                  ? ` Auto-submits at ${assessment.max_tab_switches}.`
                  : ""
              }`
            );
          }
          return next;
        });
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [attempt, assessment, submittedResult, syncAnswersToServer, submitMutation]);

  // Countdown ticker + auto-submit on expiry
  React.useEffect(() => {
    if (secondsLeft === null || submittedResult || !attempt) return;
    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current && !submitMutation.isPending) {
        autoSubmittedRef.current = true;
        toast.info("Time is up! Submitting your answers automatically...");
        submitMutation.mutate();
      }
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft, submittedResult, attempt, submitMutation]);

  const questions = assessment?.questions || [];
  const isQuestionAnswered = (q: AssessmentQuestion) => {
    const entry = answers[q.id];
    if (!entry) return false;
    if (q.question_type === "short_answer") {
      return entry.text.trim().length > 0;
    }
    return entry.selected.length > 0;
  };
  const answeredCount = questions.filter(isQuestionAnswered).length;

  const setQuestionOption = (
    q: AssessmentQuestion,
    key: string
  ) => {
    setAnswers((prev) => {
      const cur = prev[q.id] || { selected: [], text: "" };
      if (q.question_type === "multi_select") {
        const nextSelected = cur.selected.includes(key)
          ? cur.selected.filter((k) => k !== key)
          : [...cur.selected, key];
        return { ...prev, [q.id]: { ...cur, selected: nextSelected } };
      }
      return { ...prev, [q.id]: { ...cur, selected: [key] } };
    });
  };

  const setQuestionText = (qId: string, text: string) => {
    setAnswers((prev) => {
      const cur = prev[qId] || { selected: [], text: "" };
      return { ...prev, [qId]: { ...cur, text } };
    });
  };

  const handleConfirmSubmit = () => {
    const remaining = questions.length - answeredCount;
    if (remaining > 0) {
      const ok = window.confirm(
        `You still have ${remaining} unanswered question${
          remaining === 1 ? "" : "s"
        }. Submit your ${assessment?.assessment_type || "assessment"} now?`
      );
      if (!ok) return;
    }
    submitMutation.mutate();
  };

  const renderQuestionCard = (q: AssessmentQuestion, idx: number) => {
    const entry = answers[q.id] || { selected: [], text: "" };
    const answered = isQuestionAnswered(q);
    return (
      <div
        key={q.id}
        className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={answered ? "success" : "secondary"} className="font-mono">
                Question {idx + 1} of {questions.length}
              </Badge>
              <Badge variant="outline" className="text-[10px] uppercase">
                {q.question_type.replace("_", " ")}
              </Badge>
            </div>
            <p className="pt-1 text-base font-semibold leading-relaxed text-foreground whitespace-pre-wrap">
              {q.prompt}
            </p>
          </div>
          <Badge variant="outline" className="shrink-0 font-mono">
            {q.points} pt{q.points === 1 ? "" : "s"}
          </Badge>
        </div>

        {q.question_type === "short_answer" ? (
          <textarea
            rows={5}
            placeholder="Type your answer clearly..."
            value={entry.text}
            onChange={(e) => setQuestionText(q.id, e.target.value)}
            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        ) : (
          <div className="space-y-2.5">
            {(q.options || []).map((opt) => {
              const checked = entry.selected.includes(opt.key);
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setQuestionOption(q, opt.key)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition cursor-pointer",
                    checked
                      ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary/30"
                      : "border-border bg-background/60 text-foreground hover:border-primary/40 hover:bg-muted/40"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold",
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {opt.key}
                  </span>
                  <span className="leading-snug">{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (authLoading || assessmentQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Preparing exam environment...
        </div>
      </div>
    );
  }

  if (!isStudent) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20">
        <EmptyState
          icon={FileCheck2}
          title="Student access required"
          description="Sign in with an active Student account to take assessments."
        />
      </div>
    );
  }

  if (assessmentQuery.isError || !assessment) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 space-y-4">
        <EmptyState
          icon={AlertCircle}
          title="Assessment unavailable"
          description="This assessment could not be loaded or you do not have access to it."
        />
        <div className="text-center">
          <Button asChild variant="outline">
            <Link href="/student/assessments">Back to Quizzes &amp; Exams</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (alreadyCompleted && !submittedResult) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card>
          <CardContent className="space-y-4 pt-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h1 className="font-display text-xl font-bold text-foreground">
              Already Completed
            </h1>
            <p className="text-sm text-muted-foreground">
              You have completed all allowed attempts ({assessment.my_attempt_count} /{" "}
              {assessment.max_attempts}) for{" "}
              <span className="font-semibold text-foreground">
                {assessment.title}
              </span>
              .
            </p>
            {assessment.my_latest_is_published &&
              assessment.my_latest_score !== null &&
              assessment.my_latest_score !== undefined && (
                <Badge variant="success" className="font-mono text-sm px-3 py-1">
                  Score: {assessment.my_latest_score} /{" "}
                  {assessment.my_latest_max_score ?? assessment.total_points}
                </Badge>
              )}
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button asChild>
                <Link href="/student/grades">
                  <Award className="h-4 w-4" />
                  View My Grades
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/student/assessments">Back to Quizzes &amp; Exams</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submittedResult) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card>
          <CardContent className="space-y-4 pt-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h1 className="font-display text-xl font-bold text-foreground">
              {assessment.title} — Submitted!
            </h1>
            {submittedResult.is_published &&
            submittedResult.total_score !== null ? (
              <p className="font-mono text-2xl font-bold text-primary">
                Score: {submittedResult.total_score} / {submittedResult.max_score}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your answers have been recorded safely. Your score will appear in{" "}
                <span className="font-semibold text-foreground">My Grades</span>{" "}
                once your teacher reviews and publishes results.
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button asChild>
                <Link href="/student/grades">
                  <Award className="h-4 w-4" />
                  View My Grades
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/student/assessments">Back to Quizzes &amp; Exams</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeQuestion = questions[currentIndex] || questions[0] || null;

  return (
    <div
      className={cn(
        "min-h-screen bg-background",
        assessment.enable_proctoring && "select-none"
      )}
      onCopy={(e) => {
        if (assessment.enable_proctoring) {
          e.preventDefault();
          toast.warning("Copying is disabled during proctored CBT exams.");
        }
      }}
      onContextMenu={(e) => {
        if (assessment.enable_proctoring) {
          e.preventDefault();
        }
      }}
    >
      {/* Sticky Exam Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                if (
                  attempt &&
                  !window.confirm(
                    "Leave exam screen? Your timer keeps running, and your selected answers are saved on this device."
                  )
                ) {
                  return;
                }
                router.push("/student/assessments");
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Exit
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {assessment.subject_code && (
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {assessment.subject_code}
                  </Badge>
                )}
                <h1 className="truncate font-display text-sm font-bold text-foreground sm:text-base">
                  {assessment.title}
                </h1>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Attempt #{attempt?.attempt_number ?? 1} of {assessment.max_attempts} ·{" "}
                {answeredCount} of {questions.length} answered
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {lastSyncedAt && (
              <span className="hidden items-center gap-1 text-[11px] text-muted-foreground md:inline-flex">
                <CloudCheck className="h-3.5 w-3.5 text-emerald-500" />
                Saved {lastSyncedAt}
              </span>
            )}
            {assessment.enable_proctoring && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="hidden sm:inline-flex"
                  onClick={() => {
                    if (!document.fullscreenElement) {
                      void document.documentElement.requestFullscreen?.();
                    }
                  }}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Fullscreen
                </Button>
                {tabSwitchCount > 0 && (
                  <Badge
                    variant="accent"
                    className="border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-mono text-xs"
                  >
                    <ShieldAlert className="mr-1 h-3 w-3" />
                    Switches: {tabSwitchCount}
                    {assessment.max_tab_switches
                      ? `/${assessment.max_tab_switches}`
                      : ""}
                  </Badge>
                )}
              </>
            )}
            {assessment.allow_calculator && (
              <Button
                type="button"
                size="sm"
                variant={showCalculator ? "default" : "outline"}
                onClick={() => setShowCalculator((s) => !s)}
              >
                <Calculator className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Calculator</span>
              </Button>
            )}
            {secondsLeft !== null && (
              <Badge
                variant={secondsLeft < 120 ? "accent" : "outline"}
                className={cn(
                  "font-mono text-xs px-3 py-1.5",
                  secondsLeft < 120 && "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                )}
              >
                <Clock className="mr-1.5 h-3.5 w-3.5" />
                {formatCountdown(secondsLeft)}
              </Badge>
            )}

            <div className="hidden items-center rounded-lg border border-border bg-muted/40 p-0.5 sm:inline-flex">
              <button
                type="button"
                onClick={() => setViewMode("focus")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition",
                  viewMode === "focus"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <LayoutGrid className="h-3 w-3" />
                One by One
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition",
                  viewMode === "all"
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <List className="h-3 w-3" />
                All Questions
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={!attempt || submitMutation.isPending}
              onClick={handleConfirmSubmit}
            >
              {submitMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Submit
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {startError ? (
          <Card className="mx-auto max-w-lg">
            <CardContent className="space-y-4 pt-6 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
              <p className="text-sm font-semibold text-foreground">
                {startError}
              </p>
              <Button asChild variant="outline">
                <Link href="/student/assessments">Back to Quizzes &amp; Exams</Link>
              </Button>
            </CardContent>
          </Card>
        ) : !attempt ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Starting your attempt...
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Question Area */}
            <div className="space-y-4 lg:col-span-8">
              {assessment.attachments && assessment.attachments.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Exam Paper / Reference Attachments
                  </p>
                  <FileAttachmentList files={assessment.attachments} />
                </div>
              )}

              {assessment.instructions && (
                <div className="rounded-2xl border border-border bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                  <span className="font-semibold text-foreground">
                    Instructions:{" "}
                  </span>
                  {assessment.instructions}
                </div>
              )}

              {viewMode === "focus" && activeQuestion ? (
                <>
                  {renderQuestionCard(activeQuestion, currentIndex)}
                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={currentIndex === 0}
                      onClick={() =>
                        setCurrentIndex((i) => Math.max(0, i - 1))
                      }
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>

                    {currentIndex < questions.length - 1 ? (
                      <Button
                        type="button"
                        onClick={() =>
                          setCurrentIndex((i) =>
                            Math.min(questions.length - 1, i + 1)
                          )
                        }
                      >
                        Next Question
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        disabled={submitMutation.isPending}
                        onClick={handleConfirmSubmit}
                      >
                        {submitMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                        Submit {assessment.assessment_type}
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  {questions.map((q, idx) => renderQuestionCard(q, idx))}
                  <div className="flex justify-end pt-2">
                    <Button
                      type="button"
                      disabled={submitMutation.isPending}
                      onClick={handleConfirmSubmit}
                    >
                      {submitMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      Submit {assessment.assessment_type}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Sidebar: Question Navigator */}
            <aside className="lg:col-span-4">
              <div className="sticky top-24 space-y-4 rounded-2xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Question Navigator
                  </p>
                  <span className="font-mono text-xs font-semibold text-primary">
                    {answeredCount}/{questions.length}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-5">
                  {questions.map((q, idx) => {
                    const answered = isQuestionAnswered(q);
                    const isCurrent = viewMode === "focus" && idx === currentIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setViewMode("focus");
                          setCurrentIndex(idx);
                        }}
                        className={cn(
                          "flex h-9 items-center justify-center rounded-xl border font-mono text-xs font-bold transition cursor-pointer",
                          isCurrent && "ring-2 ring-primary ring-offset-1",
                          answered
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "border-border bg-muted/30 text-muted-foreground hover:border-primary/40"
                        )}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Answered
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/40" />
                    Unanswered
                  </span>
                </div>

                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Your answers are automatically saved locally on this device as
                  you work. Click <strong>Submit</strong> when finished.
                </p>
              </div>
            </aside>
          </div>
        )}
      </main>
      {showCalculator && (
        <ScientificCalculator onClose={() => setShowCalculator(false)} />
      )}
    </div>
  );
}
