import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "transparent",
        }}
      >
        <svg
          width="180"
          height="180"
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect width="32" height="32" rx="8" fill="#059669" />
          <rect x="8.5" y="7.5" width="3.5" height="17" rx="1.25" fill="#FFFFFF" />
          <path
            d="M14 15.2L20.6 8.1C21.1 7.6 21.8 7.5 22.4 7.5H23.7L17.2 14.8L14 15.2Z"
            fill="#FFFFFF"
          />
          <path
            d="M14 16.5L17.5 16L24 24.5H20.1C19.5 24.5 18.9 24.2 18.5 23.7L14 16.5Z"
            fill="#A7F3D0"
          />
        </svg>
      </div>
    ),
    { ...size }
  );
}
