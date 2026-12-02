import type { Metadata } from "next";
import { createPrivateMetadata } from "@/lib/seo";

export const metadata: Metadata = createPrivateMetadata(
  "Accept Staff Invitation",
  "Activate your Klasra staff account and set your password."
);

export default function AcceptStaffInviteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
