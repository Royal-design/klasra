"use client";

import * as React from "react";
import { Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface ReportCardSubjectRow {
  subject_code: string;
  subject_name: string;
  assignment_pct: number | null;
  ca_pct: number | null;
  exam_pct: number | null;
  weighted_total: number;
  letter_grade: string;
  remark: string;
}

export interface ReportCardData {
  school_id: string;
  school_name: string;
  school_slug: string;
  school_motto?: string;
  brand_color: string;
  logo_url?: string;
  term_id: string;
  term_name: string;
  academic_year_name: string;
  student_user_id: string;
  student_full_name: string;
  class_group_name: string | null;
  year_level_name: string | null;
  weights: Record<string, number>;
  subjects: ReportCardSubjectRow[];
  overall_average: number;
  overall_grade: string;
  attendance_present: number;
  attendance_absent: number;
  attendance_late: number;
  attendance_excused: number;
  attendance_rate: number;
  affective_ratings: Record<string, number>;
  class_teacher_remark: string | null;
  principal_remark: string | null;
}

export function ReportCardSheet({
  report,
  showPrintButton = true,
}: {
  report: ReportCardData;
  showPrintButton?: boolean;
}) {
  const brand = report.brand_color || "#059669";

  return (
    <div className="space-y-4">
      {showPrintButton && (
        <div className="flex justify-end print:hidden">
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save Official PDF
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-white text-slate-900 shadow-sm print:border-slate-300 print:shadow-none">
        {/* School Banner Header */}
        <div
          className="px-6 py-5 text-white"
          style={{ backgroundColor: brand }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight">
                {report.school_name}
              </h2>
              {report.school_motto && (
                <p className="text-xs italic text-white/85">
                  &ldquo;{report.school_motto}&rdquo;
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase tracking-widest text-white/90">
                Official Term Report Card
              </p>
              <p className="text-xs text-white/80">
                {report.academic_year_name} · {report.term_name}
              </p>
            </div>
          </div>
        </div>

        {/* Student & Summary Strip */}
        <div className="grid gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4 text-xs sm:grid-cols-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Student Name
            </p>
            <p className="mt-0.5 font-bold text-slate-900">
              {report.student_full_name}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Class / Arm
            </p>
            <p className="mt-0.5 font-semibold text-slate-800">
              {[report.year_level_name, report.class_group_name]
                .filter(Boolean)
                .join(" — ") || "—"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Overall Average
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
              {report.overall_average}% ({report.overall_grade})
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Attendance Rate
            </p>
            <p className="mt-0.5 font-mono font-bold text-slate-900">
              {report.attendance_rate}% (P:{report.attendance_present} / A:
              {report.attendance_absent})
            </p>
          </div>
        </div>

        {/* Subject Scores Table */}
        <div className="overflow-x-auto px-6 py-5">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Subject</th>
                <th className="px-2 py-2.5 font-semibold">
                  Assign ({report.weights.assignment ?? 10}%)
                </th>
                <th className="px-2 py-2.5 font-semibold">
                  CA ({report.weights.ca ?? 30}%)
                </th>
                <th className="px-2 py-2.5 font-semibold">
                  Exam ({report.weights.exam ?? 60}%)
                </th>
                <th className="px-2 py-2.5 font-semibold">Total (%)</th>
                <th className="px-2 py-2.5 font-semibold">Grade</th>
                <th className="py-2.5 pl-2 font-semibold">Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.subjects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No published subject scores recorded for this term yet.
                  </td>
                </tr>
              ) : (
                report.subjects.map((sub) => (
                  <tr key={sub.subject_code}>
                    <td className="py-2.5 pr-3">
                      <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                        {sub.subject_code}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {sub.subject_name}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-slate-700">
                      {sub.assignment_pct !== null ? `${sub.assignment_pct}%` : "—"}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-slate-700">
                      {sub.ca_pct !== null ? `${sub.ca_pct}%` : "—"}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-slate-700">
                      {sub.exam_pct !== null ? `${sub.exam_pct}%` : "—"}
                    </td>
                    <td className="px-2 py-2.5 font-mono font-bold text-slate-900">
                      {sub.weighted_total}%
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge variant="outline" className="font-mono text-[11px] border-slate-300 text-slate-900">
                        {sub.letter_grade}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-2 text-slate-600">{sub.remark}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Affective Ratings & Remarks */}
        <div className="grid gap-5 border-t border-slate-200 bg-slate-50/70 px-6 py-5 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Affective &amp; Psychomotor Traits (1–5)
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {Object.entries(report.affective_ratings || {}).map(([trait, val]) => (
                <div
                  key={trait}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                >
                  <span className="text-slate-700">{trait}</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {val}/5
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Class Teacher&apos;s Remark
              </p>
              <p className="mt-1 rounded-lg border border-slate-200 bg-white p-2.5 text-slate-800">
                {report.class_teacher_remark ||
                  "A diligent student with steady academic progress this term."}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Principal&apos;s / Head of School Remark
              </p>
              <p className="mt-1 rounded-lg border border-slate-200 bg-white p-2.5 text-slate-800">
                {report.principal_remark || "Keep up the commendable effort."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
