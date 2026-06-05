import { useState, useEffect, type FormEvent } from "react";
import { Plus, Trash2, Send, Ban, X, Wrench } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { cn } from "@/lib/utils";
import { api, type PublishedModel } from "@/lib/api";

const CATEGORIES = ["通用", "对话", "编程", "创作", "分析", "视觉", "推理"];
const CAPABILITY_OPTIONS = ["工具调用", "视觉理解", "推理能力", "长上下文", "多语言", "代码生成"];

export default function AdminModelsPage() {
  const [models, setModels] = useState<PublishedModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    provider: "",
    model: "",
    description: "",
    capabilities: [] as string[],
    icon: "🤖",
    category: "通用",
  });

  const loadModels = async () => {
    try {
      setLoading(true);
      const data = await api.getAdminModels();
      setModels(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载模型失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModels();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.provider.trim() || !formData.model.trim()) {
      setError("名称、提供商和模型标识不能为空");
      return;
    }

    try {
      setError("");
      if (editingId) {
        await api.updateAdminModel(editingId, formData);
      } else {
        await api.createAdminModel(formData);
      }
      setFormData({
        name: "",
        provider: "",
        model: "",
        description: "",
        capabilities: [],
        icon: "🤖",
        category: "通用",
      });
      setEditingId(null);
      setShowForm(false);
      await loadModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    }
  };

  const handleEdit = (model: PublishedModel) => {
    setEditingId(model.id);
    setFormData({
      name: model.name,
      provider: model.provider,
      model: model.model,
      description: model.description,
      capabilities: model.capabilities || [],
      icon: model.icon,
      category: model.category,
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("确定要删除这个模型吗？")) return;

    try {
      await api.deleteAdminModel(id);
      await loadModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  };

  const handlePublish = async (id: string) => {
    try {
      await api.publishAdminModel(id);
      await loadModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : "发布失败");
    }
  };

  const handleDisable = async (id: string) => {
    try {
      await api.disableAdminModel(id);
      await loadModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : "禁用失败");
    }
  };

  const handleCancel = () => {
    setFormData({
      name: "",
      provider: "",
      model: "",
      description: "",
      capabilities: [],
      icon: "🤖",
      category: "通用",
    });
    setEditingId(null);
    setShowForm(false);
    setError("");
  };

  const toggleCapability = (capability: string) => {
    setFormData((prev) => ({
      ...prev,
      capabilities: prev.capabilities.includes(capability)
        ? prev.capabilities.filter((c) => c !== capability)
        : [...prev.capabilities, capability],
    }));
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
      draft: "text-yellow-400 border-yellow-400/30 bg-yellow-400/10",
      published: "text-green-400 border-green-400/30 bg-green-400/10",
      disabled: "text-red-400 border-red-400/30 bg-red-400/10",
    };
    return colors[status] || "text-midground/60 border-current/30 bg-current/10";
  };

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-mondwest text-[1.2rem] tracking-[0.1em] uppercase text-midground">
            发布模型
          </h1>
          <p className="mt-2 font-mondwest text-[0.7rem] tracking-[0.05em] opacity-60">
            管理模型并发布到用户端模型广场
          </p>
        </div>

        {!showForm && (
          <Button
            onClick={() => setShowForm(true)}
            className={cn(
              "flex items-center gap-2",
              "font-mondwest text-[0.75rem] tracking-[0.1em] uppercase",
              "px-4 py-2 border border-current/30 bg-current/10",
              "hover:bg-current/20 transition-colors",
            )}
          >
            <Plus className="h-4 w-4" />
            新建模型
          </Button>
        )}
      </div>

      {error && (
        <div
          className={cn(
            "mb-4 px-4 py-3",
            "border border-red-500/30 bg-red-500/10",
            "font-mondwest text-[0.75rem] tracking-[0.05em] text-red-400",
          )}
        >
          {error}
        </div>
      )}

      {/* Create/Edit Form */}
      {showForm && (
        <div
          className={cn(
            "mb-6 p-6",
            "border border-current/20 bg-background-base/50",
          )}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-mondwest text-[0.9rem] tracking-[0.1em] uppercase text-midground">
              {editingId ? "编辑模型" : "新建模型"}
            </h2>
            <Button
              ghost
              size="icon"
              onClick={handleCancel}
              className="text-midground/70 hover:text-midground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                  模型名称
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  placeholder="Claude 4 Opus"
                  className={cn(
                    "w-full px-4 py-2.5",
                    "bg-black/40 border border-current/30",
                    "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                    "focus:outline-none focus:border-current/60",
                    "transition-colors",
                  )}
                />
              </div>

              <div>
                <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                  提供商
                </label>
                <input
                  type="text"
                  value={formData.provider}
                  onChange={(e) => setFormData({ ...formData, provider: e.target.value })}
                  required
                  placeholder="Anthropic"
                  className={cn(
                    "w-full px-4 py-2.5",
                    "bg-black/40 border border-current/30",
                    "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                    "focus:outline-none focus:border-current/60",
                    "transition-colors",
                  )}
                />
              </div>

              <div>
                <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                  模型标识
                </label>
                <input
                  type="text"
                  value={formData.model}
                  onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                  required
                  placeholder="claude-opus-4"
                  className={cn(
                    "w-full px-4 py-2.5",
                    "bg-black/40 border border-current/30",
                    "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                    "focus:outline-none focus:border-current/60",
                    "transition-colors",
                  )}
                />
              </div>

              <div>
                <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                  分类
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className={cn(
                    "w-full px-4 py-2.5",
                    "bg-black/40 border border-current/30",
                    "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                    "focus:outline-none focus:border-current/60",
                    "transition-colors",
                  )}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                  图标 (Emoji)
                </label>
                <input
                  type="text"
                  value={formData.icon}
                  onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                  placeholder="🤖"
                  className={cn(
                    "w-full px-4 py-2.5",
                    "bg-black/40 border border-current/30",
                    "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                    "focus:outline-none focus:border-current/60",
                    "transition-colors",
                  )}
                />
              </div>
            </div>

            <div>
              <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                描述
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                required
                rows={3}
                className={cn(
                  "w-full px-4 py-2.5",
                  "bg-black/40 border border-current/30",
                  "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
                  "focus:outline-none focus:border-current/60",
                  "transition-colors resize-none",
                )}
              />
            </div>

            <div>
              <label className="block font-mondwest text-[0.7rem] tracking-[0.1em] uppercase opacity-80 mb-2">
                能力标签
              </label>
              <div className="flex flex-wrap gap-2">
                {CAPABILITY_OPTIONS.map((capability) => (
                  <button
                    key={capability}
                    type="button"
                    onClick={() => toggleCapability(capability)}
                    className={cn(
                      "px-3 py-1.5 border font-mondwest text-[0.7rem] tracking-[0.1em] uppercase",
                      "transition-colors",
                      formData.capabilities.includes(capability)
                        ? "border-current/60 bg-current/20 text-midground"
                        : "border-current/20 bg-current/5 text-midground/60 hover:border-current/40",
                    )}
                  >
                    {capability}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-3">
              <Button
                type="submit"
                className={cn(
                  "font-mondwest text-[0.75rem] tracking-[0.1em] uppercase",
                  "px-6 py-2 border border-current/30 bg-current/10",
                  "hover:bg-current/20 transition-colors",
                )}
              >
                {editingId ? "保存修改" : "创建草稿"}
              </Button>
              <Button
                type="button"
                onClick={handleCancel}
                className={cn(
                  "font-mondwest text-[0.75rem] tracking-[0.1em] uppercase",
                  "px-6 py-2 border border-current/30 bg-transparent",
                  "hover:bg-current/10 transition-colors",
                )}
              >
                取消
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Models Grid - Plaza Card Style */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-midground/60">
          <div className="font-mondwest text-[0.7rem] tracking-[0.2em] uppercase">
            加载中...
          </div>
        </div>
      ) : models.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center py-16",
            "border border-current/20 bg-background-base/30",
          )}
        >
          <div className="font-mondwest text-[0.7rem] tracking-[0.2em] uppercase text-midground/40">
            暂无模型
          </div>
          <p className="mt-2 text-[0.7rem] opacity-40">点击上方"新建模型"按钮创建</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {models.map((model) => (
            <div
              key={model.id}
              className={cn(
                "group relative p-5",
                "border border-current/20 bg-background-base/30",
                "hover:border-current/40 hover:shadow-lg hover:shadow-current/5",
                "transition-all duration-200",
                "rounded-lg",
              )}
            >
              {/* Icon & Status */}
              <div className="mb-3 flex items-start justify-between">
                <div className="text-3xl">{model.icon || "🤖"}</div>
                <span
                  className={cn(
                    "px-2 py-1 border text-[0.6rem] tracking-[0.1em] uppercase rounded",
                    getStatusColor(model.status),
                  )}
                >
                  {getStatusLabel(model.status)}
                </span>
              </div>

              {/* Name & Provider */}
              <div className="mb-2">
                <h3 className="font-mondwest text-[0.9rem] tracking-[0.05em] text-midground">
                  {model.name}
                </h3>
                <p className="font-mondwest text-[0.65rem] tracking-[0.05em] opacity-50 mt-1">
                  {model.provider} / {model.model}
                </p>
              </div>

              {/* Category */}
              <div className="mb-3">
                <span className="inline-block px-2 py-0.5 border border-current/20 bg-current/5 text-[0.6rem] tracking-[0.1em] uppercase opacity-70 rounded">
                  {model.category}
                </span>
              </div>

              {/* Description */}
              <p className="mb-3 font-mondwest text-[0.75rem] leading-relaxed tracking-[0.02em] text-midground/80 line-clamp-2">
                {model.description}
              </p>

              {/* Capabilities */}
              {model.capabilities && model.capabilities.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-1">
                  {model.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="px-2 py-0.5 bg-current/10 text-[0.6rem] tracking-[0.05em] opacity-60 rounded"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-current/10 pt-3">
                <div className="text-[0.65rem] opacity-60">
                  {model.subscriberCount} 人订阅
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-4 flex flex-wrap gap-2">
                {model.status !== "published" && (
                  <Button
                    onClick={() => handlePublish(model.id)}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5",
                      "font-mondwest text-[0.65rem] tracking-[0.1em] uppercase",
                      "px-3 py-1.5 border border-green-500/30 bg-green-500/10",
                      "hover:bg-green-500/20 transition-colors text-green-400",
                    )}
                  >
                    <Send className="h-3 w-3" />
                    发布
                  </Button>
                )}

                {model.status === "published" && (
                  <Button
                    onClick={() => handleDisable(model.id)}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1.5",
                      "font-mondwest text-[0.65rem] tracking-[0.1em] uppercase",
                      "px-3 py-1.5 border border-yellow-500/30 bg-yellow-500/10",
                      "hover:bg-yellow-500/20 transition-colors text-yellow-400",
                    )}
                  >
                    <Ban className="h-3 w-3" />
                    禁用
                  </Button>
                )}

                <Button
                  onClick={() => handleEdit(model)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5",
                    "font-mondwest text-[0.65rem] tracking-[0.1em] uppercase",
                    "px-3 py-1.5 border border-current/30 bg-current/10",
                    "hover:bg-current/20 transition-colors",
                  )}
                >
                  <Wrench className="h-3 w-3" />
                  维护
                </Button>

                <Button
                  onClick={() => handleDelete(model.id)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5",
                    "font-mondwest text-[0.65rem] tracking-[0.1em] uppercase",
                    "px-3 py-1.5 border border-red-500/30 bg-red-500/10",
                    "hover:bg-red-500/20 transition-colors text-red-400",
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
