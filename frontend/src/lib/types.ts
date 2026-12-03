export type SchoolRole = "school_admin" | "teacher" | "student" | "parent";

export interface MembershipSummary {
  id: string;
  school_id: string;
  school_name: string | null;
  school_slug: string | null;
  role: SchoolRole | string;
  status: "pending" | "active" | "revoked" | string;
  class_group_id?: string | null;
  class_group_name?: string | null;
  year_level_name?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_platform_admin: boolean;
  is_active: boolean;
  memberships: MembershipSummary[];
  has_guardian_links?: boolean;
  approved_children_count?: number;
  pending_guardian_links_count?: number;
}

export interface LoginResponse {
  user: UserProfile;
  csrf_token: string;
}

export interface MessageResponse {
  message: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Array<Record<string, unknown>>;
  };
  detail?: string | Array<{ msg?: string; loc?: Array<string | number> }>;
}

/* --- Phase 3: Platform Admin & School Admin Domain Types --- */

export interface School {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | string;
  terminology_config: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface SchoolUser {
  membership_id: string;
  school_id: string;
  user_id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  role: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface AcademicYear {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  created_at: string;
}

export interface Term {
  id: string;
  school_id: string;
  academic_year_id: string;
  academic_year_name: string | null;
  name: string;
  start_date: string;
  end_date: string;
}

export interface YearLevel {
  id: string;
  school_id: string;
  name: string;
  display_order: number;
}

export interface ClassGroup {
  id: string;
  school_id: string;
  academic_year_id: string;
  academic_year_name: string | null;
  year_level_id: string;
  year_level_name: string | null;
  name: string;
}

export interface Subject {
  id: string;
  school_id: string;
  code: string;
  name: string;
}

export interface OfferingTeacherSummary {
  user_id: string;
  full_name: string;
  email: string;
}

export interface SubjectOffering {
  id: string;
  school_id: string;
  class_group_id: string;
  class_group_name: string | null;
  year_level_name: string | null;
  subject_id: string;
  subject_code: string | null;
  subject_name: string | null;
  term_id: string | null;
  term_name: string | null;
  description?: string | null;
  status: string;
  teacher_user_ids: string[];
  teachers: OfferingTeacherSummary[];
}

export interface OfferingStudent {
  user_id: string;
  full_name: string;
  email: string;
  enrollment_id: string;
  effective_from: string;
}

export interface Enrollment {
  id: string;
  school_id: string;
  student_user_id: string;
  student_full_name: string | null;
  student_email: string | null;
  academic_year_id: string;
  academic_year_name: string | null;
  class_group_id: string;
  class_group_name: string | null;
  subject_offering_id: string | null;
  subject_name: string | null;
  status: string;
  effective_from: string;
  effective_to: string | null;
}

export interface StaffInvitation {
  id: string;
  school_id: string;
  school_name: string | null;
  email: string;
  full_name: string;
  role: string;
  status: string;
  subject_offering_ids?: string[];
  expires_at: string;
  accepted_at: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface BulkStaffInviteResponse {
  created_count: number;
  skipped_count: number;
  items: StaffInvitation[];
  skipped: Array<{ email: string; reason: string }>;
}

export interface StudentRegistrationRequest {
  id: string;
  school_id: string;
  user_id: string;
  membership_id: string;
  email: string;
  full_name: string;
  status: string;
  class_group_id?: string | null;
  class_group_name?: string | null;
  year_level_name?: string | null;
  student_reference: string | null;
  decision_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface RegistrationCodeResponse {
  id: string;
  school_id: string;
  invite_type: string;
  code: string;
  label: string | null;
  class_group_id?: string | null;
  class_group_name?: string | null;
  year_level_name?: string | null;
  max_uses: number;
  expires_at: string;
}

export interface BulkStudentRegistrationApproveResponse {
  approved_count: number;
  enrolled_count: number;
  skipped_count: number;
  items: StudentRegistrationRequest[];
}

export interface GuardianLink {
  id: string;
  school_id: string;
  school_name: string | null;
  student_user_id: string;
  student_full_name: string | null;
  student_email: string | null;
  parent_user_id: string | null;
  guardian_email: string;
  guardian_full_name: string;
  relationship_label: string;
  status: string;
  verified_at: string | null;
  approved_at: string | null;
  revoked_at: string | null;
  decision_notes: string | null;
  created_at: string;
}

export interface ImportRowError {
  row_number: number;
  field: string;
  message: string;
}

export interface ImportValidationResponse {
  total_rows: number;
  valid_rows: number;
  error_count: number;
  errors: ImportRowError[];
}

export interface ImportCommitResponse {
  total_rows: number;
  created_users: number;
  created_memberships: number;
  created_enrollments: number;
}

/* --- Phase 4 & 5: Lessons, Assignments, Grades, Attendance & Assessments --- */

export interface StoredFileSummary {
  id: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface CourseModule {
  id: string;
  school_id: string;
  subject_offering_id: string;
  title: string;
  description: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface Lesson {
  id: string;
  school_id: string;
  subject_offering_id: string;
  module_id: string | null;
  module_title: string | null;
  created_by_user_id: string | null;
  author_full_name: string | null;
  title: string;
  content: string;
  video_url: string | null;
  status: "draft" | "published" | string;
  published_at: string | null;
  attachments: StoredFileSummary[];
  created_at: string;
  updated_at: string;
}

export interface PresignUploadResponse {
  upload_url: string;
  storage_key: string;
  original_filename: string;
  content_type: string;
  expires_in_seconds: number;
}

export interface DownloadUrlResponse {
  file_id: string;
  url: string;
  expires_in_seconds: number;
  content_type: string;
  original_filename: string;
  mode: "presigned" | "proxy";
}

export interface Assignment {
  id: string;
  school_id: string;
  subject_offering_id: string;
  created_by_user_id: string | null;
  author_full_name: string | null;
  title: string;
  instructions: string;
  due_at: string | null;
  max_score: number;
  allow_late_submissions: boolean;
  allow_resubmissions: boolean;
  status: "draft" | "published" | string;
  published_at: string | null;
  attachments: StoredFileSummary[];
  my_submission_count?: number;
  my_latest_submission?: Submission | null;
  created_at: string;
  updated_at: string;
}

export interface Submission {
  id: string;
  school_id: string;
  assignment_id: string;
  student_user_id: string;
  student_full_name: string | null;
  student_email: string | null;
  version_number: number;
  is_latest: boolean;
  text_content: string | null;
  is_late: boolean;
  submitted_at: string;
  attachments: StoredFileSummary[];
  created_at: string;
}

export interface Grade {
  id: string;
  school_id: string;
  school_name: string | null;
  submission_id: string;
  assignment_id: string;
  assignment_title: string | null;
  subject_name: string | null;
  subject_code: string | null;
  class_group_name: string | null;
  student_user_id: string;
  student_full_name: string | null;
  graded_by_user_id: string | null;
  graded_by_full_name: string | null;
  score: number;
  max_score: number;
  letter_grade: string | null;
  feedback: string | null;
  is_published: boolean;
  published_at: string | null;
  graded_at: string;
  created_at: string;
  updated_at: string;
}

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export interface AttendanceRecord {
  id: string;
  school_id: string;
  school_name: string | null;
  subject_offering_id: string;
  subject_name: string | null;
  subject_code: string | null;
  class_group_name: string | null;
  student_user_id: string;
  student_full_name: string | null;
  attendance_date: string;
  status: AttendanceStatus | string;
  notes: string | null;
  recorded_by_user_id: string | null;
  recorded_by_full_name: string | null;
  updated_by_user_id: string | null;
  updated_by_full_name: string | null;
  recorded_at: string;
  updated_at: string;
}

export type AssessmentType = "quiz" | "test" | "exam";
export type AssessmentStatus = "draft" | "published" | "closed";
export type QuestionType =
  | "single_choice"
  | "true_false"
  | "multi_select"
  | "short_answer";

export interface AssessmentQuestion {
  id: string;
  question_type: QuestionType | string;
  prompt: string;
  options: Array<{ key: string; label: string }> | null;
  correct_answers: string[] | null;
  points: number;
  display_order: number;
}

export interface Assessment {
  id: string;
  school_id: string;
  subject_offering_id: string;
  subject_name?: string | null;
  subject_code?: string | null;
  created_by_user_id: string | null;
  author_full_name: string | null;
  title: string;
  instructions: string | null;
  assessment_type: AssessmentType | string;
  status: AssessmentStatus | string;
  available_from: string | null;
  available_until: string | null;
  time_limit_minutes: number | null;
  max_attempts: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  show_results_immediately: boolean;
  enable_proctoring?: boolean;
  max_tab_switches?: number | null;
  allow_calculator?: boolean;
  total_points: number;
  question_count: number;
  questions: AssessmentQuestion[];
  attachments?: StoredFileSummary[];
  my_attempt_count?: number | null;
  my_in_progress_attempt_id?: string | null;
  my_latest_attempt_status?: string | null;
  my_latest_score?: number | null;
  my_latest_max_score?: number | null;
  my_latest_is_published?: boolean | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BulkQuestionInput {
  question_type: QuestionType | string;
  prompt: string;
  options: Array<{ key: string; label: string }> | null;
  correct_answers: string[] | null;
  points: number;
  display_order: number;
}

export interface BulkQuestionParseResponse {
  total_found: number;
  valid_count: number;
  error_count: number;
  questions: BulkQuestionInput[];
  errors: Array<{ row_number: number; message: string }>;
}

export interface AssessmentAnswer {
  id: string;
  question_id: string;
  selected_options: string[] | null;
  text_answer: string | null;
  is_correct: boolean | null;
  points_awarded: number;
  feedback: string | null;
}

export interface AssessmentAttempt {
  id: string;
  school_id: string;
  school_name: string | null;
  assessment_id: string;
  assessment_title: string | null;
  assessment_type: string | null;
  subject_name: string | null;
  subject_code: string | null;
  student_user_id: string;
  student_full_name: string | null;
  attempt_number: number;
  status: string;
  started_at: string;
  deadline_at: string | null;
  submitted_at: string | null;
  auto_score: number | NoneToNull;
  manual_score: number | null;
  total_score: number | null;
  max_score: number;
  teacher_feedback: string | null;
  is_published: boolean;
  published_at: string | null;
  tab_switch_count?: number;
  answers: AssessmentAnswer[];
  created_at: string;
  updated_at: string;
}

export interface QuestionItemStat {
  question_id: string;
  display_order: number;
  prompt: string;
  question_type: string;
  points: number;
  attempted_count: number;
  correct_count: number;
  accuracy_pct: number | null;
}

export interface AssessmentAnalytics {
  assessment_id: string;
  submitted_attempts: number;
  average_score: number | null;
  average_pct: number | null;
  highest_score: number | null;
  lowest_score: number | null;
  total_tab_switches: number;
  flagged_attempts: number;
  items: QuestionItemStat[];
}

type NoneToNull = null;

export interface ParentChildSummary {
  link_id: string;
  school_id: string;
  school_name: string;
  school_slug: string;
  student_user_id: string;
  student_full_name: string;
  relationship_label: string;
  approved_at: string | null;
}
