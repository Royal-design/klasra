"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Loader2,
  Plus,
  Printer,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { ClassGroup, PaginatedResponse, SubjectOffering } from "@/lib/types";
import { cn } from "@/lib/utils";

interface TimetablePeriod {
  id: string;
  label: string;
  start_time: string;
  end_time: string;
  display_order: number;
  is_break: boolean;
}

interface TimetableEntry {
  id: string;
  class_group_id: string;
  class_group_name: string;
  period_id: string;
  period_label: string;
  start_time: string;
  end_time: string;
  day_of_week: number;
  subject_offering_id: string;
  subject_code: string;
  subject_name: string;
  teacher_user_id: string | null;
  teacher_name: string | null;
  room_label: string | null;
}

interface ExamTimetableEntry {
  id: string;
  class_group_id: string;
  class_group_name: string;
  subject_name: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  hall_name: string | null;
  invigilator_name: string | null;
  notes: string | null;
}

const DAYS = [
  { num: 1, label: "Monday" },
  { num: 2, label: "Tuesday" },
  { num: 3, label: "Wednesday" },
  { num: 4, label: "Thursday" },
  { num: 5, label: "Friday" },
];

export default function SchoolTimetablePlannerPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";
  const queryClient = useQueryClient();

  const [tab, setTab] = React.useState<"grid" | "periods" | "exams">("grid");
  const [classGroupId, setClassGroupId] = React.useState("");

  // Slot assign modal
  const [activeSlot, setActiveSlot] = React.useState<{
    day: number;
    dayLabel: string;
    period: TimetablePeriod;
    existing: TimetableEntry | null;
  } | null>(null);
  const [slotOfferingId, setSlotOfferingId] = React.useState("");
  const [slotRoom, setSlotRoom] = React.useState("");

  // Period create form
  const [pLabel, setPLabel] = React.useState("");
  const [pStart, setPStart] = React.useState("08:00");
  const [pEnd, setPEnd] = React.useState("08:45");
  const [pIsBreak, setPIsBreak] = React.useState(false);

  // Exam timetable form
  const [examSubject, setExamSubject] = React.useState("");
  const [examDate, setExamDate] = React.useState("");
  const [examStart, setExamStart] = React.useState("09:00");
  const [examEnd, setExamEnd] = React.useState("11:00");
  const [examHall, setExamHall] = React.useState("");
  const [examInvigilator, setExamInvigilator] = React.useState("");

  const classGroupsQuery = useQuery<PaginatedResponse<ClassGroup>>({
    queryKey: ["school", schoolId, "cg-tt"],
    queryFn: () => apiRequest(`/schools/${schoolId}/class-groups?page_size=100`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });
  const classGroups = classGroupsQuery.data?.items || [];

  React.useEffect(() => {
    if (!classGroupId && classGroups.length > 0) {
      setClassGroupId(classGroups[0].id);
    }
  }, [classGroups, classGroupId]);

  const offeringsQuery = useQuery<PaginatedResponse<SubjectOffering>>({
    queryKey: ["school", schoolId, "offerings-tt", classGroupId],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/subject-offerings?class_group_id=${classGroupId}&page_size=100`
      ),
    enabled: Boolean(schoolId && isSchoolAdmin && classGroupId),
  });
  const offerings = offeringsQuery.data?.items || [];

  const periodsQuery = useQuery<TimetablePeriod[]>({
    queryKey: ["school", schoolId, "tt-periods"],
    queryFn: () => apiRequest(`/schools/${schoolId}/timetable/periods`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });
  const periods = periodsQuery.data || [];

  const entriesQuery = useQuery<TimetableEntry[]>({
    queryKey: ["school", schoolId, "tt-entries", classGroupId],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/timetable/entries?class_group_id=${classGroupId}`
      ),
    enabled: Boolean(schoolId && isSchoolAdmin && classGroupId),
  });
  const entries = entriesQuery.data || [];

  const examsQuery = useQuery<ExamTimetableEntry[]>({
    queryKey: ["school", schoolId, "exam-tt", classGroupId],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/exam-timetable?class_group_id=${classGroupId}`
      ),
    enabled: Boolean(schoolId && isSchoolAdmin && classGroupId),
  });
  const exams = examsQuery.data || [];

  const presetMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/timetable/periods/preset`, {
        method: "POST",
      }),
    onSuccess: () => {
      toast.success("Standard 7-period bell schedule created!");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-periods"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not load preset."
      );
    },
  });

  const createPeriodMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/timetable/periods`, {
        method: "POST",
        body: JSON.stringify({
          label: pLabel.trim(),
          start_time: pStart,
          end_time: pEnd,
          display_order: periods.length + 1,
          is_break: pIsBreak,
        }),
      }),
    onSuccess: () => {
      toast.success("Period added.");
      setPLabel("");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-periods"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not add period."
      );
    },
  });

  const deletePeriodMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/schools/${schoolId}/timetable/periods/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Period removed.");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-periods"] });
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-entries"] });
    },
  });

  const saveSlotMutation = useMutation({
    mutationFn: () => {
      if (!activeSlot) throw new Error("No slot selected");
      return apiRequest(`/schools/${schoolId}/timetable/entries`, {
        method: "PUT",
        body: JSON.stringify({
          class_group_id: classGroupId,
          period_id: activeSlot.period.id,
          day_of_week: activeSlot.day,
          subject_offering_id: slotOfferingId,
          room_label: slotRoom.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Timetable slot saved.");
      setActiveSlot(null);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-entries"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Schedule conflict or invalid slot."
      );
    },
  });

  const clearSlotMutation = useMutation({
    mutationFn: (entryId: string) =>
      apiRequest(`/schools/${schoolId}/timetable/entries/${entryId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Slot cleared.");
      setActiveSlot(null);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "tt-entries"] });
    },
  });

  const createExamMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/exam-timetable`, {
        method: "POST",
        body: JSON.stringify({
          class_group_id: classGroupId,
          subject_name: examSubject.trim(),
          exam_date: examDate,
          start_time: examStart,
          end_time: examEnd,
          hall_name: examHall.trim() || null,
          invigilator_name: examInvigilator.trim() || null,
        }),
      }),
    onSuccess: () => {
      toast.success("Exam schedule entry added.");
      setExamSubject("");
      setExamHall("");
      setExamInvigilator("");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "exam-tt"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not add exam slot."
      );
    },
  });

  const deleteExamMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/schools/${schoolId}/exam-timetable/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Exam slot removed.");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "exam-tt"] });
    },
  });

  const entryMap = React.useMemo(() => {
    const m = new Map<string, TimetableEntry>();
    for (const e of entries) {
      m.set(`${e.period_id}:${e.day_of_week}`, e);
    }
    return m;
  }, [entries]);

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={Calendar}
          title="School Administrator access required"
          description="Only School Administrators can configure bell schedules and class/exam timetables."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Scheduling &amp; Conflict Prevention
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Timetable Planner
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Build conflict-free weekly class timetables with automatic teacher
                &amp; room double-booking detection, plus term exam schedules.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {periods.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={presetMutation.isPending}
                  onClick={() => presetMutation.mutate()}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Load Standard Bell Schedule
                </Button>
              )}
              <Button type="button" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Print Timetable
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 print:hidden">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "grid", label: "Class Timetable Grid" },
                  { id: "periods", label: `Bell Schedule (${periods.length})` },
                  { id: "exams", label: `Exam Timetable (${exams.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer",
                    tab === t.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab !== "periods" && classGroups.length > 0 && (
              <div className="w-56">
                <SelectField
                  value={classGroupId}
                  onChange={(e) => setClassGroupId(e.target.value)}
                  className="h-9 text-xs"
                >
                  {classGroups.map((cg) => (
                    <option key={cg.id} value={cg.id}>
                      {cg.year_level_name ? `${cg.year_level_name} — ` : ""}
                      {cg.name}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
          </div>

          {/* 1. Visual Class Grid */}
          {tab === "grid" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Weekly Class Schedule (Click any slot to assign or edit)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {periods.length === 0 ? (
                  <EmptyState
                    icon={Clock}
                    title="No bell schedule periods yet"
                    description="Click 'Load Standard Bell Schedule' above or add custom periods in the Bell Schedule tab."
                  />
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full min-w-[720px] text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="w-36 px-3 py-3 font-semibold">Period</th>
                          {DAYS.map((d) => (
                            <th key={d.num} className="px-3 py-3 font-semibold">
                              {d.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {periods.map((p) => (
                          <tr
                            key={p.id}
                            className={p.is_break ? "bg-amber-500/5" : ""}
                          >
                            <td className="px-3 py-3 align-top">
                              <p className="font-bold text-foreground">{p.label}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {p.start_time}–{p.end_time}
                              </p>
                            </td>
                            {p.is_break ? (
                              <td
                                colSpan={DAYS.length}
                                className="px-3 py-3 text-center font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300"
                              >
                                {p.label} ({p.start_time}–{p.end_time})
                              </td>
                            ) : (
                              DAYS.map((d) => {
                                const cell = entryMap.get(`${p.id}:${d.num}`) || null;
                                return (
                                  <td key={d.num} className="p-1.5 align-top">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSlot({
                                          day: d.num,
                                          dayLabel: d.label,
                                          period: p,
                                          existing: cell,
                                        });
                                        setSlotOfferingId(
                                          cell?.subject_offering_id ||
                                            offerings[0]?.id ||
                                            ""
                                        );
                                        setSlotRoom(cell?.room_label || "");
                                      }}
                                      className={cn(
                                        "min-h-[64px] w-full rounded-xl border p-2 text-left transition cursor-pointer",
                                        cell
                                          ? "border-primary/30 bg-primary/8 hover:border-primary"
                                          : "border-dashed border-border bg-background/60 text-muted-foreground hover:border-primary/50 hover:bg-muted/30"
                                      )}
                                    >
                                      {cell ? (
                                        <div className="space-y-0.5">
                                          <p className="font-bold text-foreground leading-tight">
                                            {cell.subject_name}
                                          </p>
                                          {cell.teacher_name && (
                                            <p className="truncate text-[11px] text-muted-foreground">
                                              {cell.teacher_name}
                                            </p>
                                          )}
                                          {cell.room_label && (
                                            <Badge variant="outline" className="mt-1 text-[10px]">
                                              {cell.room_label}
                                            </Badge>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-[11px] opacity-60">
                                          + Assign
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                );
                              })
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* 2. Bell Schedule Manager */}
          {tab === "periods" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="text-base">Add Period / Break</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      createPeriodMutation.mutate();
                    }}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <Label>Label</Label>
                      <Input
                        required
                        placeholder="e.g. Period 1 or Lunch Break"
                        value={pLabel}
                        onChange={(e) => setPLabel(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Start Time</Label>
                        <Input
                          type="time"
                          required
                          value={pStart}
                          onChange={(e) => setPStart(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>End Time</Label>
                        <Input
                          type="time"
                          required
                          value={pEnd}
                          onChange={(e) => setPEnd(e.target.value)}
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pIsBreak}
                        onChange={(e) => setPIsBreak(e.target.checked)}
                        className="accent-primary"
                      />
                      Mark as Break / Assembly (non-teaching slot)
                    </label>
                    <Button type="submit" disabled={createPeriodMutation.isPending}>
                      <Plus className="h-4 w-4" />
                      Add Period
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="text-base">
                    Configured Bell Schedule ({periods.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {periods.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-muted/25 px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-foreground">
                          {p.label}
                        </span>
                        <span className="ml-2 font-mono text-xs text-muted-foreground">
                          {p.start_time} – {p.end_time}
                        </span>
                        {p.is_break && (
                          <Badge variant="accent" className="ml-2 text-[10px]">
                            Break
                          </Badge>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => deletePeriodMutation.mutate(p.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {/* 3. Exam Timetable */}
          {tab === "exams" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-5 print:hidden">
                <CardHeader>
                  <CardTitle className="text-base">Add Exam Paper Slot</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!examDate) {
                        toast.error("Select an exam date.");
                        return;
                      }
                      createExamMutation.mutate();
                    }}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <Label>Subject</Label>
                      <Input
                        required
                        placeholder="e.g. Mathematics Paper 1"
                        value={examSubject}
                        onChange={(e) => setExamSubject(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Exam Date</Label>
                      <DatePicker
                        value={examDate}
                        onChange={setExamDate}
                        placeholder="Select date"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Start</Label>
                        <Input
                          type="time"
                          value={examStart}
                          onChange={(e) => setExamStart(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>End</Label>
                        <Input
                          type="time"
                          value={examEnd}
                          onChange={(e) => setExamEnd(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Hall / Room</Label>
                        <Input
                          placeholder="e.g. Main Hall A"
                          value={examHall}
                          onChange={(e) => setExamHall(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Invigilator</Label>
                        <Input
                          placeholder="e.g. Mr. Adeyemi"
                          value={examInvigilator}
                          onChange={(e) => setExamInvigilator(e.target.value)}
                        />
                      </div>
                    </div>
                    <Button type="submit" disabled={createExamMutation.isPending}>
                      <Plus className="h-4 w-4" />
                      Add to Exam Timetable
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="text-base">
                    Scheduled Exams ({exams.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {exams.length === 0 ? (
                    <EmptyState
                      icon={Calendar}
                      title="No exam slots scheduled yet"
                      description="Add exam dates, halls, and invigilators on the left."
                    />
                  ) : (
                    exams.map((ex) => (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/25 p-3.5 text-xs"
                      >
                        <div>
                          <p className="text-sm font-bold text-foreground">
                            {ex.subject_name}
                          </p>
                          <p className="mt-0.5 font-mono text-muted-foreground">
                            {ex.exam_date} · {ex.start_time}–{ex.end_time}
                            {ex.hall_name ? ` · ${ex.hall_name}` : ""}
                            {ex.invigilator_name
                              ? ` · Invigilator: ${ex.invigilator_name}`
                              : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="print:hidden"
                          onClick={() => deleteExamMutation.mutate(ex.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Assign Slot Dialog */}
          <Dialog
            open={activeSlot !== null}
            onOpenChange={(open) => {
              if (!open) setActiveSlot(null);
            }}
          >
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {activeSlot?.dayLabel} · {activeSlot?.period.label} (
                  {activeSlot?.period.start_time}–{activeSlot?.period.end_time})
                </DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveSlotMutation.mutate();
                }}
                className="space-y-4 pt-2"
              >
                <div className="space-y-1.5">
                  <Label>Subject Offering</Label>
                  <SelectField
                    value={slotOfferingId}
                    onChange={(e) => setSlotOfferingId(e.target.value)}
                    required
                  >
                    {offerings.length === 0 ? (
                      <option value="">No subject offerings for this class</option>
                    ) : (
                      offerings.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.subject_code} · {o.subject_name}
                        </option>
                      ))
                    )}
                  </SelectField>
                </div>
                <div className="space-y-1.5">
                  <Label>Room / Lab (optional — conflict checked)</Label>
                  <Input
                    placeholder="e.g. Room 12 or Physics Lab"
                    value={slotRoom}
                    onChange={(e) => setSlotRoom(e.target.value)}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  {activeSlot?.existing ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        clearSlotMutation.mutate(activeSlot.existing!.id)
                      }
                    >
                      Clear Slot
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button
                    type="submit"
                    disabled={!slotOfferingId || saveSlotMutation.isPending}
                  >
                    {saveSlotMutation.isPending && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Save Slot
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </PortalShell>
  );
}
