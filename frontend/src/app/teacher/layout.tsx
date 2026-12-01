import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Teacher Workspace",
  "Manage course modules, lessons, assignments, timed exams, grading, and attendance."
);

export default function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
