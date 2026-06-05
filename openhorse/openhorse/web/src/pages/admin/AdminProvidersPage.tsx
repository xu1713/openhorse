import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  CheckCircle,
  KeyRound,
  Plus,
  Power,
  Server,
  TestTube,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { api, type DomesticProvider } from "@/lib/api";
import { cn } from "@/lib/utils";

interface AddProviderForm {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

const EMPTY_FORM: AddProviderForm = {
  provider: "",
  apiKey: "",
  baseUrl: "https://api.deepseek.com",
  model: "",
};

function AddProviderModal({
  form,
  error,
  onChange,
  onClose,
  onSubmit,
}: {
  form: AddProviderForm;
  error: string;
  onChange(next: AddProviderForm): void;
  onClose(): void;
  onSubmit(): void;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-provider-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="add-provider-title" className="text-base font-semibold text-slate-950">
              添加渠道商
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              填写提供商、密钥、接口地址和默认模型后，会在渠道商管理中生成卡片。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-4 px-5 py-5">
          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            提供商
            <input
              value={form.provider}
              onChange={(event) => onChange({ ...form, provider: event.target.value })}
              placeholder="例如 DeepSeek"
              className="h-10 rounded border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none transition focus:border-slate-900"
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            API Key
            <input
              value={form.apiKey}
              onChange={(event) => onChange({ ...form, apiKey: event.target.value })}
              placeholder="sk-..."
              className="h-10 rounded border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none transition focus:border-slate-900"
              type="password"
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            Base URL
            <input
              value={form.baseUrl}
              onChange={(event) => onChange({ ...form, baseUrl: event.target.value })}
              placeholder="https://api.deepseek.com"
              className="h-10 rounded border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none transition focus:border-slate-900"
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium text-slate-700">
            模型
            <input
              value={form.model}
              onChange={(event) => onChange({ ...form, model: event.target.value })}
              placeholder="例如 deepseek-v4-flash"
              className="h-10 rounded border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none transition focus:border-slate-900"
            />
          </label>

          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <Button type="button" outlined onClick={onClose}>
            取消
          </Button>
          <Button type="submit">
            <Plus className="h-4 w-4" />
            添加
          </Button>
        </div>
      </form>
    </div>
  );
}

function ProviderToggle({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      className={cn(
        "inline-flex h-8 min-w-[72px] items-center justify-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition",
        enabled
          ? "border-green-300 bg-green-50 text-green-700 hover:bg-green-100"
          : "border-slate-300 bg-slate-50 text-slate-500 hover:bg-slate-100",
      )}
    >
      <Power className="h-3.5 w-3.5" />
      {enabled ? "开启" : "关闭"}
    </button>
  );
}

export default function AdminProvidersPage() {
  const [providers, setProviders] = useState<DomesticProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<AddProviderForm>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [busyProviderId, setBusyProviderId] = useState<string | null>(null);

  const enabledCount = useMemo(
    () => providers.filter((provider) => provider.enabled).length,
    [providers],
  );

  const loadProviders = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getAdminDomesticProviders();
      setProviders(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载渠道商失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const resetModal = () => {
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(false);
  };

  const handleAddProvider = async () => {
    const providerName = form.provider.trim();
    const apiKey = form.apiKey.trim();
    const baseUrl = form.baseUrl.trim().replace(/\/+$/, "");
    const model = form.model.trim();

    if (!providerName || !apiKey || !baseUrl || !model) {
      setFormError("请完整填写提供商、API Key、Base URL 和模型。");
      return;
    }

    try {
      await api.createAdminProvider({
        provider: providerName,
        apiKey,
        baseUrl,
        model,
      });
      resetModal();
      await loadProviders();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "添加渠道商失败");
    }
  };

  const toggleProvider = async (provider: DomesticProvider) => {
    try {
      setBusyProviderId(provider.id);
      if (provider.enabled) {
        await api.disableAdminProvider(provider.id);
      } else {
        await api.enableAdminProvider(provider.id);
      }
      await loadProviders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新渠道商状态失败");
    } finally {
      setBusyProviderId(null);
    }
  };

  const handleTest = async (id: string) => {
    try {
      setBusyProviderId(id);
      const result = await api.testAdminProvider(id);
      if (!result.ok) {
        throw new Error(result.message || "测试连接失败");
      }
      await loadProviders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "测试连接失败");
    } finally {
      setBusyProviderId(null);
    }
  };

  const getStatusLabel = (status: DomesticProvider["status"]) => {
    const labels: Record<DomesticProvider["status"], string> = {
      completed: "已完成",
      developing: "开发中",
      disabled: "已禁用",
    };
    return labels[status];
  };

  const getStatusColor = (status: DomesticProvider["status"]) => {
    const colors: Record<DomesticProvider["status"], string> = {
      completed: "border-green-300 bg-green-50 text-green-700",
      developing: "border-blue-300 bg-blue-50 text-blue-700",
      disabled: "border-red-300 bg-red-50 text-red-700",
    };
    return colors[status];
  };

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">渠道商管理</h1>
          <p className="mt-2 text-sm text-slate-600">
            管理接入的大模型渠道、接口地址、默认模型和启停状态。
          </p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
            <span className="rounded border border-slate-200 bg-white px-2 py-1">
              共 {providers.length} 个渠道商
            </span>
            <span className="rounded border border-green-200 bg-green-50 px-2 py-1 text-green-700">
              已开启 {enabledCount} 个
            </span>
          </div>
        </div>

        <Button onClick={() => setModalOpen(true)} className="shrink-0">
          <Plus className="h-4 w-4" />
          添加渠道商
        </Button>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          加载中...
        </div>
      ) : providers.length === 0 ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-center">
          <Server className="mb-3 h-8 w-8 text-slate-300" />
          <div className="text-sm font-medium text-slate-600">暂无渠道商</div>
          <p className="mt-1 text-xs text-slate-400">点击右上角添加第一个大模型渠道。</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {providers.map((provider) => (
            <div
              key={provider.id}
              className={cn(
                "relative rounded-lg border bg-white p-5 shadow-sm transition",
                provider.enabled
                  ? "border-slate-200 hover:border-slate-300 hover:shadow"
                  : "border-slate-200 opacity-75",
              )}
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-lg font-semibold text-slate-900">
                      {provider.displayName}
                    </h3>
                    <span
                      className={cn(
                        "rounded border px-2 py-1 text-xs font-medium",
                        getStatusColor(provider.status),
                      )}
                    >
                      {getStatusLabel(provider.status)}
                    </span>
                    {provider.enabled ? (
                      <span className="inline-flex items-center gap-1 text-xs text-green-700">
                        <CheckCircle className="h-3.5 w-3.5" />
                        已开启
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <XCircle className="h-3.5 w-3.5" />
                        已关闭
                      </span>
                    )}
                  </div>
                  <div className="grid gap-2 text-sm text-slate-600">
                    <div className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-slate-400" />
                      <span className="font-medium text-slate-700">提供商:</span>
                      <span className="truncate">{provider.vendor}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                      <Wrench className="h-4 w-4 text-slate-400" />
                      <span className="font-medium text-slate-700">Base URL:</span>
                      <code className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-xs text-red-600">
                        {provider.baseUrl}
                      </code>
                    </div>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-slate-400" />
                      <span className="font-medium text-slate-700">API Key:</span>
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                        {provider.apiKeyConfigured ? "已配置" : "未配置"}
                      </code>
                    </div>
                  </div>
                </div>

                <ProviderToggle
                  enabled={provider.enabled}
                  onToggle={() => toggleProvider(provider)}
                />
              </div>

              <div className="mb-4">
                <h4 className="mb-2 text-sm font-semibold text-slate-700">模型</h4>
                <div className="grid gap-2">
                  {provider.models.map((model) => (
                    <div
                      key={model.id}
                      className="rounded border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="text-sm font-medium text-slate-900">{model.name}</div>
                      <code className="mt-1 inline-block rounded bg-white px-1.5 py-0.5 text-xs text-slate-800">
                        {model.model}
                      </code>
                      <div className="mt-1 text-xs text-slate-500">{model.description}</div>
                      {(model.supportsTools || model.supportsVision || model.supportsReasoning) && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {model.supportsTools && (
                            <span className="rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                              工具调用
                            </span>
                          )}
                          {model.supportsVision && (
                            <span className="rounded bg-purple-100 px-2 py-0.5 text-xs text-purple-700">
                              视觉理解
                            </span>
                          )}
                          {model.supportsReasoning && (
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                              推理能力
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <Button
                  onClick={() => handleTest(provider.id)}
                  disabled={!provider.apiKeyConfigured || busyProviderId === provider.id}
                  className="flex items-center gap-2 rounded border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <TestTube className="h-3 w-3" />
                  测试连接
                </Button>

                <Button className="flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50">
                  <Wrench className="h-3 w-3" />
                  配置
                </Button>

                {provider.lastTestedAt && (
                  <span className="ml-auto text-xs text-slate-500">
                    最近测试: {new Date(provider.lastTestedAt).toLocaleString("zh-CN")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <AddProviderModal
          form={form}
          error={formError}
          onChange={(next) => {
            setForm(next);
            if (formError) setFormError("");
          }}
          onClose={resetModal}
          onSubmit={handleAddProvider}
        />
      )}
    </div>
  );
}
