import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Student Portal",
  "Access your classes, course modules, assignments, timed exams, grades, and attendance."
);

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
