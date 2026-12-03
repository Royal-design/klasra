"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Loader2, Plus, ShieldAlert, Star } from "lucide-react";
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
import type { PaginatedResponse } from "@/lib/types";

interface SchoolStudentMember {
  user_id: string;
  full_name: string;
  email: string;
}

interface BehaviorItem {
  id: string;
  student_user_id: string;
  student_name: string | null;
  recorded_by_name: string | null;
  record_type: "merit" | "incident" | string;
  badge_label: string;
  points: number;
  notes: string | null;
  created_at: string;
}

const BADGE_PRESETS = [
  "Top Performer",
  "Perfect Attendance",
  "Most Improved",
  "Helpful Peer",
  "Leadership Award",
];

export default function BehaviorAndMeritsPage() {
  const { activeMembership, user } = useAuth();
  const schoolId = activeMembership?.school_id;
  const canRecord =
    activeMembership?.role === "school_admin" ||
    activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [studentId, setStudentId] = React.useState("");
  const [recordType, setRecordType] = React.useState<"merit" | "incident">("merit");
  const [badgeLabel, setBadgeLabel] = React.useState("Top Performer");
  const [points, setPoints] = React.useState("5");
  const [notes, setNotes] = React.useState("");

  const studentsQuery = useQuery<PaginatedResponse<SchoolStudentMember>>({
    queryKey: ["school", schoolId, "students-behavior"],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/memberships?role=student&status=active&page_size=100`
      ),
    enabled: Boolean(schoolId && activeMembership?.role === "school_admin"),
  });
  const students = studentsQuery.data?.items || [];

  React.useEffect(() => {
    if (!studentId && students.length > 0) setStudentId(students[0].user_id);
  }, [students, studentId]);

  const recordsQuery = useQuery<BehaviorItem[]>({
    queryKey: ["me", "behavior"],
    queryFn: () => apiRequest("/me/behavior"),
    enabled: Boolean(user),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/behavior`, {
        method: "POST",
        body: JSON.stringify({
          student_user_id: studentId,
          record_type: recordType,
          badge_label: badgeLabel.trim(),
          points: Number(points) || 5,
          notes: notes.trim() || null,
        }),
      }),
    onSuccess: () => {
      toast.success(
        recordType === "merit" ? "Merit badge awarded!" : "Conduct note recorded."
      );
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["me", "behavior"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save record."
      );
    },
  });

  const records = recordsQuery.data || [];
  const totalPoints = records.reduce((acc, r) => acc + r.points, 0);

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Student Recognition &amp; Conduct
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Merit Badges &amp; Behavior Log
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Celebrate student achievements with merit badges and maintain an
              audited conduct log visible to parents.
            </p>
          </div>
          {records.length > 0 && (
            <Badge variant="success" className="font-mono text-sm px-3 py-1">
              <Star className="mr-1.5 h-3.5 w-3.5" />
              Total Merit Points: {totalPoints}
            </Badge>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {canRecord && schoolId && students.length > 0 && (
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">
                  Award Merit / Log Conduct
                </CardTitle>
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
                    <Label>Student</Label>
                    <SelectField
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                    >
                      {students.map((s) => (
                        <option key={s.user_id} value={s.user_id}>
                          {s.full_name} ({s.email})
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Type</Label>
                      <SelectField
                        value={recordType}
                        onChange={(e) =>
                          setRecordType(e.target.value as "merit" | "incident")
                        }
                      >
                        <option value="merit">Merit Badge (+)</option>
                        <option value="incident">Conduct Note (−)</option>
                      </SelectField>
                    </div>
                    <div className="space-y-1">
                      <Label>Points</Label>
                      <Input
                        type="number"
                        min={1}
                        max={50}
                        value={points}
                        onChange={(e) => setPoints(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Badge / Label</Label>
                    <Input
                      required
                      value={badgeLabel}
                      onChange={(e) => setBadgeLabel(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-1 pt-1">
                      {BADGE_PRESETS.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setBadgeLabel(b)}
                          className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] hover:border-primary cursor-pointer"
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Notes (optional)</Label>
                    <Input
                      placeholder="Brief context..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={createMutation.isPending}>
                    <Plus className="h-4 w-4" />
                    Save Record
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div
            className={
              canRecord && schoolId && students.length > 0
                ? "lg:col-span-7 space-y-3"
                : "lg:col-span-12 space-y-3"
            }
          >
            {recordsQuery.isLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading records...
              </div>
            ) : records.length === 0 ? (
              <EmptyState
                icon={Award}
                title="No merit badges or conduct records yet"
                description="Merit awards and behavior logs will appear here."
              />
            ) : (
              records.map((r) => (
                <Card key={r.id}>
                  <CardContent className="flex flex-wrap items-start justify-between gap-3 pt-5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {r.record_type === "merit" ? (
                          <Badge variant="success">
                            <Award className="mr-1 h-3 w-3" />
                            {r.badge_label}
                          </Badge>
                        ) : (
                          <Badge variant="accent">
                            <ShieldAlert className="mr-1 h-3 w-3" />
                            {r.badge_label}
                          </Badge>
                        )}
                        <span className="text-sm font-bold text-foreground">
                          {r.student_name}
                        </span>
                      </div>
                      {r.notes && (
                        <p className="text-xs text-foreground/85">{r.notes}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        Recorded by {r.recorded_by_name || "School Staff"} ·{" "}
                        {new Date(r.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge
                      variant={r.points >= 0 ? "success" : "outline"}
                      className="font-mono"
                    >
                      {r.points >= 0 ? `+${r.points}` : r.points} pts
                    </Badge>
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
