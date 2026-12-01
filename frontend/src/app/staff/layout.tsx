import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Staff Invitation",
  "Accept your school staff invitation and activate your Klasra account."
);

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
