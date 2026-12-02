"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarCheck2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  Film,
  FolderKanban,
  GripVertical,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { AttachmentUploader } from "@/components/media/lesson-uploader";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { Textarea } from "@/components/ui/textarea";
import { CardListSkeleton, GridCardsSkeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  CourseModule,
  Lesson,
  OfferingStudent,
  PaginatedResponse,
  SubjectOffering,
} from "@/lib/types";
import { cn } from "@/lib/utils";

function formatOfferingTitle(o: SubjectOffering) {
  const cls = o.year_level_name
    ? `${o.year_level_name} — ${o.class_group_name}`
    : o.class_group_name;
  return `${o.subject_code || ""} ${o.subject_name || "Subject"} · ${cls || "Class"}`;
}

export default function TeacherOfferingsPage() {
  const { activeMembership } = useAuth();
  const isTeacher = activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [selectedOfferingId, setSelectedOfferingId] = React.useState<string>("");
  const [statusFilter, setStatusFilter] = React.useState<string>("");
  const [lessonsPage, setLessonsPage] = React.useState(1);

  React.useEffect(() => {
    setLessonsPage(1);
  }, [selectedOfferingId, statusFilter]);

  // Module manager state
  const [newModuleTitle, setNewModuleTitle] = React.useState("");
  const [orderedModules, setOrderedModules] = React.useState<CourseModule[]>([]);
  const [draggedModId, setDraggedModId] = React.useState<string | null>(null);
  const [dragOverModId, setDragOverModId] = React.useState<string | null>(null);

  // New lesson modal form
  const [newLessonOpen, setNewLessonOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [videoUrl, setVideoUrl] = React.useState("");
  const [lessonModuleId, setLessonModuleId] = React.useState("");
  const [lessonStatus, setLessonStatus] = React.useState<"published" | "draft">(
    "published"
  );

  // Collapsible module accordions & expandable lesson rows
  const [expandedModules, setExpandedModules] = React.useState<Record<string, boolean>>({});
  const [expandedLessons, setExpandedLessons] = React.useState<Record<string, boolean>>({});

  // Edit lesson dialog
  const [editingLesson, setEditingLesson] = React.useState<Lesson | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editContent, setEditContent] = React.useState("");
  const [editVideoUrl, setEditVideoUrl] = React.useState("");
  const [editModuleId, setEditModuleId] = React.useState("");
  const [editStatus, setEditStatus] = React.useState<"published" | "draft">(
    "published"
  );

  // Copy lesson to another class arm dialog
  const [copyLesson, setCopyLesson] = React.useState<Lesson | null>(null);
  const [copyTargetIds, setCopyTargetIds] = React.useState<string[]>([]);

  // Course overview inline editor
  const [editingOverview, setEditingOverview] = React.useState(false);
  const [overviewDraft, setOverviewDraft] = React.useState("");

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

  const activeOffering = offerings.find((o) => o.id === selectedOfferingId) || null;
  const otherOfferings = offerings.filter((o) => o.id !== selectedOfferingId);

  React.useEffect(() => {
    setEditingOverview(false);
    setOverviewDraft(activeOffering?.description || "");
  }, [activeOffering?.id, activeOffering?.description]);

  const updateOverviewMutation = useMutation({
    mutationFn: (description: string | null) =>
      apiRequest<SubjectOffering>(`/teacher/offerings/${selectedOfferingId}`, {
        method: "PATCH",
        body: JSON.stringify({ description }),
      }),
    onSuccess: () => {
      toast.success("Course overview updated.");
      setEditingOverview(false);
      queryClient.invalidateQueries({ queryKey: ["teacher", "offerings"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not update course overview."
      );
    },
  });

  const modulesQuery = useQuery<PaginatedResponse<CourseModule>>({
    queryKey: ["offering", selectedOfferingId, "modules"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/modules?page_size=100`),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const lessonsQuery = useQuery<PaginatedResponse<Lesson>>({
    queryKey: ["offering", selectedOfferingId, "lessons", statusFilter, lessonsPage],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(lessonsPage),
        page_size: "20",
      });
      if (statusFilter) params.set("status", statusFilter);
      return apiRequest(`/offerings/${selectedOfferingId}/lessons?${params}`);
    },
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const rosterQuery = useQuery<PaginatedResponse<OfferingStudent>>({
    queryKey: ["offering", selectedOfferingId, "students"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/students?page_size=100`),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const modules = modulesQuery.data?.items || [];
  const lessons = lessonsQuery.data?.items || [];
  const rosterCount = rosterQuery.data?.meta.total ?? 0;

  React.useEffect(() => {
    setOrderedModules(modules);
  }, [modules]);

  const invalidateLessons = () => {
    queryClient.invalidateQueries({
      queryKey: ["offering", selectedOfferingId, "lessons"],
    });
  };
  const invalidateModules = () => {
    queryClient.invalidateQueries({
      queryKey: ["offering", selectedOfferingId, "modules"],
    });
  };

  const createModuleMutation = useMutation({
    mutationFn: () =>
      apiRequest<CourseModule>(`/offerings/${selectedOfferingId}/modules`, {
        method: "POST",
        body: JSON.stringify({
          title: newModuleTitle.trim(),
          display_order: orderedModules.length + 1,
        }),
      }),
    onSuccess: () => {
      toast.success("Module added.");
      setNewModuleTitle("");
      invalidateModules();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not add module."
      );
    },
  });

  const reorderModulesMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiRequest<CourseModule[]>(
        `/offerings/${selectedOfferingId}/modules/reorder`,
        {
          method: "PUT",
          body: JSON.stringify({ ordered_ids: orderedIds }),
        }
      ),
    onSuccess: (updated) => {
      setOrderedModules(updated);
      toast.success("Module order saved.");
      invalidateModules();
    },
    onError: (err) => {
      setOrderedModules(modules);
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not reorder modules."
      );
    },
  });

  const deleteModuleMutation = useMutation({
    mutationFn: (moduleId: string) =>
      apiRequest(`/offerings/${selectedOfferingId}/modules/${moduleId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Module removed (lessons moved to General).");
      invalidateModules();
      invalidateLessons();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not delete module."
      );
    },
  });

  const createLessonMutation = useMutation({
    mutationFn: () =>
      apiRequest<Lesson>(`/offerings/${selectedOfferingId}/lessons`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          video_url: videoUrl.trim() || null,
          module_id: lessonModuleId || null,
          status: lessonStatus,
        }),
      }),
    onSuccess: (created) => {
      toast.success("Lesson created.");
      setTitle("");
      setContent("");
      setVideoUrl("");
      setNewLessonOpen(false);
      const sectionKey = created.module_id || "__unassigned__";
      setExpandedModules((prev) => ({ ...prev, [sectionKey]: true }));
      setExpandedLessons((prev) => ({ ...prev, [created.id]: true }));
      invalidateLessons();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not create lesson."
      );
    },
  });

  const updateLessonMutation = useMutation({
    mutationFn: ({
      lessonId,
      body,
    }: {
      lessonId: string;
      body: Record<string, unknown>;
    }) =>
      apiRequest<Lesson>(`/offerings/${selectedOfferingId}/lessons/${lessonId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      toast.success("Lesson updated.");
      setEditingLesson(null);
      invalidateLessons();
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not update lesson."
      );
    },
  });

  const copyLessonMutation = useMutation({
    mutationFn: () => {
      if (!copyLesson) throw new Error("No lesson selected");
      return apiRequest<{ copied_count: number }>(
        `/offerings/${selectedOfferingId}/lessons/${copyLesson.id}/copy`,
        {
          method: "POST",
          body: JSON.stringify({ target_offering_ids: copyTargetIds }),
        }
      );
    },
    onSuccess: (res) => {
      toast.success(
        `Copied lesson to ${res.copied_count} other class arm${res.copied_count === 1 ? "" : "s"}.`
      );
      setCopyLesson(null);
      setCopyTargetIds([]);
      queryClient.invalidateQueries({ queryKey: ["offering"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not copy lesson."
      );
    },
  });

  const moveModule = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      toIdx >= orderedModules.length
    ) {
      return;
    }
    const next = [...orderedModules];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setOrderedModules(next);
    reorderModulesMutation.mutate(next.map((m) => m.id));
  };

  const openEditLesson = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setEditTitle(lesson.title);
    setEditContent(lesson.content);
    setEditVideoUrl(lesson.video_url || "");
    setEditModuleId(lesson.module_id || "");
    setEditStatus(lesson.status === "draft" ? "draft" : "published");
  };

  // Group lessons by ordered modules + General
  const groupedLessons = React.useMemo(() => {
    const sections: Array<{
      id: string;
      title: string;
      items: Lesson[];
    }> = [];

    for (const mod of orderedModules) {
      const items = lessons.filter((l) => l.module_id === mod.id);
      if (items.length > 0) {
        sections.push({ id: mod.id, title: mod.title, items });
      }
    }
    const ungrouped = lessons.filter(
      (l) => !l.module_id || !orderedModules.some((m) => m.id === l.module_id)
    );
    if (ungrouped.length > 0) {
      sections.push({
        id: "general",
        title: orderedModules.length > 0 ? "General / Standalone Lessons" : "All Lessons",
        items: ungrouped,
      });
    }
    return sections;
  }, [orderedModules, lessons]);

  return (
    <PortalShell>
      {!isTeacher ? (
        <EmptyState
          icon={BookOpen}
          title="Teacher access required"
          description="Sign in with an active Teacher membership to manage your assigned subject offerings and lessons."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Teacher Workspace
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                My Offerings, Modules &amp; Lessons
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Organize lessons into weekly/topic modules, upload 50 MB videos &amp;
                PDFs, and copy lessons across class arms.
              </p>
            </div>
            {activeOffering && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/teacher/assignments?offering=${activeOffering.id}`}>
                    <ClipboardList className="h-3.5 w-3.5" />
                    Assignments
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/teacher/assessments?offering=${activeOffering.id}`}>
                    <FileCheck2 className="h-3.5 w-3.5" />
                    Quizzes &amp; Exams
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/teacher/attendance?offering=${activeOffering.id}`}>
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                    Roll Call
                  </Link>
                </Button>
              </div>
            )}
          </div>

          {offeringsQuery.isLoading ? (
            <GridCardsSkeleton cards={3} />
          ) : offerings.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No subject offerings assigned yet"
              description="Ask your school administrator to assign you to one or more class subject offerings."
            />
          ) : (
            <>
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
                        <Badge variant={o.status === "active" ? "success" : "outline"}>
                          {o.status}
                        </Badge>
                      </div>
                      <p className="mt-2 truncate font-display text-sm font-bold text-foreground">
                        {o.subject_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {o.year_level_name ? `${o.year_level_name} — ` : ""}
                        {o.class_group_name}
                        {o.term_name ? ` · ${o.term_name}` : ""}
                      </p>
                    </button>
                  );
                })}
              </div>

              {activeOffering && (
                <>
                  {/* Optional Course Overview / Syllabus Summary */}
                  <Card>
                    <CardContent className="p-4">
                      {editingOverview ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            updateOverviewMutation.mutate(
                              overviewDraft.trim() || null
                            );
                          }}
                          className="space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Label
                              htmlFor="teacher-offering-overview"
                              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                            >
                              Course Overview / Syllabus Summary (optional)
                            </Label>
                            <span className="text-[11px] text-muted-foreground">
                              {overviewDraft.length}/2000
                            </span>
                          </div>
                          <Textarea
                            id="teacher-offering-overview"
                            rows={3}
                            maxLength={2000}
                            placeholder="Share a brief syllabus summary, class expectations, or required materials..."
                            value={overviewDraft}
                            onChange={(e) => setOverviewDraft(e.target.value)}
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingOverview(false);
                                setOverviewDraft(activeOffering.description || "");
                              }}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              disabled={updateOverviewMutation.isPending}
                            >
                              {updateOverviewMutation.isPending && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}
                              Save Overview
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Course Overview
                            </p>
                            {activeOffering.description ? (
                              <p className="mt-1 whitespace-pre-line text-sm text-foreground">
                                {activeOffering.description}
                              </p>
                            ) : (
                              <p className="mt-1 text-xs text-muted-foreground">
                                No course overview added yet. Add a short syllabus
                                summary or expectations for students in this class.
                              </p>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0"
                            onClick={() => {
                              setOverviewDraft(activeOffering.description || "");
                              setEditingOverview(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {activeOffering.description ? "Edit Overview" : "Add Overview"}
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <div className="grid gap-6 lg:grid-cols-12">
                    {/* Left column: Compact Modules Manager */}
                    <div className="space-y-6 lg:col-span-4">
                    {/* Modules Manager */}
                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <FolderKanban className="h-4 w-4 text-primary" />
                          Modules / Weeks ({orderedModules.length})
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                          Group lessons by week or topic. Drag to reorder.
                        </p>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (newModuleTitle.trim().length < 2) {
                              toast.error("Module title must be at least 2 characters.");
                              return;
                            }
                            createModuleMutation.mutate();
                          }}
                          className="flex gap-2"
                        >
                          <Input
                            placeholder="e.g. Week 1: Motion & Kinematics"
                            value={newModuleTitle}
                            onChange={(e) => setNewModuleTitle(e.target.value)}
                          />
                          <Button
                            type="submit"
                            size="sm"
                            disabled={createModuleMutation.isPending}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </form>

                        {orderedModules.length > 0 && (
                          <div className="space-y-1.5">
                            {orderedModules.map((mod, idx) => (
                              <div
                                key={mod.id}
                                draggable={!reorderModulesMutation.isPending}
                                onDragStart={() => setDraggedModId(mod.id)}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDragOverModId(mod.id);
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  if (draggedModId && draggedModId !== mod.id) {
                                    const from = orderedModules.findIndex(
                                      (m) => m.id === draggedModId
                                    );
                                    moveModule(from, idx);
                                  }
                                  setDraggedModId(null);
                                  setDragOverModId(null);
                                }}
                                onDragEnd={() => {
                                  setDraggedModId(null);
                                  setDragOverModId(null);
                                }}
                                className={cn(
                                  "flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-2.5 py-2 text-xs",
                                  dragOverModId === mod.id &&
                                    draggedModId !== mod.id &&
                                    "border-primary ring-2 ring-primary/25"
                                )}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted-foreground" />
                                  <span className="truncate font-semibold text-foreground">
                                    {mod.title}
                                  </span>
                                </div>
                                <div className="flex shrink-0 items-center gap-0.5">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    disabled={idx === 0}
                                    onClick={() => moveModule(idx, idx - 1)}
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    disabled={idx === orderedModules.length - 1}
                                    onClick={() => moveModule(idx, idx + 1)}
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                    onClick={() => deleteModuleMutation.mutate(mod.id)}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Create Lesson Form */}
                    </div>

                    {/* Right column: Collapsible Course Outline */}
                    <Card className="lg:col-span-8">
                      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">
                            Course Outline ({lessonsQuery.data?.meta.total ?? lessons.length})
                          </CardTitle>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatOfferingTitle(activeOffering)} ·{" "}
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3 w-3" /> {rosterCount} enrolled
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {groupedLessons.length > 1 && (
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
                                ? "Collapse All"
                                : "Expand All"}
                            </Button>
                          )}
                          <SelectField
                            aria-label="Filter lessons by status"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="h-9 w-32 text-xs"
                          >
                            <option value="">All statuses</option>
                            <option value="published">Published</option>
                            <option value="draft">Drafts</option>
                          </SelectField>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setLessonModuleId(orderedModules[0]?.id || "");
                              setNewLessonOpen(true);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            New Lesson
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {lessonsQuery.isLoading ? (
                          <CardListSkeleton rows={2} />
                        ) : lessons.length === 0 ? (
                          <EmptyState
                            icon={BookOpen}
                            title="No lessons yet"
                            description="Click New Lesson to publish notes, videos, and study materials."
                          />
                        ) : (
                          groupedLessons.map((section, sIdx) => {
                            const isModOpen = expandedModules[section.id] ?? sIdx === 0;
                            return (
                              <div
                                key={section.id}
                                className="overflow-hidden rounded-2xl border border-border bg-card"
                              >
                                <div className="flex items-center justify-between gap-2 bg-muted/35 px-4 py-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedModules((prev) => ({
                                        ...prev,
                                        [section.id]: !isModOpen,
                                      }))
                                    }
                                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                                  >
                                    {isModOpen ? (
                                      <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                                    )}
                                    <span className="truncate text-xs font-bold uppercase tracking-wider text-foreground">
                                      {section.title}
                                    </span>
                                    <Badge variant="outline" className="font-mono text-[11px]">
                                      {section.items.length} lesson
                                      {section.items.length === 1 ? "" : "s"}
                                    </Badge>
                                  </button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => {
                                      setLessonModuleId(
                                        section.id === "__unassigned__" ? "" : section.id
                                      );
                                      setNewLessonOpen(true);
                                    }}
                                  >
                                    <Plus className="h-3 w-3" />
                                    Lesson
                                  </Button>
                                </div>

                                {isModOpen && (
                                  <div className="divide-y divide-border">
                                    {section.items.map((lesson) => {
                                      const isLessonOpen = Boolean(
                                        expandedLessons[lesson.id]
                                      );
                                      return (
                                        <div key={lesson.id} className="bg-background/40">
                                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedLessons((prev) => ({
                                                  ...prev,
                                                  [lesson.id]: !isLessonOpen,
                                                }))
                                              }
                                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                                            >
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
                                                  <Badge
                                                    variant={
                                                      lesson.status === "published"
                                                        ? "success"
                                                        : "accent"
                                                    }
                                                    className="text-[10px]"
                                                  >
                                                    {lesson.status}
                                                  </Badge>
                                                  {lesson.video_url && (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                                      <Film className="h-2.5 w-2.5" />
                                                      Video
                                                    </span>
                                                  )}
                                                  {lesson.attachments.length > 0 && (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                      <Paperclip className="h-2.5 w-2.5" />
                                                      {lesson.attachments.length}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                            </button>

                                            <div className="flex shrink-0 items-center gap-1">
                                              {otherOfferings.length > 0 && (
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="icon"
                                                  title="Copy lesson to another class arm"
                                                  aria-label={`Copy ${lesson.title}`}
                                                  onClick={() => {
                                                    setCopyLesson(lesson);
                                                    setCopyTargetIds([]);
                                                  }}
                                                >
                                                  <Copy className="h-3.5 w-3.5" />
                                                </Button>
                                              )}
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                title={
                                                  lesson.status === "published"
                                                    ? "Unpublish lesson"
                                                    : "Publish lesson"
                                                }
                                                disabled={updateLessonMutation.isPending}
                                                onClick={() =>
                                                  updateLessonMutation.mutate({
                                                    lessonId: lesson.id,
                                                    body: {
                                                      status:
                                                        lesson.status === "published"
                                                          ? "draft"
                                                          : "published",
                                                    },
                                                  })
                                                }
                                              >
                                                {lesson.status === "published" ? (
                                                  <EyeOff className="h-3.5 w-3.5" />
                                                ) : (
                                                  <Eye className="h-3.5 w-3.5" />
                                                )}
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`Edit ${lesson.title}`}
                                                onClick={() => openEditLesson(lesson)}
                                              >
                                                <Pencil className="h-3.5 w-3.5" />
                                              </Button>
                                            </div>
                                          </div>

                                          {isLessonOpen && (
                                            <div className="space-y-3 border-t border-border/60 bg-muted/20 px-4 py-3.5">
                                              <p className="text-[11px] text-muted-foreground">
                                                Updated{" "}
                                                {new Date(lesson.updated_at).toLocaleString()}
                                              </p>
                                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                                                {lesson.content}
                                              </p>

                                              {lesson.video_url && (
                                                <div className="space-y-1.5">
                                                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                                                    <Film className="h-3.5 w-3.5 text-primary" />
                                                    Embedded Video
                                                  </p>
                                                  <VideoEmbed
                                                    url={lesson.video_url}
                                                    title={lesson.title}
                                                  />
                                                </div>
                                              )}

                                              <FileAttachmentList files={lesson.attachments} />

                                              <AttachmentUploader
                                                uploadPath={`/offerings/${selectedOfferingId}/lessons/${lesson.id}/attachments`}
                                                allowVideo
                                                onUploaded={invalidateLessons}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                        <PaginationBar
                          meta={lessonsQuery.data?.meta}
                          onPageChange={setLessonsPage}
                        />
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Create New Lesson Dialog */}
      <Dialog
        open={newLessonOpen}
        onOpenChange={(open) => {
          if (!open && !createLessonMutation.isPending) setNewLessonOpen(false);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Publish New Lesson</DialogTitle>
            <DialogDescription>
              {activeOffering ? formatOfferingTitle(activeOffering) : ""}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim().length < 2) {
                toast.error("Lesson title must be at least 2 characters.");
                return;
              }
              if (!content.trim()) {
                toast.error("Lesson content is required.");
                return;
              }
              createLessonMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="lesson-mod">Module / Week (optional)</Label>
              <SelectField
                id="lesson-mod"
                value={lessonModuleId}
                onChange={(e) => setLessonModuleId(e.target.value)}
              >
                <option value="">General / No module</option>
                {orderedModules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lesson-title">Lesson title</Label>
              <Input
                id="lesson-title"
                required
                placeholder="e.g. Speed, Velocity & Acceleration"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lesson-content">Lesson notes</Label>
              <Textarea
                id="lesson-content"
                required
                rows={5}
                placeholder="Write lesson explanation, key formulas, reading objectives..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lesson-video">
                Video link (optional — YouTube, Vimeo, or Loom)
              </Label>
              <Input
                id="lesson-video"
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lesson-status">Visibility</Label>
              <SelectField
                id="lesson-status"
                value={lessonStatus}
                onChange={(e) =>
                  setLessonStatus(
                    e.target.value === "draft" ? "draft" : "published"
                  )
                }
              >
                <option value="published">
                  Published (visible to enrolled students)
                </option>
                <option value="draft">Draft (only visible to you)</option>
              </SelectField>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewLessonOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createLessonMutation.isPending}>
                {createLessonMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Create Lesson
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Copy Lesson to Another Class Arm Dialog */}
      <Dialog
        open={copyLesson !== null}
        onOpenChange={(open) => {
          if (!open && !copyLessonMutation.isPending) setCopyLesson(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Copy Lesson to Other Class Arms</DialogTitle>
            <DialogDescription>
              Duplicate &ldquo;{copyLesson?.title}&rdquo; into any of your other
              assigned subject offerings in one click.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (copyTargetIds.length === 0) {
                toast.error("Select at least one target class arm.");
                return;
              }
              copyLessonMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div className="space-y-2">
              {otherOfferings.map((o) => {
                const checked = copyTargetIds.includes(o.id);
                return (
                  <label
                    key={o.id}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs cursor-pointer transition-colors",
                      checked
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-muted/30 text-muted-foreground"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCopyTargetIds((prev) =>
                          prev.includes(o.id)
                            ? prev.filter((id) => id !== o.id)
                            : [...prev, o.id]
                        )
                      }
                      className="accent-primary"
                    />
                    <span className="font-semibold text-foreground">
                      {formatOfferingTitle(o)}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCopyLesson(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  copyTargetIds.length === 0 || copyLessonMutation.isPending
                }
              >
                {copyLessonMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                Copy Lesson
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Lesson Dialog */}
      <Dialog
        open={editingLesson !== null}
        onOpenChange={(open) => {
          if (!open && !updateLessonMutation.isPending) setEditingLesson(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Lesson</DialogTitle>
            <DialogDescription>
              Update lesson module, notes, video link, or visibility.
            </DialogDescription>
          </DialogHeader>
          {editingLesson && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateLessonMutation.mutate({
                  lessonId: editingLesson.id,
                  body: {
                    title: editTitle.trim(),
                    content: editContent.trim(),
                    video_url: editVideoUrl.trim() || null,
                    module_id: editModuleId || null,
                    status: editStatus,
                  },
                });
              }}
              className="mt-4 space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="edit-lesson-mod">Module / Week</Label>
                <SelectField
                  id="edit-lesson-mod"
                  value={editModuleId}
                  onChange={(e) => setEditModuleId(e.target.value)}
                >
                  <option value="">General / No module</option>
                  {orderedModules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </SelectField>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-lesson-title">Title</Label>
                <Input
                  id="edit-lesson-title"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-lesson-content">Content</Label>
                <textarea
                  id="edit-lesson-content"
                  required
                  rows={5}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-lesson-video">Video URL (optional)</Label>
                <Input
                  id="edit-lesson-video"
                  type="url"
                  value={editVideoUrl}
                  onChange={(e) => setEditVideoUrl(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-lesson-status">Visibility</Label>
                <SelectField
                  id="edit-lesson-status"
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
                  onClick={() => setEditingLesson(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={updateLessonMutation.isPending}>
                  {updateLessonMutation.isPending ? (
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
