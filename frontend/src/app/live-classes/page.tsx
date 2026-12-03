"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Plus, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { PaginatedResponse, SubjectOffering } from "@/lib/types";

interface LiveClassItem {
  id: string;
  subject_name: string;
  class_group_name: string;
  author_name: string | null;
  title: string;
  meeting_url: string;
  starts_at: string;
  duration_minutes: number;
}

export default function LiveClassesPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const role = activeMembership?.role;
  const canSchedule = role === "teacher" || role === "school_admin";
  const queryClient = useQueryClient();

  const [offeringId, setOfferingId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [meetingUrl, setMeetingUrl] = React.useState("");
  const [startsAt, setStartsAt] = React.useState("");
  const [duration, setDuration] = React.useState("45");

  const offeringsQuery = useQuery<PaginatedResponse<SubjectOffering>>({
    queryKey: ["live-offerings", role, schoolId],
    queryFn: () =>
      apiRequest(
        role === "teacher"
          ? "/teacher/offerings?page_size=100"
          : `/schools/${schoolId}/subject-offerings?page_size=100`
      ),
    enabled: Boolean(canSchedule && schoolId),
  });
  const offerings = offeringsQuery.data?.items || [];

  React.useEffect(() => {
    if (!offeringId && offerings.length > 0) setOfferingId(offerings[0].id);
  }, [offerings, offeringId]);

  const sessionsQuery = useQuery<LiveClassItem[]>({
    queryKey: ["me", "live-classes"],
    queryFn: () => apiRequest("/me/live-classes"),
    enabled: Boolean(activeMembership),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/live-classes`, {
        method: "POST",
        body: JSON.stringify({
          subject_offering_id: offeringId,
          title: title.trim(),
          meeting_url: meetingUrl.trim(),
          starts_at: new Date(startsAt).toISOString(),
          duration_minutes: Number(duration) || 45,
        }),
      }),
    onSuccess: () => {
      toast.success("Live class scheduled!");
      setTitle("");
      setMeetingUrl("");
      queryClient.invalidateQueries({ queryKey: ["me", "live-classes"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not schedule class."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/schools/${schoolId}/live-classes/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Live class removed.");
      queryClient.invalidateQueries({ queryKey: ["me", "live-classes"] });
    },
  });

  const sessions = sessionsQuery.data || [];

  return (
    <PortalShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Virtual Classroom
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
            Live Classes (Google Meet / Zoom / Jitsi)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join scheduled live lessons or publish a virtual classroom link for
            your subject offerings.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {canSchedule && schoolId && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Schedule Live Class</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createMutation.mutate();
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1">
                    <Label>Subject Offering</Label>
                    <SelectField
                      value={offeringId}
                      onChange={(e) => setOfferingId(e.target.value)}
                      required
                    >
                      {offerings.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.subject_code} · {o.subject_name} ({o.class_group_name})
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="space-y-1">
                    <Label>Session Title</Label>
                    <Input
                      required
                      placeholder="e.g. Organic Chemistry Revision"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Meeting Link (https://)</Label>
                    <Input
                      required
                      type="url"
                      placeholder="https://meet.google.com/..."
                      value={meetingUrl}
                      onChange={(e) => setMeetingUrl(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Start Date &amp; Time</Label>
                      <Input
                        required
                        type="datetime-local"
                        value={startsAt}
                        onChange={(e) => setStartsAt(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Duration (min)</Label>
                      <Input
                        type="number"
                        min={5}
                        max={300}
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" disabled={createMutation.isPending}>
                    <Plus className="h-4 w-4" />
                    Schedule Live Class
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className={canSchedule && schoolId ? "lg:col-span-7 space-y-3" : "lg:col-span-12 space-y-3"}>
            {sessionsQuery.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading live classes...
              </div>
            ) : sessions.length === 0 ? (
              <EmptyState
                icon={Video}
                title="No live classes scheduled"
                description="Scheduled Google Meet, Zoom, or Jitsi sessions will appear here."
              />
            ) : (
              sessions.map((s) => (
                <Card key={s.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">{s.subject_name}</Badge>
                        <Badge variant="outline">{s.class_group_name}</Badge>
                        <Badge variant="outline" className="font-mono">
                          {s.duration_minutes} min
                        </Badge>
                      </div>
                      <h3 className="mt-1.5 font-display text-base font-bold text-foreground">
                        {s.title}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {new Date(s.starts_at).toLocaleString()}
                        {s.author_name ? ` · Host: ${s.author_name}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button asChild size="sm">
                        <a
                          href={s.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Join Live Class
                        </a>
                      </Button>
                      {canSchedule && schoolId && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => deleteMutation.mutate(s.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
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
