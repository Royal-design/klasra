import type { Metadata } from "next";
import { createPublicMetadata } from "@/lib/seo";

export const metadata: Metadata = createPublicMetadata({
  title: "Student Registration",
  description:
    "Register as a student on Klasra using your school invitation code to join your assigned class, lessons, assignments, and exams.",
  path: "/register/student",
  keywords: ["Klasra student registration", "school invite code enrollment"],
});

export default function StudentRegisterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
