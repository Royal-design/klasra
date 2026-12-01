import type { Metadata } from "next";
import { createPublicMetadata } from "@/lib/seo";

export const metadata: Metadata = createPublicMetadata({
  title: "Sign In",
  description:
    "Sign in to Klasra to access your school administration console, teacher workspace, student classes, or multi-school parent portal.",
  path: "/login",
  keywords: ["Klasra login", "school portal sign in", "parent portal login"],
});

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
