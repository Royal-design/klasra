"use client";

import * as React from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import type { PresignUploadResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const DOC_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".txt", ".docx", ".pptx"];
const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"];
const MAX_DOC_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export interface AttachmentUploaderProps {
  /** Base path without /api/v1, e.g. /offerings/{oid}/lessons/{lid}/attachments */
  uploadPath: string;
  allowVideo?: boolean;
  onUploaded: () => void;
  label?: string;
}

function putFileWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Direct upload failed with HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during direct upload."));
    xhr.send(file);
  });
}

export function AttachmentUploader({
  uploadPath,
  allowVideo = false,
  onUploaded,
  label,
}: AttachmentUploaderProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [progress, setProgress] = React.useState<number | null>(null);

  const allowed = allowVideo
    ? [...DOC_EXTENSIONS, ...VIDEO_EXTENSIONS]
    : DOC_EXTENSIONS;

  async function handleFile(file: File) {
    const ext = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
    if (!allowed.includes(ext)) {
      toast.error(`Unsupported file type (${ext}). Allowed: ${allowed.join(", ")}`);
      return;
    }
    const isVideo = VIDEO_EXTENSIONS.includes(ext);
    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_DOC_BYTES;
    if (file.size > maxBytes) {
      toast.error(
        `File exceeds the ${isVideo ? "50 MB video" : "10 MB document"} limit.`
      );
      return;
    }

    setIsUploading(true);
    setProgress(0);
    try {
      // Try presigned S3 upload first for lessons (when S3/B2 is enabled), fallback to multipart
      let uploadedViaPresign = false;
      if (allowVideo) {
        try {
          const presign = await apiRequest<PresignUploadResponse>(
            `${uploadPath}/presign`,
            {
              method: "POST",
              body: JSON.stringify({
                filename: file.name,
                size_bytes: file.size,
              }),
            }
          );
          await putFileWithProgress(
            presign.upload_url,
            file,
            presign.content_type,
            setProgress
          );
          await apiRequest(`${uploadPath}/complete`, {
            method: "POST",
            body: JSON.stringify({
              storage_key: presign.storage_key,
              original_filename: presign.original_filename,
            }),
          });
          uploadedViaPresign = true;
        } catch (err) {
          // 400/409 means local storage mode — fall back cleanly to multipart upload
          if (
            !(err instanceof ApiClientError) ||
            (err.status !== 400 && err.status !== 409 && err.status !== 501)
          ) {
            throw err;
          }
        }
      }

      if (!uploadedViaPresign) {
        setProgress(50);
        const formData = new FormData();
        formData.append("file", file);
        await apiRequest(uploadPath, {
          method: "POST",
          body: formData,
        });
        setProgress(100);
      }

      toast.success(`Uploaded "${file.name}".`);
      onUploaded();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Upload failed."
      );
    } finally {
      setIsUploading(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
      onClick={() => !isUploading && inputRef.current?.click()}
      className={cn(
        "flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-4 text-center transition-colors cursor-pointer",
        isDragging && "border-primary bg-primary/10",
        isUploading && "pointer-events-none opacity-75"
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={allowed.join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      {isUploading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <p className="text-xs font-semibold text-foreground">
            Uploading{progress !== null ? ` (${progress}%)` : "..."}
          </p>
          {progress !== null && (
            <div className="mt-1 h-1.5 w-40 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <Upload className="h-4 w-4 text-muted-foreground" />
          <p className="text-xs font-semibold text-foreground">
            {label ||
              (allowVideo
                ? "Drop or click to upload PDF, slides, image (10 MB) or video (50 MB)"
                : "Drop or click to attach PDF, image, or document (10 MB max)")}
          </p>
        </>
      )}
    </div>
  );
}
