"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { PortalShell } from "@/components/layout/portal-shell";
import {
  ReportCardSheet,
  type ReportCardData,
} from "@/components/report-cards/report-card-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { ClassGroup, PaginatedResponse, Term } from "@/lib/types";

interface BroadsheetResponse {
  term_id: string;
  term_name: string;
  class_group_id: string;
  class_group_name: string;
  subject_columns: Array<{ code: string; name: string }>;
  rows: Array<{
    student_user_id: string;
    student_full_name: string;
    subject_scores: Record<string, number>;
    overall_average: number;
    overall_grade: string;
    rank: number;
    attendance_rate: number;
  }>;
}

const DEFAULT_TRAITS = [
  "Punctuality",
  "Neatness",
  "Conduct",
  "Participation",
  "Teamwork",
];

export default function SchoolReportCardsPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";
  const queryClient = useQueryClient();

  const [termId, setTermId] = React.useState("");
  const [classGroupId, setClassGroupId] = React.useState("");
  const [activeStudentId, setActiveStudentId] = React.useState<string | null>(
    null
  );
  const [teacherRemark, setTeacherRemark] = React.useState("");
  const [principalRemark, setPrincipalRemark] = React.useState("");
  const [ratings, setRatings] = React.useState<Record<string, number>>({
    Punctuality: 5,
    Neatness: 5,
    Conduct: 5,
    Participation: 4,
    Teamwork: 5,
  });

  const termsQuery = useQuery<PaginatedResponse<Term>>({
    queryKey: ["school", schoolId, "terms-rc"],
    queryFn: () => apiRequest(`/schools/${schoolId}/terms?page_size=100`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  const classGroupsQuery = useQuery<PaginatedResponse<ClassGroup>>({
    queryKey: ["school", schoolId, "cg-rc"],
    queryFn: () => apiRequest(`/schools/${schoolId}/class-groups?page_size=100`),
    enabled: Boolean(schoolId && isSchoolAdmin),
  });

  const terms = termsQuery.data?.items || [];
  const classGroups = classGroupsQuery.data?.items || [];

  React.useEffect(() => {
    if (!termId && terms.length > 0) setTermId(terms[0].id);
  }, [terms, termId]);

  React.useEffect(() => {
    if (!classGroupId && classGroups.length > 0)
      setClassGroupId(classGroups[0].id);
  }, [classGroups, classGroupId]);

  const broadsheetQuery = useQuery<BroadsheetResponse>({
    queryKey: ["school", schoolId, "broadsheet", termId, classGroupId],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/terms/${termId}/broadsheet?class_group_id=${classGroupId}`
      ),
    enabled: Boolean(schoolId && isSchoolAdmin && termId && classGroupId),
  });

  const reportQuery = useQuery<ReportCardData>({
    queryKey: ["school", schoolId, "report-card", termId, activeStudentId],
    queryFn: () =>
      apiRequest(
        `/schools/${schoolId}/terms/${termId}/report-cards/${activeStudentId}`
      ),
    enabled: Boolean(schoolId && termId && activeStudentId),
  });

  React.useEffect(() => {
    const r = reportQuery.data;
    if (!r) return;
    setTeacherRemark(r.class_teacher_remark || "");
    setPrincipalRemark(r.principal_remark || "");
    setRatings({
      Punctuality: r.affective_ratings?.Punctuality ?? 5,
      Neatness: r.affective_ratings?.Neatness ?? 5,
      Conduct: r.affective_ratings?.Conduct ?? 5,
      Participation: r.affective_ratings?.Participation ?? 4,
      Teamwork: r.affective_ratings?.Teamwork ?? 5,
    });
  }, [reportQuery.data]);

  const saveRemarksMutation = useMutation({
    mutationFn: () =>
      apiRequest<ReportCardData>(
        `/schools/${schoolId}/terms/${termId}/report-cards/${activeStudentId}/remarks`,
        {
          method: "PUT",
          body: JSON.stringify({
            class_teacher_remark: teacherRemark.trim() || null,
            principal_remark: principalRemark.trim() || null,
            affective_ratings: ratings,
          }),
        }
      ),
    onSuccess: () => {
      toast.success("Report card remarks & traits saved.");
      queryClient.invalidateQueries({
        queryKey: ["school", schoolId, "report-card", termId, activeStudentId],
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not save remarks."
      );
    },
  });

  const exportBroadsheetCsv = () => {
    const b = broadsheetQuery.data;
    if (!b || b.rows.length === 0) return;
    const headers = [
      "Rank",
      "Student",
      ...b.subject_columns.map((c) => c.code),
      "Overall Average (%)",
      "Grade",
      "Attendance (%)",
    ];
    const csvRows = b.rows.map((r) => [
      r.rank,
      `"${r.student_full_name.replace(/"/g, '""')}"`,
      ...b.subject_columns.map((c) => r.subject_scores[c.code] ?? ""),
      r.overall_average,
      r.overall_grade,
      r.attendance_rate,
    ]);
    const csv = [headers.join(","), ...csvRows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${b.class_group_name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-broadsheet.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const broadsheet = broadsheetQuery.data;

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="School Administrator access required"
          description="Only School Administrators can view class broadsheets and issue official term report cards."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Term Results &amp; Broadsheets
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
                Report Cards &amp; Class Broadsheet
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Automatically computed from published assignments, CA tests, exams,
                and attendance. Click any student to view, edit remarks, or print PDF.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!broadsheet || broadsheet.rows.length === 0}
              onClick={exportBroadsheetCsv}
            >
              <Download className="h-4 w-4" />
              Export Broadsheet CSV
            </Button>
          </div>

          <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 print:hidden">
            <div className="space-y-1">
              <Label htmlFor="rc-term" className="text-xs">
                Academic Term
              </Label>
              <SelectField
                id="rc-term"
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
              >
                {terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rc-cg" className="text-xs">
                Class / Arm
              </Label>
              <SelectField
                id="rc-cg"
                value={classGroupId}
                onChange={(e) => setClassGroupId(e.target.value)}
              >
                {classGroups.map((cg) => (
                  <option key={cg.id} value={cg.id}>
                    {cg.year_level_name ? `${cg.year_level_name} — ` : ""}
                    {cg.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Class Broadsheet {broadsheet ? `— ${broadsheet.class_group_name}` : ""}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {broadsheetQuery.isLoading ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Computing class broadsheet...
                </div>
              ) : !broadsheet || broadsheet.rows.length === 0 ? (
                <EmptyState
                  icon={FileSpreadsheet}
                  title="No active students in this class arm"
                  description="Enroll students in this class group and publish grades to populate the broadsheet."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-3 font-semibold">Rank</th>
                        <th className="px-3 py-3 font-semibold">Student</th>
                        {broadsheet.subject_columns.map((c) => (
                          <th key={c.code} className="px-2.5 py-3 font-mono font-semibold">
                            {c.code}
                          </th>
                        ))}
                        <th className="px-3 py-3 font-semibold">Avg %</th>
                        <th className="px-3 py-3 font-semibold">Grade</th>
                        <th className="px-3 py-3 font-semibold">Attend %</th>
                        <th className="px-3 py-3 text-right font-semibold">
                          Report Card
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {broadsheet.rows.map((row) => (
                        <tr
                          key={row.student_user_id}
                          onClick={() => setActiveStudentId(row.student_user_id)}
                          className="cursor-pointer transition hover:bg-muted/35"
                        >
                          <td className="px-3 py-3 font-mono font-bold text-primary">
                            #{row.rank}
                          </td>
                          <td className="px-3 py-3 font-semibold text-foreground">
                            {row.student_full_name}
                          </td>
                          {broadsheet.subject_columns.map((c) => (
                            <td key={c.code} className="px-2.5 py-3 font-mono text-muted-foreground">
                              {row.subject_scores[c.code] ?? "—"}
                            </td>
                          ))}
                          <td className="px-3 py-3 font-mono font-bold text-foreground">
                            {row.overall_average}%
                          </td>
                          <td className="px-3 py-3">
                            <Badge variant="outline" className="font-mono">
                              {row.overall_grade}
                            </Badge>
                          </td>
                          <td className="px-3 py-3 font-mono text-muted-foreground">
                            {row.attendance_rate}%
                          </td>
                          <td className="px-3 py-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveStudentId(row.student_user_id);
                              }}
                            >
                              Open PDF
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Individual Report Card + Remarks Editor Modal */}
          <Dialog
            open={activeStudentId !== null}
            onOpenChange={(open) => {
              if (!open) setActiveStudentId(null);
            }}
          >
            <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
              <DialogHeader className="print:hidden">
                <DialogTitle>Official Term Report Card</DialogTitle>
              </DialogHeader>
              {reportQuery.isLoading || !reportQuery.data ? (
                <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading report card...
                </div>
              ) : (
                <div className="space-y-6">
                  <ReportCardSheet report={reportQuery.data} />

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveRemarksMutation.mutate();
                    }}
                    className="space-y-4 rounded-2xl border border-border bg-muted/30 p-4 print:hidden"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                      Edit Affective Traits &amp; Remarks
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {DEFAULT_TRAITS.map((trait) => (
                        <div key={trait} className="space-y-1">
                          <Label className="text-[11px]">{trait} (1–5)</Label>
                          <Input
                            type="number"
                            min={1}
                            max={5}
                            value={ratings[trait] ?? 5}
                            onChange={(e) =>
                              setRatings((prev) => ({
                                ...prev,
                                [trait]: Number(e.target.value) || 5,
                              }))
                            }
                            className="h-8 font-mono text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Class Teacher Remark</Label>
                        <Input
                          value={teacherRemark}
                          onChange={(e) => setTeacherRemark(e.target.value)}
                          placeholder="e.g. Excellent participation in class."
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Principal Remark</Label>
                        <Input
                          value={principalRemark}
                          onChange={(e) => setPrincipalRemark(e.target.value)}
                          placeholder="e.g. Promoted with distinction."
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={saveRemarksMutation.isPending}
                    >
                      {saveRemarksMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save Remarks &amp; Traits
                    </Button>
                  </form>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>
      )}
    </PortalShell>
  );
}
