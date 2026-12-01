"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck2, Loader2 } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { AttendanceRecord, PaginatedResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function StudentAttendancePage() {
  const { activeMembership } = useAuth();
  const isStudent = activeMembership?.role === "student";
  const [statusFilter, setStatusFilter] = React.useState("");
  const [page, setPage] = React.useState(1);

  const attendanceQuery = useQuery<PaginatedResponse<AttendanceRecord>>({
    queryKey: ["student", "me", "attendance", statusFilter, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), page_size: "25" });
      if (statusFilter) params.set("status", statusFilter);
      return apiRequest(`/students/me/attendance?${params}`);
    },
    enabled: isStudent,
  });

  const records = attendanceQuery.data?.items || [];

  const summary = React.useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const r of records) {
      if (r.status in counts) {
        counts[r.status as keyof typeof counts] += 1;
      }
    }
    const total = records.length;
    const attended = counts.present + counts.late;
    const rate = total > 0 ? Math.round((attended / total) * 100) : 100;
    return { ...counts, total, rate };
  }, [records]);

  return (
    <PortalShell>
      {!isStudent ? (
        <EmptyState
          icon={CalendarCheck2}
          title="Student access required"
          description="Sign in with an active Student membership to view your attendance record."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Attendance Record
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                My Attendance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track your daily class attendance history across all enrolled subjects.
              </p>
            </div>
            <SelectField
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="late">Late</option>
              <option value="excused">Excused</option>
            </SelectField>
          </div>

          <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Attendance Rate</p>
                <p className="mt-1 font-mono text-2xl font-bold text-primary">
                  {summary.rate}%
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Present</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-500">
                  {summary.present}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Absent</p>
                <p className="mt-1 font-mono text-2xl font-bold text-destructive">
                  {summary.absent}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Late</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-500">
                  {summary.late}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Excused</p>
                <p className="mt-1 font-mono text-2xl font-bold text-foreground">
                  {summary.excused}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Attendance History ({attendanceQuery.data?.meta.total ?? records.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {attendanceQuery.isLoading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading attendance...
                </div>
              ) : records.length === 0 ? (
                <EmptyState
                  icon={CalendarCheck2}
                  title="No attendance records yet"
                  description="Your class attendance history will appear here once teachers record roll call."
                />
              ) : (
                records.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {rec.subject_code} · {rec.subject_name}
                      </p>
                      <p className="text-muted-foreground">
                        <span className="font-mono">{rec.attendance_date}</span> ·{" "}
                        {rec.class_group_name}
                        {rec.notes ? ` — ${rec.notes}` : ""}
                      </p>
                    </div>
                    <Badge
                      variant={
                        rec.status === "present"
                          ? "success"
                          : rec.status === "late"
                            ? "accent"
                            : "outline"
                      }
                      className={cn(
                        rec.status === "absent" &&
                          "border-destructive/40 bg-destructive/12 text-destructive"
                      )}
                    >
                      {rec.status}
                    </Badge>
                  </div>
                ))
              )}
              <PaginationBar
                meta={attendanceQuery.data?.meta}
                onPageChange={setPage}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </PortalShell>
  );
}
