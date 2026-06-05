import { useState, useEffect, type FormEvent } from "react";
import { Plus, Edit, Trash2, Send, Ban, X } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { cn } from "@/lib/utils";
import { api, type Announcement } from "@/lib/api";

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({ title: "", content: "" });
  const [showForm, setShowForm] = useState(false);

  const loadAnnouncements = async () => {
    try {
      setLoading(true);
      const data = await api.getAdminAnnouncements();
      setAnnouncements(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载公告失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.content.trim()) {
      setError("标题和内容不能为空");
      return;
    }

    try {
      setError("");
      if (editingId) {
        await api.updateAdminAnnouncement(editingId, formData);
      } else {
        await api.createAdminAnnouncement({ ...formData, status: "draft" });
      }
      setFormData({ title: "", content: "" });
      setEditingId(null);
      setShowForm(false);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    }
  };

  const handleEdit = (announcement: Announcement) => {
    setEditingId(announcement.id);
    setFormData({ title: announcement.title, content: announcement.content });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("确定要删除这条公告吗？")) return;

    try {
      await api.deleteAdminAnnouncement(id);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handlePublish = async (id: string) => {
    try {
      await api.publishAdminAnnouncement(id);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "发布失败");
    }
  };

  const handleDisable = async (id: string) => {
    try {
      await api.disableAdminAnnouncement(id);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "禁用失败");
    }
  };

  const handleCancel = () => {
    setFormData({ title: "", content: "" });
    setEditingId(null);
    setShowForm(false);
    setError("");
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      draft: "草稿",
      published: "已发布",
      disabled: "已禁用",
    };
    return labels[status] || status;
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      draft: "text-yellow-700 border-yellow-300 bg-yellow-50",
      published: "text-green-700 border-green-300 bg-green-50",
      disabled: "text-red-700 border-red-300 bg-red-50",
    };
    return colors[status] || "text-slate-700 border-slate-300 bg-slate-50";
  };

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            发布公告
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            管理系统公告，用户登录时显示最新发布的公告
          </p>
        </div>

        {!showForm && (
          <Button
            onClick={() => setShowForm(true)}
            className={cn(
              "flex items-center gap-2",
              "text-sm font-medium",
              "px-4 py-2 rounded-md",
              "bg-blue-600 text-white hover:bg-blue-700",
              "transition-colors shadow-sm",
            )}
          >
            <Plus className="h-4 w-4" />
            新建公告
          </Button>
        )}
      </div>

      {error && (
        <div
          className={cn(
            "mb-4 px-4 py-3 rounded-md",
            "border border-red-300 bg-red-50",
            "text-sm text-red-700",
          )}
        >
          {error}
        </div>
      )}

      {/* Create/Edit Form */}
      {showForm && (
        <div
          className={cn(
            "mb-6 p-6 rounded-lg",
            "border border-slate-200 bg-white shadow-sm",
          )}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingId ? "编辑公告" : "新建公告"}
            </h2>
            <Button
              ghost
              size="icon"
              onClick={handleCancel}
              className="text-slate-600 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                标题
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                required
                className={cn(
                  "w-full px-4 py-2.5 rounded-md",
                  "bg-white border border-slate-300",
                  "text-slate-950",
                  "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                  "transition-all",
                )}
                placeholder="请输入公告标题"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                内容
              </label>
              <textarea
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                required
                rows={6}
                className={cn(
                  "w-full px-4 py-2.5 rounded-md",
                  "bg-white border border-slate-300",
                  "text-slate-950",
                  "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                  "transition-all resize-none",
                )}
                placeholder="请输入公告内容"
              />
            </div>

            <div className="flex gap-3">
              <Button
                type="submit"
                className={cn(
                  "text-sm font-medium",
                  "px-6 py-2 rounded-md",
                  "bg-blue-600 text-white hover:bg-blue-700",
                  "transition-colors shadow-sm",
                )}
              >
                {editingId ? "保存修改" : "创建草稿"}
              </Button>
              <Button
                type="button"
                onClick={handleCancel}
                className={cn(
                  "text-sm font-medium",
                  "px-6 py-2 rounded-md border border-slate-300",
                  "bg-white text-slate-700 hover:bg-slate-50",
                  "transition-colors",
                )}
              >
                取消
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Announcements List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <div className="text-sm">
            加载中...
          </div>
        </div>
      ) : announcements.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center py-16 rounded-lg",
            "border border-slate-200 bg-white",
          )}
        >
          <div className="text-sm text-slate-400">
            暂无公告
          </div>
          <p className="mt-2 text-xs text-slate-400">点击上方"新建公告"按钮创建</p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.map((announcement) => (
            <div
              key={announcement.id}
              className={cn(
                "p-6 rounded-lg",
                "border border-slate-200 bg-white shadow-sm",
                "hover:border-slate-300 hover:shadow transition-all",
              )}
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {announcement.title}
                    </h3>
                    <span
                      className={cn(
                        "px-2 py-1 border text-xs font-medium rounded",
                        getStatusColor(announcement.status),
                      )}
                    >
                      {getStatusLabel(announcement.status)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                    {announcement.content}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <div className="text-xs text-slate-500">
                  创建: {new Date(announcement.createdAt).toLocaleString("zh-CN")}
                </div>

                <div className="flex items-center gap-2">
                  {announcement.status !== "published" && (
                    <Button
                      onClick={() => handlePublish(announcement.id)}
                      className={cn(
                        "flex items-center gap-2",
                        "text-xs font-medium",
                        "px-3 py-1.5 rounded border border-green-300 bg-green-50",
                        "hover:bg-green-100 transition-colors text-green-700",
                      )}
                    >
                      <Send className="h-3 w-3" />
                      发布
                    </Button>
                  )}

                  {announcement.status === "published" && (
                    <Button
                      onClick={() => handleDisable(announcement.id)}
                      className={cn(
                        "flex items-center gap-2",
                        "text-xs font-medium",
                        "px-3 py-1.5 rounded border border-yellow-300 bg-yellow-50",
                        "hover:bg-yellow-100 transition-colors text-yellow-700",
                      )}
                    >
                      <Ban className="h-3 w-3" />
                      禁用
                    </Button>
                  )}

                  <Button
                    onClick={() => handleEdit(announcement)}
                    className={cn(
                      "flex items-center gap-2",
                      "text-xs font-medium",
                      "px-3 py-1.5 rounded border border-slate-300 bg-white",
                      "hover:bg-slate-50 transition-colors text-slate-700",
                    )}
                  >
                    <Edit className="h-3 w-3" />
                    编辑
                  </Button>

                  <Button
                    onClick={() => handleDelete(announcement.id)}
                    className={cn(
                      "flex items-center gap-2",
                      "text-xs font-medium",
                      "px-3 py-1.5 rounded border border-red-300 bg-red-50",
                      "hover:bg-red-100 transition-colors text-red-700",
                    )}
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
