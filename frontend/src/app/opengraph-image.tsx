import { ImageResponse } from "next/og";

export const alt = "Klasra — Multi-School Secondary Learning & Parent Portal";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "linear-gradient(135deg, #061311 0%, #0B1F1A 48%, #0F2D24 100%)",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top Brand Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "14px",
                backgroundColor: "#059669",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "32px",
                fontWeight: 800,
                color: "#FFFFFF",
                boxShadow: "0 10px 30px rgba(5, 150, 105, 0.45)",
              }}
            >
              K
            </div>
            <div
              style={{
                fontSize: "36px",
                fontWeight: 800,
                letterSpacing: "-0.02em",
                color: "#FFFFFF",
              }}
            >
              Klasra
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 20px",
              borderRadius: "999px",
              border: "1px solid rgba(52, 211, 153, 0.35)",
              backgroundColor: "rgba(5, 150, 105, 0.16)",
              color: "#6EE7B7",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            Multi-School Secondary LMS
          </div>
        </div>

        {/* Hero Copy */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "960px",
          }}
        >
          <div
            style={{
              fontSize: "62px",
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            Modern Learning, Grading &amp; Verified Parent Visibility.
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#CBD5E1",
            }}
          >
            Course modules, video lessons, assignments, timed exams, and daily
            attendance — with strict per-school isolation.
          </div>
        </div>

        {/* Bottom Feature Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "14px" }}>
            {[
              "Tenant-Isolated Schools",
              "Modules & Timed Exams",
              "Multi-School Parent Portal",
            ].map((pill) => (
              <div
                key={pill}
                style={{
                  display: "flex",
                  padding: "10px 18px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(255, 255, 255, 0.08)",
                  border: "1px solid rgba(255, 255, 255, 0.14)",
                  fontSize: "18px",
                  fontWeight: 600,
                  color: "#E2E8F0",
                }}
              >
                {pill}
              </div>
            ))}
          </div>

          <div
            style={{
              fontSize: "20px",
              fontWeight: 600,
              color: "#34D399",
            }}
          >
            klasra.com
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
