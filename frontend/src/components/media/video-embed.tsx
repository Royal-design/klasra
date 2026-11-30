"use client";

import * as React from "react";
import { Download, ExternalLink, FileText, Film, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import type { DownloadUrlResponse, StoredFileSummary } from "@/lib/types";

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
    <div className="space-y-2">
      {files.map((file) => {
        const isVideo = file.content_type.startsWith("video/");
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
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
  );
}
