"use client";

import * as React from "react";
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import type { DownloadUrlResponse, StoredFileSummary } from "@/lib/types";

interface DocxPreviewBlock {
  type: "heading" | "paragraph" | "table";
  level?: number;
  text?: string;
  rows?: string[][];
}

interface DocumentPreviewResponse {
  file_id: string;
  original_filename: string;
  content_type: string;
  kind: "docx" | "text" | "unsupported";
  blocks: DocxPreviewBlock[];
  text: string | null;
  truncated: boolean;
}

type PreviewKind = "pdf" | "image" | "docx" | "text" | "video" | "unsupported";

function detectPreviewKind(file: StoredFileSummary): PreviewKind {
  const ct = (file.content_type || "").toLowerCase();
  const name = (file.original_filename || "").toLowerCase();
  if (ct.startsWith("video/")) return "video";
  if (ct === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (
    ct.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|svg)$/.test(name)
  ) {
    return "image";
  }
  if (
    ct ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  ) {
    return "docx";
  }
  if (ct.startsWith("text/") || /\.(txt|csv|md)$/.test(name)) {
    return "text";
  }
  return "unsupported";
}

function getEmbedUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "youtube.com" || host === "www.youtube.com") {
      const id =
        parsed.searchParams.get("v") ||
        parsed.pathname.split("/embed/")[1]?.split("/")[0] ||
        parsed.pathname.split("/shorts/")[1]?.split("/")[0];
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = parsed.pathname.split("/").filter(Boolean).pop();
      return id && /^\d+$/.test(id)
        ? `https://player.vimeo.com/video/${id}`
        : null;
    }
    if (host === "loom.com" || host === "www.loom.com") {
      const id =
        parsed.pathname.split("/share/")[1]?.split("/")[0] ||
        parsed.pathname.split("/embed/")[1]?.split("/")[0];
      return id ? `https://www.loom.com/embed/${id}` : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function VideoEmbed({ url, title }: { url: string; title?: string }) {
  const embedUrl = React.useMemo(() => getEmbedUrl(url), [url]);

  if (!embedUrl) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        Open external video
      </a>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-black aspect-video w-full">
      <iframe
        src={embedUrl}
        title={title || "Lesson video"}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="h-full w-full"
      />
    </div>
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileAttachmentList({
  files,
}: {
  files: StoredFileSummary[];
}) {
  const [playingFileId, setPlayingFileId] = React.useState<string | null>(null);
  const [videoSrc, setVideoSrc] = React.useState<string | null>(null);
  const [loadingId, setLoadingId] = React.useState<string | null>(null);

  // Universal preview modal state
  const [previewFile, setPreviewFile] = React.useState<StoredFileSummary | null>(null);
  const [previewKind, setPreviewKind] = React.useState<PreviewKind>("unsupported");
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<DocumentPreviewResponse | null>(
    null
  );
  const [previewLoading, setPreviewLoading] = React.useState(false);

  if (files.length === 0) return null;

  async function handlePlayVideo(file: StoredFileSummary) {
    if (playingFileId === file.id) {
      setPlayingFileId(null);
      setVideoSrc(null);
      return;
    }
    setLoadingId(file.id);
    try {
      const res = await apiRequest<DownloadUrlResponse>(
        `/files/${file.id}/download-url?inline=true`
      );
      setVideoSrc(res.url);
      setPlayingFileId(file.id);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not load video."
      );
    } finally {
      setLoadingId(null);
    }
  }

  async function handlePreview(file: StoredFileSummary) {
    const kind = detectPreviewKind(file);
    setPreviewFile(file);
    setPreviewKind(kind);
    setPreviewUrl(null);
    setPreviewDoc(null);
    setPreviewLoading(true);
    try {
      if (kind === "pdf" || kind === "image" || kind === "video") {
        const res = await apiRequest<DownloadUrlResponse>(
          `/files/${file.id}/download-url?inline=true`
        );
        setPreviewUrl(res.url);
      } else if (kind === "docx" || kind === "text") {
        const doc = await apiRequest<DocumentPreviewResponse>(
          `/files/${file.id}/preview`
        );
        setPreviewDoc(doc);
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : "Could not load file preview."
      );
      setPreviewFile(null);
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleDownload(file: StoredFileSummary) {
    setLoadingId(file.id);
    try {
      const res = await apiRequest<DownloadUrlResponse>(
        `/files/${file.id}/download-url`
      );
      window.open(res.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not download file."
      );
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <>
      <div className="space-y-2">
        {files.map((file) => {
          const kind = detectPreviewKind(file);
          const isVideo = kind === "video";
          const isImage = kind === "image";
          const canPreview = kind !== "unsupported" && !isVideo;
          const isPlaying = playingFileId === file.id && videoSrc;
          return (
            <div
              key={file.id}
              className="rounded-xl border border-border bg-background/60 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {isVideo ? (
                    <Film className="h-4 w-4 shrink-0 text-primary" />
                  ) : isImage ? (
                    <ImageIcon className="h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {file.original_filename}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {formatBytes(file.size_bytes)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isVideo && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={loadingId === file.id}
                      onClick={() => handlePlayVideo(file)}
                    >
                      {loadingId === file.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      {isPlaying ? "Hide" : "Play"}
                    </Button>
                  )}
                  {canPreview && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handlePreview(file)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Download ${file.original_filename}`}
                    disabled={loadingId === file.id}
                    onClick={() => handleDownload(file)}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              {isPlaying && (
                <div className="mt-2.5 overflow-hidden rounded-lg bg-black">
                  <video
                    src={videoSrc}
                    controls
                    className="max-h-80 w-full"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Universal In-Browser File Preview Modal */}
      <Dialog
        open={previewFile !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewFile(null);
            setPreviewUrl(null);
            setPreviewDoc(null);
          }
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader className="pr-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <DialogTitle className="truncate text-base">
                  {previewFile?.original_filename}
                </DialogTitle>
                <DialogDescription className="font-mono text-xs">
                  {previewFile ? formatBytes(previewFile.size_bytes) : ""}
                </DialogDescription>
              </div>
              {previewFile && (
                <div className="flex items-center gap-2">
                  {previewUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      asChild
                    >
                      <a
                        href={previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Tab
                      </a>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownload(previewFile)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          <div className="mt-4">
            {previewLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Loading preview...
              </div>
            ) : previewKind === "pdf" && previewUrl ? (
              <iframe
                src={previewUrl}
                title={previewFile?.original_filename || "PDF preview"}
                className="h-[72vh] w-full rounded-xl border border-border bg-white"
              />
            ) : previewKind === "image" && previewUrl ? (
              <div className="flex max-h-[72vh] items-center justify-center overflow-auto rounded-xl border border-border bg-muted/30 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt={previewFile?.original_filename || "Image preview"}
                  className="max-h-[68vh] max-w-full rounded-lg object-contain"
                />
              </div>
            ) : previewKind === "docx" && previewDoc ? (
              <div className="max-h-[70vh] space-y-3 overflow-y-auto rounded-xl border border-border bg-background p-6 text-sm leading-relaxed text-foreground">
                {previewDoc.blocks.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    This Word document contains no readable text content. Use Download
                    to view images or drawings.
                  </p>
                ) : (
                  previewDoc.blocks.map((block, idx) => {
                    if (block.type === "heading") {
                      return (
                        <h3
                          key={idx}
                          className={
                            block.level === 1
                              ? "pt-2 font-display text-lg font-bold text-foreground"
                              : block.level === 2
                                ? "pt-1.5 font-display text-base font-bold text-foreground"
                                : "pt-1 font-display text-sm font-semibold text-foreground"
                          }
                        >
                          {block.text}
                        </h3>
                      );
                    }
                    if (block.type === "table" && block.rows) {
                      return (
                        <div key={idx} className="overflow-x-auto py-1">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {block.rows.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? "bg-muted/60 font-semibold"
                                      : "border-t border-border"
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-border px-2.5 py-1.5 align-top whitespace-pre-wrap"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }
                    return (
                      <p key={idx} className="whitespace-pre-wrap text-foreground/90">
                        {block.text}
                      </p>
                    );
                  })
                )}
                {previewDoc.truncated && (
                  <p className="pt-2 text-xs italic text-muted-foreground">
                    Preview truncated for large document. Download the file to view
                    all pages.
                  </p>
                )}
              </div>
            ) : previewKind === "text" && previewDoc ? (
              <div className="max-h-[70vh] overflow-auto rounded-xl border border-border bg-muted/30 p-4">
                <pre className="whitespace-pre-wrap font-mono text-xs text-foreground">
                  {previewDoc.text}
                </pre>
                {previewDoc.truncated && (
                  <p className="mt-2 text-xs italic text-muted-foreground">
                    Preview truncated. Download to view the full file.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                In-browser preview is not available for this file type. Click{" "}
                <span className="font-semibold text-foreground">Download</span>{" "}
                above to open it on your device.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
