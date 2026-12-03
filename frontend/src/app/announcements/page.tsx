"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Loader2,
  Megaphone,
  Pin,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { PaginatedResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AnnouncementItem {
  id: string;
  school_id: string;
  school_name: string | null;
  author_user_id: string | null;
  author_name: string | null;
  title: string;
  body: string;
  audience: string;
  is_pinned: boolean;
  event_date: string | null;
  created_at: string;
}

export default function AnnouncementsAndCalendarPage() {
  const { user, activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const canPost =
    activeMembership?.role === "school_admin" ||
    activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [calendarOnly, setCalendarOnly] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [body, setBody] = React.useState("");
  const [audience, setAudience] = React.useState("all");
  const [eventDate, setEventDate] = React.useState("");
  const [isPinned, setIsPinned] = React.useState(false);

  const query = useQuery<PaginatedResponse<AnnouncementItem>>({
    queryKey: ["me", "announcements", calendarOnly],
    queryFn: () =>
      apiRequest(
        `/me/announcements?calendar_only=${calendarOnly}&page_size=50`
      ),
    enabled: Boolean(user),
  });

  const postMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/announcements`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          audience,
          is_pinned: isPinned,
          event_date: eventDate || null,
        }),
      }),
    onSuccess: () => {
      toast.success("Notice published & notifications sent!");
      setTitle("");
      setBody("");
      setEventDate("");
      setIsPinned(false);
      queryClient.invalidateQueries({ queryKey: ["me", "announcements"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not post notice."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ sId, id }: { sId: string; id: string }) =>
      apiRequest(`/schools/${sId}/announcements/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Notice removed.");
      queryClient.invalidateQueries({ queryKey: ["me", "announcements"] });
    },
  });

  const items = query.data?.items || [];

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              School Noticeboard &amp; Calendar
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Announcements &amp; Events
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Stay updated on school announcements, PTA meetings, holidays, and
              exam dates.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setCalendarOnly(false)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                !calendarOnly
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All Notices
            </button>
            <button
              type="button"
              onClick={() => setCalendarOnly(true)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                calendarOnly
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              School Calendar
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {canPost && schoolId && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">
                  Post Announcement / Calendar Event
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postMutation.mutate();
                  }}
                  className="space-y-3.5"
                >
                  <div className="space-y-1">
                    <Label>Title</Label>
                    <Input
                      required
                      placeholder="e.g. Mid-Term Break or PTA Meeting"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Target Audience</Label>
                      <SelectField
                        value={audience}
                        onChange={(e) => setAudience(e.target.value)}
                      >
                        <option value="all">Everyone</option>
                        <option value="students">Students Only</option>
                        <option value="parents">Parents Only</option>
                        <option value="teachers">Teachers Only</option>
                      </SelectField>
                    </div>
                    <div className="space-y-1">
                      <Label>Event Date (optional)</Label>
                      <DatePicker
                        value={eventDate}
                        onChange={setEventDate}
                        placeholder="Calendar date"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Message</Label>
                    <textarea
                      required
                      rows={4}
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Share clear details, times, or instructions..."
                      className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPinned}
                      onChange={(e) => setIsPinned(e.target.checked)}
                      className="accent-primary"
                    />
                    Pin to top of noticeboard
                  </label>
                  <Button type="submit" disabled={postMutation.isPending}>
                    {postMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    Publish Notice
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className={canPost && schoolId ? "lg:col-span-7 space-y-3" : "lg:col-span-12 space-y-3"}>
            {query.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading notices...
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={calendarOnly ? Calendar : Megaphone}
                title={
                  calendarOnly
                    ? "No upcoming calendar events"
                    : "No announcements yet"
                }
                description="School announcements and calendar events will appear here."
              />
            ) : (
              items.map((ann) => (
                <Card key={ann.id}>
                  <CardContent className="space-y-2 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ann.is_pinned && (
                            <Badge variant="accent">
                              <Pin className="mr-1 h-3 w-3" />
                              Pinned
                            </Badge>
                          )}
                          {ann.event_date && (
                            <Badge variant="secondary" className="font-mono">
                              <Calendar className="mr-1 h-3 w-3" />
                              {ann.event_date}
                            </Badge>
                          )}
                          <Badge variant="outline" className="capitalize">
                            {ann.audience}
                          </Badge>
                        </div>
                        <h3 className="font-display text-base font-bold text-foreground">
                          {ann.title}
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          {ann.school_name ? `${ann.school_name} · ` : ""}
                          Posted by {ann.author_name || "School Staff"} ·{" "}
                          {new Date(ann.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      {canPost &&
                        (activeMembership?.role === "school_admin" ||
                          ann.author_user_id === user?.id) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              deleteMutation.mutate({
                                sId: ann.school_id,
                                id: ann.id,
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                      {ann.body}
                    </p>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>
    </PortalShell>
  );
}
