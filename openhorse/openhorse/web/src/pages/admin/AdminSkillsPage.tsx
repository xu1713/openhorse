import { useState, useEffect, useRef, type ChangeEvent, type FormEvent } from "react";
import { Trash2, Send, Ban, X, Wrench, Upload } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { cn } from "@/lib/utils";
import { api, type PublishedSkill } from "@/lib/api";

const CATEGORIES = ["全部", "内容创作", "设计", "开发", "知识管理", "数据分析", "自动化"];

export default function AdminSkillsPage() {
  const [skills, setSkills] = useState<PublishedSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    title: "",
    description: "",
    category: "开发",
    version: "1.0.0",
    icon: "📦",
    author: "admin",
  });

  const loadSkills = async () => {
    try {
      setLoading(true);
      const data = await api.getAdminSkills();
      setSkills(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载智能体失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSkills();
  }, []);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleUploadSkill = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("请上传 .zip 格式的智能体压缩包");
      return;
    }

    try {
      setUploading(true);
      setError("");
      await api.uploadAdminSkill(file);
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "上传智能体失败");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.description.trim()) {
      setError("标题和描述不能为空");
      return;
    }

    try {
      setError("");
      if (editingId) {
        await api.updateAdminSkill(editingId, formData);
      } else {
        await api.createAdminSkill(formData);
      }
      setFormData({
        name: "",
        title: "",
        description: "",
        category: "开发",
        version: "1.0.0",
        icon: "📦",
        author: "admin",
      });
      setEditingId(null);
      setShowForm(false);
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    }
  };

  const handleEdit = (skill: PublishedSkill) => {
    setEditingId(skill.id);
    setFormData({
      name: skill.name,
      title: skill.title,
      description: skill.description,
      category: skill.category,
      version: skill.version,
      icon: skill.icon,
      author: skill.author,
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("确定要删除这个智能体吗？")) return;

    try {
      await api.deleteAdminSkill(id);
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handlePublish = async (id: string) => {
    try {
      await api.publishAdminSkill(id);
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "发布失败");
    }
  };

  const handleDisable = async (id: string) => {
    try {
      await api.disableAdminSkill(id);
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "禁用失败");
    }
  };

  const handleCancel = () => {
    setFormData({
      name: "",
      title: "",
      description: "",
      category: "开发",
      version: "1.0.0",
      icon: "📦",
      author: "admin",
    });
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
            智能体
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            管理智能体并发布到用户端智能体广场
          </p>
        </div>

        {!showForm && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip,application/x-zip-compressed"
              className="hidden"
              onChange={handleUploadSkill}
            />
            <Button
              onClick={handleUploadClick}
              disabled={uploading}
              className={cn(
                "flex items-center gap-2",
                "text-sm font-medium",
                "px-4 py-2 rounded-md",
                "bg-blue-600 text-white hover:bg-blue-700",
                "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-blue-600",
                "transition-colors shadow-sm",
              )}
            >
              <Upload className="h-4 w-4" />
              {uploading ? "上传中..." : "上传智能体"}
            </Button>
          </div>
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
              {editingId ? "编辑智能体" : "维护智能体"}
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  placeholder="智能体显示名称"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  名称标识
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="例如: frontend-design"
                  className={cn(
                    "w-full px-4 py-2.5 rounded-md",
                    "bg-white border border-slate-300",
                    "text-slate-950",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  分类
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className={cn(
                    "w-full px-4 py-2.5 rounded-md",
                    "bg-white border border-slate-300",
                    "text-slate-950",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                >
                  {CATEGORIES.filter((c) => c !== "全部").map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  版本
                </label>
                <input
                  type="text"
                  value={formData.version}
                  onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                  placeholder="1.0.0"
                  className={cn(
                    "w-full px-4 py-2.5 rounded-md",
                    "bg-white border border-slate-300",
                    "text-slate-950",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  图标 (Emoji)
                </label>
                <input
                  type="text"
                  value={formData.icon}
                  onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                  placeholder="📦"
                  className={cn(
                    "w-full px-4 py-2.5 rounded-md",
                    "bg-white border border-slate-300",
                    "text-slate-950",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  作者
                </label>
                <input
                  type="text"
                  value={formData.author}
                  onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                  className={cn(
                    "w-full px-4 py-2.5 rounded-md",
                    "bg-white border border-slate-300",
                    "text-slate-950",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                描述
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
                rows={4}
                placeholder="详细描述智能体的功能和用途"
                className={cn(
                  "w-full px-4 py-2.5 rounded-md",
                  "bg-white border border-slate-300",
                  "text-slate-950",
                  "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                  "transition-all resize-none",
                )}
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

      {/* Skills Grid - Plaza Card Style */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <div className="text-sm">
            加载中...
          </div>
        </div>
      ) : skills.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center py-16 rounded-lg",
            "border border-slate-200 bg-white",
          )}
        >
          <div className="text-sm text-slate-400">
            暂无智能体
          </div>
          <p className="mt-2 text-xs text-slate-400">
            点击上方"上传智能体"按钮，上传包含 SKILL.md 的 .zip 压缩包
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {skills.map((skill) => (
            <div
              key={skill.id}
              className={cn(
                "group relative p-5 rounded-lg",
                "border border-slate-200 bg-white shadow-sm",
                "hover:border-slate-300 hover:shadow-md",
                "transition-all duration-200",
              )}
            >
              {/* Icon & Category */}
              <div className="mb-3 flex items-start justify-between">
                <div className="text-3xl">{skill.icon || "📦"}</div>
                <span
                  className={cn(
                    "px-2 py-1 border text-xs font-medium rounded",
                    getStatusColor(skill.status),
                  )}
                >
                  {getStatusLabel(skill.status)}
                </span>
              </div>

              {/* Title & Version */}
              <div className="mb-2">
                <h3 className="text-base font-semibold text-slate-900">
                  {skill.title} <span className="text-xs text-slate-500">v{skill.version}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {skill.name}
                </p>
              </div>

              {/* Category Tag */}
              <div className="mb-3">
                <span className="inline-block px-2 py-0.5 border border-slate-200 bg-slate-50 text-xs text-slate-600 rounded">
                  {skill.category}
                </span>
              </div>

              {/* Description */}
              <p className="mb-4 text-sm leading-relaxed text-slate-700 line-clamp-2">
                {skill.description}
              </p>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span>{skill.author}</span>
                  <span>{skill.subscriberCount} 人订阅</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-4 flex flex-wrap gap-2">
                {skill.status !== "published" && (
                  <Button
                    onClick={() => handlePublish(skill.id)}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5",
                      "text-xs font-medium",
                      "px-3 py-1.5 rounded border border-green-300 bg-green-50",
                      "hover:bg-green-100 transition-colors text-green-700",
                    )}
                  >
                    <Send className="h-3 w-3" />
                    发布
                  </Button>
                )}

                {skill.status === "published" && (
                  <Button
                    onClick={() => handleDisable(skill.id)}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5",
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
                  onClick={() => handleEdit(skill)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5",
                    "text-xs font-medium",
                    "px-3 py-1.5 rounded border border-slate-300 bg-white",
                    "hover:bg-slate-50 transition-colors text-slate-700",
                  )}
                >
                  <Wrench className="h-3 w-3" />
                  维护
                </Button>

                <Button
                  onClick={() => handleDelete(skill.id)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5",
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
          ))}
        </div>
      )}
    </div>
  );
}
