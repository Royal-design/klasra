"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarCheck2,
  CheckCheck,
  Loader2,
  QrCode,
  Save,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  AttendanceRecord,
  AttendanceStatus,
  OfferingStudent,
  PaginatedResponse,
  SubjectOffering,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_PILLS: Array<{
  key: AttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
}> = [
  {
    key: "present",
    short: "P",
    label: "Present",
    activeClass: "border-emerald-500 bg-emerald-500 text-white",
  },
  {
    key: "absent",
    short: "A",
    label: "Absent",
    activeClass: "border-destructive bg-destructive text-destructive-foreground",
  },
  {
    key: "late",
    short: "L",
    label: "Late",
    activeClass: "border-amber-500 bg-amber-500 text-white",
  },
  {
    key: "excused",
    short: "E",
    label: "Excused",
    activeClass: "border-sky-500 bg-sky-500 text-white",
  },
];

export default function TeacherAttendancePage() {
  const { activeMembership } = useAuth();
  const isTeacher = activeMembership?.role === "teacher";
  const queryClient = useQueryClient();

  const [selectedOfferingId, setSelectedOfferingId] = React.useState("");
  const [attendanceDate, setAttendanceDate] = React.useState(
    new Date().toISOString().slice(0, 10)
  );
  const [entries, setEntries] = React.useState<
    Record<string, { status: AttendanceStatus; notes: string }>
  >({});
  const [qrScanInput, setQrScanInput] = React.useState("");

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

  const rosterQuery = useQuery<PaginatedResponse<OfferingStudent>>({
    queryKey: ["offering", selectedOfferingId, "students"],
    queryFn: () =>
      apiRequest(`/offerings/${selectedOfferingId}/students?page_size=100`),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const dayRecordsQuery = useQuery<PaginatedResponse<AttendanceRecord>>({
    queryKey: ["offering", selectedOfferingId, "attendance", attendanceDate],
    queryFn: () =>
      apiRequest(
        `/offerings/${selectedOfferingId}/attendance?attendance_date=${attendanceDate}&page_size=100`
      ),
    enabled: Boolean(isTeacher && selectedOfferingId && attendanceDate),
  });

  const [historyPage, setHistoryPage] = React.useState(1);

  React.useEffect(() => {
    setHistoryPage(1);
  }, [selectedOfferingId]);

  const historyQuery = useQuery<PaginatedResponse<AttendanceRecord>>({
    queryKey: ["offering", selectedOfferingId, "attendance", "history", historyPage],
    queryFn: () =>
      apiRequest(
        `/offerings/${selectedOfferingId}/attendance?page=${historyPage}&page_size=25`
      ),
    enabled: Boolean(isTeacher && selectedOfferingId),
  });

  const students = rosterQuery.data?.items || [];
  const dayRecords = dayRecordsQuery.data?.items || [];
  const history = historyQuery.data?.items || [];

  // Hydrate roll-call entries from saved day records or default to "present"
  React.useEffect(() => {
    const byStudent = new Map<string, AttendanceRecord>();
    for (const r of dayRecords) {
      byStudent.set(r.student_user_id, r);
    }
    const next: Record<string, { status: AttendanceStatus; notes: string }> = {};
    for (const s of students) {
      const existing = byStudent.get(s.user_id);
      next[s.user_id] = {
        status: (existing?.status as AttendanceStatus) || "present",
        notes: existing?.notes || "",
      };
    }
    setEntries(next);
  }, [students, dayRecords]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const payloadEntries = students.map((s) => ({
        student_user_id: s.user_id,
        status: entries[s.user_id]?.status || "present",
        notes: entries[s.user_id]?.notes?.trim() || null,
      }));
      return apiRequest<AttendanceRecord[]>(
        `/offerings/${selectedOfferingId}/attendance`,
        {
          method: "PUT",
          body: JSON.stringify({
            attendance_date: attendanceDate,
            entries: payloadEntries,
          }),
        }
      );
    },
    onSuccess: () => {
      toast.success(`Attendance saved for ${attendanceDate}.`);
      queryClient.invalidateQueries({
        queryKey: ["offering", selectedOfferingId, "attendance"],
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save attendance."
      );
    },
  });

  const counts = React.useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const s of students) {
      const st = entries[s.user_id]?.status || "present";
      c[st] += 1;
    }
    return c;
  }, [students, entries]);

  const markAllPresent = () => {
    setEntries((prev) => {
      const next = { ...prev };
      for (const s of students) {
        next[s.user_id] = {
          status: "present",
          notes: prev[s.user_id]?.notes || "",
        };
      }
      return next;
    });
  };

  return (
    <PortalShell>
      {!isTeacher ? (
        <EmptyState
          icon={CalendarCheck2}
          title="Teacher access required"
          description="Sign in with an active Teacher membership to record class attendance."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Daily Roll Call
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Attendance Roll Call
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                One-tap Present, Absent, Late, or Excused tracking with full staff
                attribution and audit history.
              </p>
            </div>

            {offerings.length > 0 && (
              <div className="flex w-full flex-wrap gap-3 sm:w-auto">
                <div className="w-full sm:w-64">
                  <Label htmlFor="att-offering" className="mb-1 block text-xs">
                    Subject Offering
                  </Label>
                  <SelectField
                    id="att-offering"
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
                <div className="w-full sm:w-44">
                  <Label htmlFor="att-date" className="mb-1 block text-xs">
                    Date
                  </Label>
                  <DatePicker
                    id="att-date"
                    required
                    value={attendanceDate}
                    onChange={setAttendanceDate}
                  />
                </div>
              </div>
            )}
          </div>

          {offerings.length === 0 ? (
            <EmptyState
              icon={CalendarCheck2}
              title="No offerings assigned yet"
              description="Ask your school administrator to assign you to a subject offering first."
            />
          ) : (
            <>
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Roll Call — {attendanceDate}
                    </CardTitle>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Marking a student Absent automatically notifies approved parents by email.
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                      <Badge variant="success" className="font-mono">
                        P: {counts.present}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="border-destructive/40 bg-destructive/12 font-mono text-destructive"
                      >
                        A: {counts.absent}
                      </Badge>
                      <Badge variant="accent" className="font-mono">
                        L: {counts.late}
                      </Badge>
                      <Badge variant="outline" className="font-mono">
                        E: {counts.excused}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={students.length === 0}
                      onClick={markAllPresent}
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark All Present
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={students.length === 0 || saveMutation.isPending}
                      onClick={() => saveMutation.mutate()}
                    >
                      {saveMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save Attendance
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {students.length > 0 && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const raw = qrScanInput.trim();
                        if (!raw) return;
                        const matchUrl = raw.match(
                          /verify-id\/([0-9a-f-]{36})/i
                        );
                        let matchedStudent = students.find(
                          (s) =>
                            s.full_name.toLowerCase() === raw.toLowerCase() ||
                            s.email.toLowerCase() === raw.toLowerCase() ||
                            s.user_id.toLowerCase() === raw.toLowerCase()
                        );
                        if (!matchedStudent && matchUrl) {
                          try {
                            const verified = await apiRequest<{
                              valid: boolean;
                              full_name: string;
                            }>(`/public/verify-id/${matchUrl[1]}`);
                            if (verified.valid) {
                              matchedStudent = students.find(
                                (s) =>
                                  s.full_name.toLowerCase() ===
                                  verified.full_name.toLowerCase()
                              );
                            }
                          } catch {
                            // Ignore lookup error
                          }
                        }
                        if (!matchedStudent) {
                          toast.error(
                            "Scanned ID does not match an enrolled student in this class."
                          );
                          return;
                        }
                        setEntries((prev) => ({
                          ...prev,
                          [matchedStudent!.user_id]: {
                            status: "present",
                            notes:
                              prev[matchedStudent!.user_id]?.notes ||
                              "QR Check-In",
                          },
                        }));
                        toast.success(
                          `Checked in ${matchedStudent.full_name} as Present.`
                        );
                        setQrScanInput("");
                      }}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 p-2.5"
                    >
                      <QrCode className="h-4 w-4 shrink-0 text-primary" />
                      <Input
                        value={qrScanInput}
                        onChange={(e) => setQrScanInput(e.target.value)}
                        placeholder="Scan student ID QR code or type name/email & press Enter to check in..."
                        className="h-8 flex-1 min-w-[200px] text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline" className="h-8">
                        Check In
                      </Button>
                    </form>
                  )}
                  {rosterQuery.isLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading enrolled students...
                    </div>
                  ) : students.length === 0 ? (
                    <EmptyState
                      icon={Users}
                      title="No students enrolled in this class yet"
                      description="Once your school admin enrolls students into this class group, they will appear here for roll call."
                    />
                  ) : (
                    students.map((s) => {
                      const entry = entries[s.user_id] || {
                        status: "present" as AttendanceStatus,
                        notes: "",
                      };
                      return (
                        <div
                          key={s.user_id}
                          className="flex flex-col gap-3 rounded-xl border border-border bg-muted/35 px-4 py-3 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {s.full_name}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {s.email}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex gap-1">
                              {STATUS_PILLS.map((pill) => {
                                const active = entry.status === pill.key;
                                return (
                                  <button
                                    key={pill.key}
                                    type="button"
                                    title={pill.label}
                                    onClick={() =>
                                      setEntries((prev) => ({
                                        ...prev,
                                        [s.user_id]: {
                                          ...entry,
                                          status: pill.key,
                                        },
                                      }))
                                    }
                                    className={cn(
                                      "flex h-8 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold transition-colors cursor-pointer",
                                      active
                                        ? pill.activeClass
                                        : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"
                                    )}
                                  >
                                    {pill.short}
                                  </button>
                                );
                              })}
                            </div>
                            <Input
                              placeholder="Optional note..."
                              value={entry.notes}
                              onChange={(e) =>
                                setEntries((prev) => ({
                                  ...prev,
                                  [s.user_id]: {
                                    ...entry,
                                    notes: e.target.value,
                                  },
                                }))
                              }
                              className="h-8 w-full text-xs sm:w-44"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>

              {/* Recent Attendance Log */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Recent Attendance History ({history.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {history.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No attendance has been recorded for this offering yet.
                    </p>
                  ) : (
                    history.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">
                            {rec.student_full_name}
                          </span>{" "}
                          <span className="font-mono text-muted-foreground">
                            · {rec.attendance_date}
                          </span>
                          {rec.notes && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {rec.notes}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">
                            By {rec.updated_by_full_name || rec.recorded_by_full_name || "Staff"}
                          </span>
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
                      </div>
                    ))
                  )}
                  <PaginationBar
                    meta={historyQuery.data?.meta}
                    onPageChange={setHistoryPage}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}
    </PortalShell>
  );
}
