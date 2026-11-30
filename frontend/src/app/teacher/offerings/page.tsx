"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Eye,
  EyeOff,
  FileCheck2,
  Film,
  Loader2,
  Pencil,
  Plus,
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
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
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

  // New lesson form
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [videoUrl, setVideoUrl] = React.useState("");
  const [lessonStatus, setLessonStatus] = React.useState<"published" | "draft">(
    "published"
  );

  // Edit lesson dialog
  const [editingLesson, setEditingLesson] = React.useState<Lesson | null>(null);
  const [editTitle, setEditTitle] = React.useState("");
  const [editContent, setEditContent] = React.useState("");
  const [editVideoUrl, setEditVideoUrl] = React.useState("");
  const [editStatus, setEditStatus] = React.useState<"published" | "draft">(
    "published"
  );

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

  const lessonsQuery = useQuery<PaginatedResponse<Lesson>>({
    queryKey: ["offering", selectedOfferingId, "lessons", statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page_size: "100" });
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

  const lessons = lessonsQuery.data?.items || [];
  const rosterCount = rosterQuery.data?.meta.total ?? 0;

  const invalidateLessons = () => {
    queryClient.invalidateQueries({
      queryKey: ["offering", selectedOfferingId, "lessons"],
    });
  };

  const createLessonMutation = useMutation({
    mutationFn: () =>
      apiRequest<Lesson>(`/offerings/${selectedOfferingId}/lessons`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          video_url: videoUrl.trim() || null,
          status: lessonStatus,
        }),
      }),
    onSuccess: () => {
      toast.success("Lesson created.");
      setTitle("");
      setContent("");
      setVideoUrl("");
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

  const openEditLesson = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setEditTitle(lesson.title);
    setEditContent(lesson.content);
    setEditVideoUrl(lesson.video_url || "");
    setEditStatus(lesson.status === "draft" ? "draft" : "published");
  };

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
                My Offerings &amp; Lessons
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Publish lesson notes, embed YouTube/Vimeo/Loom videos, and upload PDFs,
                slides, or 50 MB lesson videos.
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

          {/* Offering Switcher Cards */}
          {offeringsQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading your assigned subject offerings...
            </div>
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
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* Create Lesson Form */}
                  <Card className="lg:col-span-5">
                    <CardHeader>
                      <CardTitle className="text-base">Publish New Lesson</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {formatOfferingTitle(activeOffering)} ·{" "}
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3" /> {rosterCount} enrolled
                        </span>
                      </p>
                    </CardHeader>
                    <CardContent>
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
                        className="space-y-4"
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="lesson-title">Lesson title</Label>
                          <Input
                            id="lesson-title"
                            required
                            placeholder="e.g. Week 1: Laws of Motion"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="lesson-content">Lesson notes</Label>
                          <textarea
                            id="lesson-content"
                            required
                            rows={6}
                            placeholder="Write lesson explanation, key formulas, reading objectives..."
                            value={content}
                            onChange={(e) => setContent(e.target.value)}
                            className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                        <Button
                          type="submit"
                          disabled={createLessonMutation.isPending}
                        >
                          {createLessonMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          Create Lesson
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  {/* Lessons Feed */}
                  <Card className="lg:col-span-7">
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        Lessons ({lessons.length})
                      </CardTitle>
                      <SelectField
                        aria-label="Filter lessons by status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="w-36"
                      >
                        <option value="">All statuses</option>
                        <option value="published">Published</option>
                        <option value="draft">Drafts</option>
                      </SelectField>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {lessonsQuery.isLoading ? (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Loading lessons...
                        </div>
                      ) : lessons.length === 0 ? (
                        <EmptyState
                          icon={BookOpen}
                          title="No lessons yet"
                          description="Create your first lesson on the left to share notes, videos, and study materials."
                        />
                      ) : (
                        lessons.map((lesson) => (
                          <div
                            key={lesson.id}
                            className="space-y-3 rounded-2xl border border-border bg-muted/35 p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-bold text-foreground">
                                    {lesson.title}
                                  </p>
                                  <Badge
                                    variant={
                                      lesson.status === "published"
                                        ? "success"
                                        : "accent"
                                    }
                                  >
                                    {lesson.status}
                                  </Badge>
                                </div>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  Updated{" "}
                                  {new Date(lesson.updated_at).toLocaleString()}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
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
                                    <>
                                      <EyeOff className="h-3.5 w-3.5" />
                                      Unpublish
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3.5 w-3.5" />
                                      Publish
                                    </>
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
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </>
          )}
        </div>
      )}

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
              Update lesson notes, embedded video link, or visibility.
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
                    status: editStatus,
                  },
                });
              }}
              className="mt-4 space-y-4"
            >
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
                  rows={6}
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
