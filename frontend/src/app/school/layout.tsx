import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "School Administration",
  "Manage academic terms, classes, users, guardian links, and school settings."
);

export default function SchoolLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
