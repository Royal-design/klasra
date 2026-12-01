import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Parent & Guardian Portal",
  "View verified academic grades, teacher feedback, and attendance for your children."
);

export default function ParentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
