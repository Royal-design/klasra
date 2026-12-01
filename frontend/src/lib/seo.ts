import type { Metadata } from "next";

const DEFAULT_SITE_URL =
  process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:3000"
    : "https://klasra.com";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL
).replace(/\/+$/, "");

export const SITE_NAME = "Klasra";
export const SITE_TAGLINE = "Multi-School Secondary Learning & Parent Portal";
export const SITE_TITLE = `${SITE_NAME} — ${SITE_TAGLINE}`;
export const SITE_DESCRIPTION =
  "A secure, multi-school secondary learning management system for structured course modules, video lessons, assignments, timed quizzes and exams, grading, attendance tracking, and verified multi-school parent visibility.";

export const SITE_KEYWORDS = [
  "Klasra",
  "school LMS",
  "secondary school learning management system",
  "multi-school LMS",
  "multi-tenant school portal",
  "parent portal",
  "student portal",
  "teacher gradebook",
  "online quizzes and exams for schools",
  "school attendance tracking",
  "course modules LMS",
  "K-12 education platform",
  "verified guardian access",
];

export const BRAND_THEME_COLOR = "#059669";

export function absoluteUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

export function createPublicMetadata({
  title,
  description = SITE_DESCRIPTION,
  path = "/",
  keywords = [],
}: {
  title?: string;
  description?: string;
  path?: string;
  keywords?: string[];
}): Metadata {
  const canonicalUrl = absoluteUrl(path);
  const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_TITLE;

  return {
    ...(title ? { title } : {}),
    description,
    ...(keywords.length > 0 ? { keywords: [...SITE_KEYWORDS, ...keywords] } : {}),
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: canonicalUrl,
      siteName: SITE_NAME,
      title: fullTitle,
      description,
      images: [
        {
          url: absoluteUrl("/opengraph-image"),
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [absoluteUrl("/twitter-image")],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

export function createPrivateMetadata(
  title: string,
  description?: string
): Metadata {
  return {
    title,
    ...(description ? { description } : {}),
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
        "max-snippet": 0,
      },
    },
  };
}

export function buildLandingJsonLd() {
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/apple-icon"),
      width: 180,
      height: 180,
    },
    description: SITE_DESCRIPTION,
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE_NAME,
    description: SITE_DESCRIPTION,
    publisher: {
      "@id": `${SITE_URL}/#organization`,
    },
    inLanguage: "en-US",
  };

  const softwareApplication = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${SITE_URL}/#software`,
    name: SITE_NAME,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    publisher: {
      "@id": `${SITE_URL}/#organization`,
    },
    featureList: [
      "Strict multi-school data isolation and tenant scoping",
      "Structured course modules with video lessons and downloadable files",
      "Assignments with file submissions and teacher rubric grading",
      "Timed quizzes, tests, and exams with auto-grading and manual grading",
      "Daily class attendance tracking with staff attribution",
      "Verified multi-school parent and guardian progress portal",
      "Role-based access control for platform admins, school admins, teachers, students, and parents",
    ],
    audience: {
      "@type": "EducationalAudience",
      educationalRole: [
        "administrator",
        "teacher",
        "student",
        "parent",
      ],
    },
  };

  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${SITE_URL}/#faq`,
    mainEntity: [
      {
        "@type": "Question",
        name: "How does Klasra keep each school's data separate?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Every school-owned record in Klasra is strictly scoped to its school tenant and verified server-side on every API request. Teachers, students, and school administrators can only access records belonging to their authorized school.",
        },
      },
      {
        "@type": "Question",
        name: "Can parents with children in different schools use one Klasra account?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Yes. Klasra supports verified multi-school guardian linking, allowing parents to view approved children's grades, teacher feedback, and attendance across multiple schools from a single secure login.",
        },
      },
      {
        "@type": "Question",
        name: "What teaching tools are included for secondary school teachers?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Teachers can organize lessons into drag-and-drop course modules, embed video lessons, copy lessons across class arms, collect file-based assignments, run timed auto-graded quizzes and exams, record grades with feedback, and mark daily attendance.",
        },
      },
      {
        "@type": "Question",
        name: "How do students and staff join a school on Klasra?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "School administrators onboard teachers via expiring email invitation links and enroll students via invite codes or direct registration requests that require school approval before access is granted.",
        },
      },
    ],
  };

  return [organization, website, softwareApplication, faq];
}
