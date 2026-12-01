"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { PortalShell } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SelectField } from "@/components/ui/select-field";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type {
  BulkStaffInviteResponse,
  BulkStudentRegistrationApproveResponse,
  ClassGroup,
  ImportCommitResponse,
  ImportValidationResponse,
  PaginatedResponse,
  RegistrationCodeResponse,
  SchoolUser,
  StaffInvitation,
  StudentRegistrationRequest,
  SubjectOffering,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { extractFieldErrors } from "@/lib/validation";

type TabKey = "directory" | "staff-invites" | "registrations" | "imports";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required."),
  email: z.string().trim().email("Enter a valid email address."),
  role: z.enum(["teacher", "student", "school_admin"]),
});

function downloadSampleCsv() {
  const sample = [
    "email,full_name,role,class_group_name,effective_from",
    "student1@school.edu,Amara Okafor,student,SS2 Science,2026-09-01",
    "teacher1@school.edu,Mr. Chidi Eze,teacher,,",
  ].join("\n");
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "klasra-roster-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function downloadStaffInviteSampleCsv() {
  const sample = [
    "full_name,email,role",
    "Mr. Chidi Eze,chidi@school.edu,teacher",
    "Mrs. Ada Obi,ada@school.edu,teacher",
    "Dr. Tunde Bello,tunde@school.edu,school_admin",
  ].join("\n");
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "klasra-staff-invite-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function parseCsvRow(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export default function SchoolUsersPage() {
  const { activeMembership } = useAuth();
  const schoolId = activeMembership?.school_id;
  const isSchoolAdmin = activeMembership?.role === "school_admin";
  const queryClient = useQueryClient();

  const [tab, setTab] = React.useState<TabKey>("directory");
  const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [suspendTarget, setSuspendTarget] = React.useState<SchoolUser | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<SchoolUser | null>(null);
  const [rejectTarget, setRejectTarget] = React.useState<StudentRegistrationRequest | null>(null);

  // Create user form (passwordless — emails 24h password setup link)
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<"teacher" | "student" | "school_admin">("teacher");
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  // Staff invite form
  const [inviteMode, setInviteMode] = React.useState<"single" | "bulk">("single");
  const [inviteName, setInviteName] = React.useState("");
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"teacher" | "school_admin">("teacher");
  const [inviteOfferingIds, setInviteOfferingIds] = React.useState<string[]>([]);
  const [inviteOfferingSearch, setInviteOfferingSearch] = React.useState("");
  const [invitesPage, setInvitesPage] = React.useState(1);
  const [regsPage, setRegsPage] = React.useState(1);
  const [bulkStaffFile, setBulkStaffFile] = React.useState<File | null>(null);
  const [bulkStaffItems, setBulkStaffItems] = React.useState<
    Array<{ email: string; full_name: string; role: "teacher" | "school_admin" }>
  >([]);
  const [bulkStaffRole, setBulkStaffRole] = React.useState<"teacher" | "school_admin">("teacher");
  const [bulkSkipped, setBulkSkipped] = React.useState<Array<{ email: string; reason: string }>>([]);

  // Cohort code state
  const [codeLabel, setCodeLabel] = React.useState("2026 Intake");
  const [codeClassGroupId, setCodeClassGroupId] = React.useState("");
  const [generatedCode, setGeneratedCode] = React.useState<RegistrationCodeResponse | null>(null);

  // Registration approval & bulk enroll state
  const [rowClassOverrides, setRowClassOverrides] = React.useState<Record<string, string>>({});
  const [selectedReqIds, setSelectedReqIds] = React.useState<string[]>([]);
  const [bulkClassGroupId, setBulkClassGroupId] = React.useState("");

  // Import state
  const [importFile, setImportFile] = React.useState<File | null>(null);
  const [validationResult, setValidationResult] =
    React.useState<ImportValidationResponse | null>(null);

  const enabled = Boolean(schoolId && isSchoolAdmin);

  const usersQuery = useQuery<PaginatedResponse<SchoolUser>>({
    queryKey: ["school", schoolId, "users", page, q, roleFilter, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), page_size: "15" });
      if (q.trim()) params.set("q", q.trim());
      if (roleFilter) params.set("role", roleFilter);
      if (statusFilter) params.set("status", statusFilter);
      return apiRequest(`/schools/${schoolId}/users?${params.toString()}`);
    },
    enabled: enabled && tab === "directory",
  });

  const staffInvitesQuery = useQuery<PaginatedResponse<StaffInvitation>>({
    queryKey: ["school", schoolId, "staff-invitations", invitesPage],
    queryFn: () =>
      apiRequest(`/schools/${schoolId}/staff-invitations?page=${invitesPage}&page_size=15`),
    enabled: enabled && tab === "staff-invites",
  });

  const activeOfferingsQuery = useQuery<PaginatedResponse<SubjectOffering>>({
    queryKey: ["school", schoolId, "subject-offerings", "active"],
    queryFn: () =>
      apiRequest(`/schools/${schoolId}/subject-offerings?status=active&page_size=100`),
    enabled: enabled && tab === "staff-invites",
  });
  const activeOfferings = activeOfferingsQuery.data?.items || [];

  const registrationsQuery = useQuery<PaginatedResponse<StudentRegistrationRequest>>({
    queryKey: ["school", schoolId, "registrations", regsPage],
    queryFn: () =>
      apiRequest(`/schools/${schoolId}/registrations/students?page=${regsPage}&page_size=15`),
    enabled: enabled && tab === "registrations",
  });

  const classGroupsQuery = useQuery<PaginatedResponse<ClassGroup>>({
    queryKey: ["school", schoolId, "class-groups"],
    queryFn: () => apiRequest(`/schools/${schoolId}/class-groups?page_size=100`),
    enabled: enabled && tab === "registrations",
  });

  const classGroups = classGroupsQuery.data?.items || [];
  const formatClassLabel = (c: ClassGroup) =>
    c.year_level_name ? `${c.year_level_name} — ${c.name}` : c.name;

  const createUserMutation = useMutation({
    mutationFn: (payload: z.infer<typeof createUserSchema>) =>
      apiRequest(`/schools/${schoolId}/users`, {
        method: "POST",
        body: JSON.stringify({
          full_name: payload.fullName,
          email: payload.email,
          role: payload.role,
        }),
      }),
    onSuccess: (_data, vars) => {
      toast.success(
        `Account created for ${vars.fullName}. Password setup link sent to ${vars.email}.`
      );
      setFullName("");
      setEmail("");
      setFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not create user.");
    },
  });

  const updateMembershipMutation = useMutation({
    mutationFn: ({
      membershipId,
      status,
      role,
    }: {
      membershipId: string;
      status?: string;
      role?: string;
    }) =>
      apiRequest(`/schools/${schoolId}/memberships/${membershipId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...(status ? { status } : {}),
          ...(role ? { role } : {}),
        }),
      }),
    onSuccess: () => {
      toast.success("Membership updated.");
      setSuspendTarget(null);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not update membership.");
    },
  });

  const deleteMembershipMutation = useMutation({
    mutationFn: (membershipId: string) =>
      apiRequest(`/schools/${schoolId}/memberships/${membershipId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Member deleted permanently.");
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "users"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not delete member."
      );
      setDeleteTarget(null);
    },
  });

  const sendStaffInviteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/schools/${schoolId}/staff-invitations`, {
        method: "POST",
        body: JSON.stringify({
          full_name: inviteName,
          email: inviteEmail,
          role: inviteRole,
          subject_offering_ids:
            inviteRole === "teacher" ? inviteOfferingIds : [],
        }),
      }),
    onSuccess: () => {
      toast.success("Staff invitation sent by email.");
      setInviteName("");
      setInviteEmail("");
      setInviteOfferingIds([]);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "staff-invitations"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not send invite.");
    },
  });

  const bulkStaffInviteMutation = useMutation({
    mutationFn: (
      items: Array<{ email: string; full_name: string; role: "teacher" | "school_admin" }>
    ) =>
      apiRequest<BulkStaffInviteResponse>(
        `/schools/${schoolId}/staff-invitations/bulk`,
        {
          method: "POST",
          body: JSON.stringify({ items }),
        }
      ),
    onSuccess: (res) => {
      toast.success(
        `Sent ${res.created_count} staff invitation${res.created_count === 1 ? "" : "s"}${
          res.skipped_count > 0 ? ` (${res.skipped_count} skipped)` : ""
        }.`
      );
      setBulkSkipped(res.skipped);
      if (res.created_count > 0) {
        setBulkStaffFile(null);
        setBulkStaffItems([]);
      }
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "staff-invitations"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Bulk staff invite failed."
      );
    },
  });

  const resendStaffInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      apiRequest(`/schools/${schoolId}/staff-invitations/${invitationId}/resend`, {
        method: "POST",
      }),
    onSuccess: () => {
      toast.success("Fresh invitation link resent.");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "staff-invitations"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not resend invite.");
    },
  });

  const revokeStaffInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      apiRequest(`/schools/${schoolId}/staff-invitations/${invitationId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      toast.success("Staff invitation revoked.");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "staff-invitations"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not revoke invite.");
    },
  });

  const handleBulkStaffCsvSelected = async (file: File | null) => {
    setBulkSkipped([]);
    if (!file) {
      setBulkStaffFile(null);
      setBulkStaffItems([]);
      return;
    }
    try {
      const text = await file.text();
      const rawLines = text
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (rawLines.length === 0) {
        toast.error("The uploaded CSV file is empty.");
        return;
      }

      const firstCols = parseCsvRow(rawLines[0]).map((c) => c.toLowerCase());
      const hasHeader =
        firstCols.includes("email") ||
        firstCols.includes("full_name") ||
        firstCols.includes("name");

      const emailIdx = hasHeader
        ? firstCols.findIndex((c) => c === "email" || c === "email_address")
        : -1;
      const nameIdx = hasHeader
        ? firstCols.findIndex((c) => c === "full_name" || c === "name")
        : -1;
      const roleIdx = hasHeader
        ? firstCols.findIndex((c) => c === "role")
        : -1;

      const dataLines = hasHeader ? rawLines.slice(1) : rawLines;
      const parsed: Array<{
        email: string;
        full_name: string;
        role: "teacher" | "school_admin";
      }> = [];

      for (const line of dataLines) {
        const cols = parseCsvRow(line);
        let emailVal = "";
        let nameVal = "";
        let roleVal: "teacher" | "school_admin" = bulkStaffRole;

        if (hasHeader && emailIdx !== -1) {
          emailVal = (cols[emailIdx] || "").trim();
          nameVal = nameIdx !== -1 ? (cols[nameIdx] || "").trim() : "";
          const rawRole = roleIdx !== -1 ? (cols[roleIdx] || "").trim().toLowerCase() : "";
          if (rawRole === "school_admin" || rawRole === "admin") {
            roleVal = "school_admin";
          } else if (rawRole === "teacher") {
            roleVal = "teacher";
          }
        } else {
          const detectedEmailIdx = cols.findIndex((c) => c.includes("@"));
          if (detectedEmailIdx === -1) continue;
          emailVal = cols[detectedEmailIdx];
          nameVal = cols.filter((_, idx) => idx !== detectedEmailIdx && idx < 2).join(" ");
        }

        if (!emailVal || !emailVal.includes("@")) continue;
        if (!nameVal) {
          const prefix = emailVal.split("@")[0].replace(/[._-]+/g, " ").trim();
          nameVal = prefix
            ? prefix.replace(/\b\w/g, (ch) => ch.toUpperCase())
            : "Staff Member";
        }
        if (nameVal.length < 2) {
          nameVal = `${nameVal} Staff`.trim();
        }
        parsed.push({ email: emailVal, full_name: nameVal, role: roleVal });
      }

      if (parsed.length === 0) {
        toast.error(
          "No valid staff rows found. Download the sample CSV to check the format."
        );
        return;
      }

      setBulkStaffFile(file);
      setBulkStaffItems(parsed);
      toast.success(`Loaded ${parsed.length} staff row${parsed.length === 1 ? "" : "s"} from CSV.`);
    } catch {
      toast.error("Could not read the uploaded CSV file.");
    }
  };

  const handleBulkStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkStaffItems.length === 0) {
      toast.error("Upload a CSV file first.");
      return;
    }
    bulkStaffInviteMutation.mutate(bulkStaffItems);
  };

  const createCodeMutation = useMutation({
    mutationFn: () =>
      apiRequest<RegistrationCodeResponse>(`/schools/${schoolId}/registrations/codes`, {
        method: "POST",
        body: JSON.stringify({
          label: codeLabel,
          class_group_id: codeClassGroupId || null,
          max_uses: 100,
          expires_in_hours: 168,
        }),
      }),
    onSuccess: (res) => {
      setGeneratedCode(res);
      toast.success("Student registration cohort code generated.");
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Could not generate code.");
    },
  });

  const decideRegistrationMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      classGroupId,
    }: {
      id: string;
      decision: "approve" | "reject";
      classGroupId?: string | null;
    }) =>
      apiRequest(`/schools/${schoolId}/registrations/students/${id}/${decision}`, {
        method: "POST",
        body: JSON.stringify(
          decision === "approve" && classGroupId
            ? { class_group_id: classGroupId }
            : {}
        ),
      }),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.decision === "approve"
          ? vars.classGroupId
            ? "Registration approved and student enrolled."
            : "Registration approved."
          : "Registration rejected."
      );
      if (vars.decision === "reject") {
        setRejectTarget(null);
      }
      setSelectedReqIds((prev) => prev.filter((x) => x !== vars.id));
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "registrations"] });
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "users"] });
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "enrollments"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Action failed.");
    },
  });

  const bulkApproveMutation = useMutation({
    mutationFn: () =>
      apiRequest<BulkStudentRegistrationApproveResponse>(
        `/schools/${schoolId}/registrations/students/bulk-approve`,
        {
          method: "POST",
          body: JSON.stringify({
            request_ids: selectedReqIds,
            class_group_id: bulkClassGroupId || null,
          }),
        }
      ),
    onSuccess: (res) => {
      toast.success(
        `Approved ${res.approved_count} student${res.approved_count === 1 ? "" : "s"}${
          res.enrolled_count > 0 ? ` (${res.enrolled_count} auto-enrolled)` : ""
        }.`
      );
      setSelectedReqIds([]);
      setBulkClassGroupId("");
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "registrations"] });
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "users"] });
      queryClient.invalidateQueries({ queryKey: ["school", schoolId, "enrollments"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiClientError ? err.message : "Bulk approval failed."
      );
    },
  });

  const validateImportMutation = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiRequest<ImportValidationResponse>(`/schools/${schoolId}/imports/validate`, {
        method: "POST",
        body: form,
      });
    },
    onSuccess: (res) => {
      setValidationResult(res);
      if (res.error_count === 0) {
        toast.success(`All ${res.valid_rows} rows validated with zero errors.`);
      } else {
        toast.warning(`${res.error_count} validation errors found.`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Validation failed.");
    },
  });

  const commitImportMutation = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return apiRequest<ImportCommitResponse>(`/schools/${schoolId}/imports/commit`, {
        method: "POST",
        body: form,
      });
    },
    onSuccess: (res) => {
      toast.success(
        `Import committed: ${res.created_users} users, ${res.created_enrollments} enrollments.`
      );
      setImportFile(null);
      setValidationResult(null);
      queryClient.invalidateQueries({ queryKey: ["school", schoolId] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiClientError ? err.message : "Import commit failed.");
    },
  });

  return (
    <PortalShell>
      {!isSchoolAdmin || !schoolId ? (
        <EmptyState
          icon={Users}
          title="School Administrator access required"
          description="Only School Administrators can manage users, invitations, registrations, and imports."
        />
      ) : (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              People &amp; Onboarding
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
              Users, Invitations &amp; Bulk Imports
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage staff and student accounts, approve student registrations, and
              import spreadsheets safely.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1.5">
            {(
              [
                ["directory", "User Directory"],
                ["staff-invites", "Staff Invitations"],
                ["registrations", "Student Registrations"],
                ["imports", "CSV / XLSX Import"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab 1: Directory */}
          {tab === "directory" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="text-base">Create User Account</CardTitle>
                </CardHeader>
                <CardContent>
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = createUserSchema.safeParse({
                        fullName,
                        email,
                        role,
                      });
                      if (!parsed.success) {
                        setFieldErrors(extractFieldErrors(parsed.error));
                        return;
                      }
                      setFieldErrors({});
                      createUserMutation.mutate(parsed.data);
                    }}
                    className="space-y-3.5"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="u-name">Full name</Label>
                      <Input
                        id="u-name"
                        value={fullName}
                        hasError={Boolean(fieldErrors.fullName)}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                      {fieldErrors.fullName && (
                        <p className="text-xs text-destructive">{fieldErrors.fullName}</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="u-email">Email</Label>
                      <Input
                        id="u-email"
                        type="email"
                        value={email}
                        hasError={Boolean(fieldErrors.email)}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                      {fieldErrors.email && (
                        <p className="text-xs text-destructive">{fieldErrors.email}</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="u-role">Role</Label>
                      <SelectField
                        id="u-role"
                        value={role}
                        onChange={(e) =>
                          setRole(e.target.value as "teacher" | "student" | "school_admin")
                        }
                      >
                        <option value="teacher">Teacher</option>
                        <option value="student">Student</option>
                        <option value="school_admin">School Admin</option>
                      </SelectField>
                    </div>
                    <p className="rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                      A 24-hour single-use password setup link will be emailed
                      automatically so the user can choose their own private password.
                    </p>
                    <Button type="submit" disabled={createUserMutation.isPending}>
                      <Plus className="h-4 w-4" />
                      Create &amp; Email Setup Link
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">School Directory</CardTitle>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Search name or email..."
                        value={q}
                        onChange={(e) => {
                          setQ(e.target.value);
                          setPage(1);
                        }}
                        className="pl-9"
                      />
                    </div>
                    <SelectField
                      value={roleFilter}
                      onChange={(e) => {
                        setRoleFilter(e.target.value);
                        setPage(1);
                      }}
                      className="sm:w-36"
                    >
                      <option value="">All roles</option>
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                      <option value="school_admin">School Admin</option>
                    </SelectField>
                    <SelectField
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPage(1);
                      }}
                      className="sm:w-36"
                    >
                      <option value="">All statuses</option>
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="revoked">Suspended</option>
                    </SelectField>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(usersQuery.data?.items || []).map((u) => (
                    <div
                      key={u.membership_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {u.full_name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {u.email} · <span className="font-mono">{u.role}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            u.status === "active"
                              ? "success"
                              : u.status === "pending"
                              ? "accent"
                              : "outline"
                          }
                        >
                          {u.status}
                        </Badge>
                        {u.status === "active" && u.role === "teacher" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Promote to School Admin"
                            disabled={updateMembershipMutation.isPending}
                            onClick={() =>
                              updateMembershipMutation.mutate({
                                membershipId: u.membership_id,
                                role: "school_admin",
                              })
                            }
                          >
                            <Shield className="h-3.5 w-3.5" />
                            Make Admin
                          </Button>
                        )}
                        {u.status !== "revoked" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSuspendTarget(u)}
                          >
                            Suspend
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateMembershipMutation.mutate({
                                membershipId: u.membership_id,
                                status: "active",
                              })
                            }
                          >
                            Restore
                          </Button>
                        )}
                        {u.status !== "active" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${u.full_name}`}
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => setDeleteTarget(u)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  <PaginationBar meta={usersQuery.data?.meta} onPageChange={setPage} />
                </CardContent>
              </Card>
            </div>
          )}

          {/* Tab 2: Staff Invitations */}
          {tab === "staff-invites" && (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-5">
                <CardHeader className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">Invite Staff by Email</CardTitle>
                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setInviteMode("single")}
                        className={cn(
                          "rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors",
                          inviteMode === "single"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Single
                      </button>
                      <button
                        type="button"
                        onClick={() => setInviteMode("bulk")}
                        className={cn(
                          "rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors",
                          inviteMode === "bulk"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Bulk
                      </button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {inviteMode === "single" ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        sendStaffInviteMutation.mutate();
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor="si-name">Full name</Label>
                        <Input
                          id="si-name"
                          required
                          placeholder="e.g. Mr. Chidi Eze"
                          value={inviteName}
                          onChange={(e) => setInviteName(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="si-email">Email address</Label>
                        <Input
                          id="si-email"
                          type="email"
                          required
                          placeholder="teacher@school.edu"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="si-role">Role</Label>
                        <SelectField
                          id="si-role"
                          value={inviteRole}
                          onChange={(e) =>
                            setInviteRole(e.target.value as "teacher" | "school_admin")
                          }
                        >
                          <option value="teacher">Teacher</option>
                          <option value="school_admin">School Admin</option>
                        </SelectField>
                      </div>

                      {inviteRole === "teacher" && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label>Pre-assign subject offerings (optional)</Label>
                            {inviteOfferingIds.length > 0 && (
                              <span className="text-[11px] font-semibold text-primary">
                                {inviteOfferingIds.length} selected
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            Leave unchecked to assign later, or select any active offerings
                            so they appear on the teacher&apos;s dashboard immediately on accept.
                          </p>
                          {activeOfferings.length > 5 && (
                            <Input
                              placeholder="Filter offerings by subject or class..."
                              value={inviteOfferingSearch}
                              onChange={(e) => setInviteOfferingSearch(e.target.value)}
                              className="h-8 text-xs"
                            />
                          )}
                          {activeOfferings.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                              No active subject offerings created yet. Create offerings in
                              Academic Setup → Offerings first, or invite the teacher now
                              and assign later.
                            </p>
                          ) : (
                            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-muted/30 p-2.5">
                              {activeOfferings
                                .filter((off) => {
                                  if (!inviteOfferingSearch.trim()) return true;
                                  const term = inviteOfferingSearch.trim().toLowerCase();
                                  const hay = `${off.subject_code || ""} ${off.subject_name || ""} ${off.year_level_name || ""} ${off.class_group_name || ""}`.toLowerCase();
                                  return hay.includes(term);
                                })
                                .map((off) => {
                                  const checked = inviteOfferingIds.includes(off.id);
                                  return (
                                    <label
                                      key={off.id}
                                      className={cn(
                                        "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer transition-colors",
                                        checked
                                          ? "bg-primary/10 text-foreground font-medium"
                                          : "text-muted-foreground hover:bg-muted/60"
                                      )}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) =>
                                          setInviteOfferingIds((prev) =>
                                            e.target.checked
                                              ? [...prev, off.id]
                                              : prev.filter((id) => id !== off.id)
                                          )
                                        }
                                        className="h-3.5 w-3.5 rounded border-border accent-primary"
                                      />
                                      <span className="truncate">
                                        {off.subject_code} · {off.subject_name} —{" "}
                                        {off.year_level_name ? `${off.year_level_name} ` : ""}
                                        {off.class_group_name}
                                      </span>
                                    </label>
                                  );
                                })}
                            </div>
                          )}
                          {activeOfferings.length > 0 && (
                            <p className="text-[11px] text-muted-foreground">
                              Showing {activeOfferings.length} active offering
                              {activeOfferings.length === 1 ? "" : "s"}. Need another class?
                              Add it in Academic Setup → Offerings.
                            </p>
                          )}
                        </div>
                      )}

                      <Button type="submit" disabled={sendStaffInviteMutation.isPending}>
                        {sendStaffInviteMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Mail className="h-4 w-4" />
                        )}
                        Send Activation Email
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleBulkStaffSubmit} className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          Upload a CSV with <span className="font-mono">full_name, email, role</span>.
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={downloadStaffInviteSampleCsv}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Sample CSV
                        </Button>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="bulk-si-role">Default role (when CSV omits role)</Label>
                        <SelectField
                          id="bulk-si-role"
                          value={bulkStaffRole}
                          onChange={(e) =>
                            setBulkStaffRole(e.target.value as "teacher" | "school_admin")
                          }
                        >
                          <option value="teacher">Teacher</option>
                          <option value="school_admin">School Admin</option>
                        </SelectField>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="bulk-si-csv">Staff CSV document</Label>
                        <label
                          htmlFor="bulk-si-csv"
                          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-muted/50"
                        >
                          <Upload className="h-5 w-5 text-primary" />
                          <span className="mt-2 text-xs font-semibold text-foreground">
                            {bulkStaffFile
                              ? bulkStaffFile.name
                              : "Click to upload staff CSV (.csv)"}
                          </span>
                          <span className="mt-0.5 text-[11px] text-muted-foreground">
                            Columns: full_name, email, role (optional)
                          </span>
                          <input
                            id="bulk-si-csv"
                            type="file"
                            accept=".csv,text/csv"
                            className="sr-only"
                            onChange={(e) =>
                              handleBulkStaffCsvSelected(e.target.files?.[0] || null)
                            }
                          />
                        </label>
                      </div>

                      {bulkStaffItems.length > 0 && (
                        <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs">
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-foreground">
                              Ready to invite {bulkStaffItems.length} staff member
                              {bulkStaffItems.length === 1 ? "" : "s"}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setBulkStaffFile(null);
                                setBulkStaffItems([]);
                              }}
                              className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                          <ul className="mt-1.5 space-y-0.5 text-muted-foreground">
                            {bulkStaffItems.slice(0, 4).map((item, idx) => (
                              <li key={`${item.email}-${idx}`} className="truncate">
                                {item.full_name} ·{" "}
                                <span className="font-mono">{item.email}</span> (
                                {item.role})
                              </li>
                            ))}
                            {bulkStaffItems.length > 4 && (
                              <li className="text-[11px] italic">
                                + {bulkStaffItems.length - 4} more…
                              </li>
                            )}
                          </ul>
                        </div>
                      )}

                      <Button
                        type="submit"
                        disabled={
                          bulkStaffItems.length === 0 ||
                          bulkStaffInviteMutation.isPending
                        }
                      >
                        {bulkStaffInviteMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Mail className="h-4 w-4" />
                        )}
                        Send Bulk Invitations
                        {bulkStaffItems.length > 0 ? ` (${bulkStaffItems.length})` : ""}
                      </Button>

                      {bulkSkipped.length > 0 && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                          <p className="font-semibold text-foreground">
                            Skipped ({bulkSkipped.length}):
                          </p>
                          <ul className="mt-1 space-y-0.5 text-muted-foreground">
                            {bulkSkipped.map((s, idx) => (
                              <li key={`${s.email}-${idx}`}>
                                <span className="font-mono">{s.email}</span> — {s.reason}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader>
                    <CardTitle className="text-base">
                      Sent Invitations ({staffInvitesQuery.data?.meta.total ?? 0})
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(staffInvitesQuery.data?.items || []).length === 0 ? (
                    <EmptyState
                      icon={Mail}
                      title="No staff invitations yet"
                      description="Invite teachers or administrators so they can set their own password securely."
                    />
                  ) : (
                    (staffInvitesQuery.data?.items || []).map((inv) => {
                      const canManage =
                        inv.status === "pending" || inv.status === "expired";
                      const preAssignedCount = inv.subject_offering_ids?.length || 0;
                      return (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-foreground">
                                {inv.full_name}
                              </p>
                              {preAssignedCount > 0 && (
                                <Badge variant="outline" className="text-[11px]">
                                  {preAssignedCount} offering
                                  {preAssignedCount === 1 ? "" : "s"} pre-assigned
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {inv.email} · <span className="font-mono">{inv.role}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={
                                inv.status === "accepted"
                                  ? "success"
                                  : inv.status === "pending"
                                  ? "accent"
                                  : "outline"
                              }
                            >
                              {inv.status}
                            </Badge>
                            {canManage && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={resendStaffInviteMutation.isPending}
                                  onClick={() =>
                                    resendStaffInviteMutation.mutate(inv.id)
                                  }
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  Resend
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="text-muted-foreground hover:text-destructive"
                                  disabled={revokeStaffInviteMutation.isPending}
                                  onClick={() =>
                                    revokeStaffInviteMutation.mutate(inv.id)
                                  }
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Revoke
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <PaginationBar
                    meta={staffInvitesQuery.data?.meta}
                    onPageChange={setInvitesPage}
                  />
                </CardContent>
              </Card>
            </div>
          )}

          {/* Tab 3: Student Registrations & Cohort Codes */}
          {tab === "registrations" && (() => {
            const allRegs = registrationsQuery.data?.items || [];
            const pendingRegs = allRegs.filter((r) => r.status === "pending");
            const allPendingSelected =
              pendingRegs.length > 0 &&
              pendingRegs.every((r) => selectedReqIds.includes(r.id));

            return (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Generate Student Registration Code &amp; Link
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Optionally bind the code to a class group so approving students
                    automatically enrolls them into that class in one click.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <Input
                        placeholder="Label (e.g. 2026 SS2 A Intake)"
                        value={codeLabel}
                        onChange={(e) => setCodeLabel(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <SelectField
                        aria-label="Target class group"
                        value={codeClassGroupId}
                        onChange={(e) => setCodeClassGroupId(e.target.value)}
                      >
                        <option value="">Any class (choose on approval)</option>
                        {classGroups.map((c) => (
                          <option key={c.id} value={c.id}>
                            {formatClassLabel(c)}
                          </option>
                        ))}
                      </SelectField>
                    </div>
                    <div className="sm:col-span-3">
                      <Button
                        className="w-full"
                        onClick={() => createCodeMutation.mutate()}
                        disabled={createCodeMutation.isPending}
                      >
                        <KeyRound className="h-4 w-4" />
                        Generate Code
                      </Button>
                    </div>
                  </div>

                  {generatedCode && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
                      <div>
                        <p className="text-xs font-medium text-muted-foreground">
                          Share this code or link with students
                          {generatedCode.label ? ` (${generatedCode.label})` : ""}
                          {generatedCode.class_group_name
                            ? ` · Auto-enrolls into ${
                                generatedCode.year_level_name
                                  ? `${generatedCode.year_level_name} — `
                                  : ""
                              }${generatedCode.class_group_name}`
                            : ""}
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold text-foreground">
                          {generatedCode.code}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedCode.code);
                            toast.success("Copied registration code.");
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy Code
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            const url = `${window.location.origin}/register/student?code=${encodeURIComponent(
                              generatedCode.code
                            )}`;
                            navigator.clipboard.writeText(url);
                            toast.success("Copied shareable registration link.");
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          Copy Link
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">
                      Pending &amp; Reviewed Student Registrations (
                      {registrationsQuery.data?.meta.total ?? allRegs.length})
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Approve individually or select multiple pending students to
                      approve &amp; enroll in one click.
                    </p>
                  </div>
                  {pendingRegs.length > 0 && (
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allPendingSelected}
                        onChange={(e) =>
                          setSelectedReqIds(
                            e.target.checked ? pendingRegs.map((r) => r.id) : []
                          )
                        }
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      Select all pending ({pendingRegs.length})
                    </label>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {selectedReqIds.length > 0 && (
                    <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-xs font-semibold text-foreground">
                        {selectedReqIds.length} pending student
                        {selectedReqIds.length === 1 ? "" : "s"} selected
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <SelectField
                          aria-label="Bulk enroll class group"
                          value={bulkClassGroupId}
                          onChange={(e) => setBulkClassGroupId(e.target.value)}
                          className="h-9 min-w-[200px] text-xs"
                        >
                          <option value="">Use each student&apos;s invite class</option>
                          {classGroups.map((c) => (
                            <option key={c.id} value={c.id}>
                              Enroll all into: {formatClassLabel(c)}
                            </option>
                          ))}
                        </SelectField>
                        <Button
                          size="sm"
                          disabled={bulkApproveMutation.isPending}
                          onClick={() => bulkApproveMutation.mutate()}
                        >
                          {bulkApproveMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Bulk Approve &amp; Enroll ({selectedReqIds.length})
                        </Button>
                      </div>
                    </div>
                  )}

                  {allRegs.length === 0 ? (
                    <EmptyState
                      icon={UserCheck}
                      title="No student registration requests"
                      description="When students self-register with a cohort code, they will appear here for approval."
                    />
                  ) : (
                    allRegs.map((req) => {
                      const isPending = req.status === "pending";
                      const chosenClassId =
                        rowClassOverrides[req.id] !== undefined
                          ? rowClassOverrides[req.id]
                          : req.class_group_id || "";
                      const isChecked = selectedReqIds.includes(req.id);

                      return (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3"
                        >
                          <div className="flex items-start gap-3">
                            {isPending && (
                              <input
                                type="checkbox"
                                aria-label={`Select ${req.full_name}`}
                                checked={isChecked}
                                onChange={(e) =>
                                  setSelectedReqIds((prev) =>
                                    e.target.checked
                                      ? [...prev, req.id]
                                      : prev.filter((x) => x !== req.id)
                                  )
                                }
                                className="mt-1 h-4 w-4 rounded border-border accent-primary cursor-pointer"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-foreground">
                                  {req.full_name}
                                </p>
                                {req.class_group_name && (
                                  <Badge variant="outline" className="text-[11px]">
                                    {req.year_level_name
                                      ? `${req.year_level_name} — `
                                      : ""}
                                    {req.class_group_name}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {req.email}
                                {req.student_reference
                                  ? ` · ID: ${req.student_reference}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                req.status === "approved"
                                  ? "success"
                                  : req.status === "pending"
                                  ? "accent"
                                  : "outline"
                              }
                            >
                              {req.status}
                            </Badge>
                            {isPending && (
                              <>
                                <SelectField
                                  aria-label={`Class group for ${req.full_name}`}
                                  value={chosenClassId}
                                  onChange={(e) =>
                                    setRowClassOverrides((prev) => ({
                                      ...prev,
                                      [req.id]: e.target.value,
                                    }))
                                  }
                                  className="h-9 min-w-[165px] text-xs"
                                >
                                  <option value="">No class yet</option>
                                  {classGroups.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {formatClassLabel(c)}
                                    </option>
                                  ))}
                                </SelectField>
                                <Button
                                  size="sm"
                                  disabled={decideRegistrationMutation.isPending}
                                  onClick={() =>
                                    decideRegistrationMutation.mutate({
                                      id: req.id,
                                      decision: "approve",
                                      classGroupId: chosenClassId || null,
                                    })
                                  }
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {chosenClassId ? "Approve & Enroll" : "Approve"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setRejectTarget(req)}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Reject
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <PaginationBar
                    meta={registrationsQuery.data?.meta}
                    onPageChange={(nextPage) => {
                      setRegsPage(nextPage);
                      setSelectedReqIds([]);
                    }}
                  />
                </CardContent>
              </Card>
            </div>
            );
          })()}

          {/* Tab 4: Bulk CSV / XLSX Import */}
          {tab === "imports" && (
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileSpreadsheet className="h-4 w-4 text-primary" />
                  Spreadsheet Bulk Import (CSV / XLSX)
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={downloadSampleCsv}>
                    <Download className="h-3.5 w-3.5" />
                    Download CSV Template
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setTab("directory")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Single User Manually
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Upload a CSV or Excel (`.xlsx`) roster up to 5 MB. Run dry-run
                  validation first to catch row errors before committing accounts.
                </p>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Input
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={(e) => {
                      setImportFile(e.target.files?.[0] || null);
                      setValidationResult(null);
                    }}
                    className="sm:max-w-sm"
                  />
                  <Button
                    variant="outline"
                    disabled={!importFile || validateImportMutation.isPending}
                    onClick={() => importFile && validateImportMutation.mutate(importFile)}
                  >
                    {validateImportMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    1. Validate Spreadsheet
                  </Button>
                  <Button
                    disabled={
                      !importFile ||
                      !validationResult ||
                      validationResult.error_count > 0 ||
                      commitImportMutation.isPending
                    }
                    onClick={() => importFile && commitImportMutation.mutate(importFile)}
                  >
                    {commitImportMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    2. Commit Import
                  </Button>
                </div>

                {validationResult && (
                  <div className="rounded-xl border border-border bg-muted/40 p-4 space-y-3">
                    <div className="flex flex-wrap gap-4 text-xs font-semibold">
                      <span>Total rows: {validationResult.total_rows}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Valid: {validationResult.valid_rows}
                      </span>
                      <span className="text-destructive">
                        Errors: {validationResult.error_count}
                      </span>
                    </div>
                    {validationResult.errors.length > 0 && (
                      <div className="max-h-48 space-y-1 overflow-y-auto text-xs text-destructive">
                        {validationResult.errors.map((err, idx) => (
                          <p key={idx} className="font-mono">
                            Row {err.row_number} [{err.field}]: {err.message}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Confirm Suspend User Modal */}
          <ConfirmDialog
            open={Boolean(suspendTarget)}
            onOpenChange={(open) => {
              if (!open) setSuspendTarget(null);
            }}
            variant="destructive"
            title={`Suspend ${suspendTarget?.full_name}?`}
            description={
              <>
                Suspending{" "}
                <strong className="text-foreground">
                  {suspendTarget?.full_name}
                </strong>{" "}
                ({suspendTarget?.email}) immediately revokes their access to this
                school and signs them out of all active sessions.
              </>
            }
            confirmLabel="Suspend User"
            isPending={updateMembershipMutation.isPending}
            onConfirm={() => {
              if (!suspendTarget) return;
              updateMembershipMutation.mutate({
                membershipId: suspendTarget.membership_id,
                status: "revoked",
              });
            }}
          />

          {/* Confirm Delete Suspended/Pending Member Modal */}
          <ConfirmDialog
            open={Boolean(deleteTarget)}
            onOpenChange={(open) => {
              if (!open) setDeleteTarget(null);
            }}
            variant="destructive"
            title={`Permanently delete ${deleteTarget?.full_name}?`}
            description={
              <>
                Delete{" "}
                <strong className="text-foreground">
                  {deleteTarget?.full_name}
                </strong>{" "}
                ({deleteTarget?.email}) from this school? If they have existing
                enrollments, grades, attendance, or teaching records, deletion
                will be blocked so school history stays intact.
              </>
            }
            confirmLabel="Delete Permanently"
            isPending={deleteMembershipMutation.isPending}
            onConfirm={() => {
              if (!deleteTarget) return;
              deleteMembershipMutation.mutate(deleteTarget.membership_id);
            }}
          />

          {/* Confirm Reject Student Registration Modal */}
          <ConfirmDialog
            open={Boolean(rejectTarget)}
            onOpenChange={(open) => {
              if (!open) setRejectTarget(null);
            }}
            variant="destructive"
            title={`Reject ${rejectTarget?.full_name}'s registration?`}
            description={
              <>
                This declines the pending student registration for{" "}
                <strong className="text-foreground">
                  {rejectTarget?.full_name}
                </strong>{" "}
                ({rejectTarget?.email}) and cannot be undone. They will be
                notified by email.
              </>
            }
            confirmLabel="Reject Registration"
            isPending={decideRegistrationMutation.isPending}
            onConfirm={() => {
              if (!rejectTarget) return;
              decideRegistrationMutation.mutate({
                id: rejectTarget.id,
                decision: "reject",
              });
            }}
          />
        </div>
      )}
    </PortalShell>
  );
}
