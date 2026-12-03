"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, Clock, Loader2, Printer } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

interface RoleTimetableBundle {
  periods: Array<{
    id: string;
    label: string;
    start_time: string;
    end_time: string;
    is_break: boolean;
  }>;
  entries: Array<{
    id: string;
    class_group_name: string;
    period_id: string;
    day_of_week: number;
    subject_code: string;
    subject_name: string;
    teacher_name: string | null;
    room_label: string | null;
  }>;
  exam_entries: Array<{
    id: string;
    class_group_name: string;
    subject_name: string;
    exam_date: string;
    start_time: string;
    end_time: string;
    hall_name: string | null;
    invigilator_name: string | null;
  }>;
}

const DAYS = [
  { num: 1, label: "Monday" },
  { num: 2, label: "Tuesday" },
  { num: 3, label: "Wednesday" },
  { num: 4, label: "Thursday" },
  { num: 5, label: "Friday" },
];

export default function MyTimetablePage() {
  const { activeMembership } = useAuth();
  const role = activeMembership?.role;
  const todayJs = new Date().getDay(); // 1=Mon..5=Fri

  const query = useQuery<RoleTimetableBundle>({
    queryKey: ["me", "timetable"],
    queryFn: () => apiRequest("/me/timetable"),
    enabled: role === "teacher" || role === "student",
  });

  const data = query.data;
  const entryMap = React.useMemo(() => {
    const m = new Map<string, RoleTimetableBundle["entries"][number]>();
    for (const e of data?.entries || []) {
      m.set(`${e.period_id}:${e.day_of_week}`, e);
    }
    return m;
  }, [data?.entries]);

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              {role === "teacher" ? "Teaching Schedule" : "Class Schedule"}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              My Weekly Timetable
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              View your weekly classes and upcoming exam timetable.
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print Timetable
          </Button>
        </div>

        {query.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading your timetable...
          </div>
        ) : !data || data.periods.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Timetable not published yet"
            description="Your school administrator has not published the bell schedule yet."
          />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Weekly Classes</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-36 px-3 py-3 font-semibold">Period</th>
                        {DAYS.map((d) => (
                          <th
                            key={d.num}
                            className={cn(
                              "px-3 py-3 font-semibold",
                              todayJs === d.num && "bg-primary/10 text-primary"
                            )}
                          >
                            {d.label}
                            {todayJs === d.num && (
                              <span className="ml-1.5 rounded bg-primary px-1.5 py-0.5 text-[9px] text-primary-foreground">
                                TODAY
                              </span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {data.periods.map((p) => (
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
                              {p.label}
                            </td>
                          ) : (
                            DAYS.map((d) => {
                              const cell = entryMap.get(`${p.id}:${d.num}`);
                              return (
                                <td
                                  key={d.num}
                                  className={cn(
                                    "p-2 align-top",
                                    todayJs === d.num && "bg-primary/5"
                                  )}
                                >
                                  {cell ? (
                                    <div className="rounded-xl border border-primary/25 bg-card p-2.5 shadow-xs">
                                      <p className="font-bold text-foreground">
                                        {cell.subject_name}
                                      </p>
                                      <p className="text-[11px] text-muted-foreground">
                                        {role === "teacher"
                                          ? cell.class_group_name
                                          : cell.teacher_name || ""}
                                      </p>
                                      {cell.room_label && (
                                        <Badge variant="outline" className="mt-1 text-[10px]">
                                          {cell.room_label}
                                        </Badge>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-muted-foreground/40">
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {data.exam_entries.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Calendar className="h-4 w-4 text-primary" />
                    Upcoming Exam Timetable
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {data.exam_entries.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 p-3.5 text-xs"
                    >
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {ex.subject_name}
                        </p>
                        <p className="text-muted-foreground">
                          {ex.class_group_name}
                          {ex.hall_name ? ` · ${ex.hall_name}` : ""}
                        </p>
                      </div>
                      <Badge variant="outline" className="font-mono">
                        {ex.exam_date} · {ex.start_time}–{ex.end_time}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </PortalShell>
  );
}
