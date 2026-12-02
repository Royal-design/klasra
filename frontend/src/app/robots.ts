import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/register/student"],
        disallow: [
          "/api/",
          "/dashboard",
          "/dashboard/",
          "/platform/",
          "/school/",
          "/teacher/",
          "/student/",
          "/parent/",
          "/settings",
          "/settings/",
          "/forgot-password",
          "/reset-password",
          "/staff/",
          "/accept-staff-invite",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
