import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";

interface AnnouncementModalProps {
  onClose: () => void;
}

export function AnnouncementModal({ onClose }: AnnouncementModalProps) {
  const [announcement, setAnnouncement] = useState<{
    id: string;
    title: string;
    content: string;
    createdAt: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadAnnouncement = async () => {
      try {
        const response = await api.getLatestAnnouncement();
        if (response.announcement || response.id) {
          // Handle both response formats
          setAnnouncement({
            id: response.id || response.announcement?.id || "",
            title: response.title || response.announcement?.title || "",
            content: response.content || response.announcement?.content || "",
            createdAt: response.createdAt || response.announcement?.createdAt || "",
          });
        } else {
          onClose();
        }
      } catch (err) {
        console.error("Failed to load announcement:", err);
        onClose();
      } finally {
        setLoading(false);
      }
    };

    loadAnnouncement();
  }, [onClose]);

  if (loading) {
    return null;
  }

  if (!announcement) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={cn(
          "relative w-full max-w-2xl mx-4",
          "border border-current/20 bg-background-base/95 backdrop-blur-sm",
          "p-8",
        )}
        style={{
          background: "var(--component-sidebar-background)",
          clipPath: "var(--component-sidebar-clip-path)",
          borderImage: "var(--component-sidebar-border-image)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <Button
          ghost
          size="icon"
          onClick={onClose}
          aria-label="关闭"
          className="absolute top-4 right-4 text-midground/70 hover:text-midground"
        >
          <X className="h-5 w-5" />
        </Button>

        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="font-mondwest text-[0.65rem] tracking-[0.15em] uppercase px-2 py-1 border border-current/30 bg-current/10 text-midground/80">
              系统公告
            </div>
            <div className="font-mondwest text-[0.6rem] tracking-[0.05em] opacity-40">
              {announcement.createdAt && new Date(announcement.createdAt).toLocaleString("zh-CN")}
            </div>
          </div>
          <h2 className="font-mondwest text-[1.2rem] tracking-[0.05em] text-midground">
            {announcement.title}
          </h2>
        </div>

        {/* Content */}
        <div
          className={cn(
            "mb-8 px-4 py-6",
            "border border-current/10 bg-black/20",
            "font-mondwest text-[0.85rem] leading-relaxed tracking-[0.02em] text-midground/90",
            "whitespace-pre-wrap",
          )}
        >
          {announcement.content}
        </div>

        {/* Footer */}
        <div className="flex justify-end">
          <Button
            onClick={onClose}
            className={cn(
              "font-mondwest text-[0.75rem] tracking-[0.1em] uppercase",
              "px-8 py-2.5 border border-current/30 bg-current/10",
              "hover:bg-current/20 transition-colors",
            )}
          >
            我知道了
          </Button>
        </div>
      </div>
    </div>
  );
}
