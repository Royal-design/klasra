import type { Metadata } from "next";
import { LandingNavbar } from "@/components/landing/navbar";
import { LandingHero } from "@/components/landing/hero";
import { CampusGallery } from "@/components/landing/campus-gallery";
import { ProblemSolution } from "@/components/landing/problem-solution";
import { RoleShowcase } from "@/components/landing/role-showcase";
import { BentoFeatures } from "@/components/landing/bento-features";
import { OnboardingAndSecurity } from "@/components/landing/onboarding-and-security";
import { JsonLd } from "@/components/seo/json-ld";
import { buildLandingJsonLd, createPublicMetadata } from "@/lib/seo";

export const metadata: Metadata = createPublicMetadata({
  path: "/",
});

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <JsonLd data={buildLandingJsonLd()} />
      <LandingNavbar />
      <main className="flex-1">
        <LandingHero />
        <CampusGallery />
        <ProblemSolution />
        <RoleShowcase />
        <BentoFeatures />
        <OnboardingAndSecurity />
      </main>
    </div>
  );
}
