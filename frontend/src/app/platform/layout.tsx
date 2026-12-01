import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Platform Admin",
  "Manage schools, platform administrators, and system operations in Klasra."
);

export default function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
