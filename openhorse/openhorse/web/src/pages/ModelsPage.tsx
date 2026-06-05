import { useCallback, useEffect, useLayoutEffect, useState, useMemo } from "react";
import {
  Brain,
  ChevronDown,
  Cpu,
  DollarSign,
  Eye,
  RefreshCw,
  Settings2,
  Star,
  Wrench,
  X,
  Zap,
  Plus,
  Copy,
  Trash2,
  Calendar,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  AuxiliaryModelsResponse,
  AuxiliaryTaskAssignment,
  ModelsAnalyticsModelEntry,
  ModelsAnalyticsResponse,
} from "@/lib/api";
import { timeAgo, cn } from "@/lib/utils";
import { formatTokenCount } from "@/lib/format";
import { Button } from "@nous-research/ui/ui/components/button";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import { Stats } from "@nous-research/ui/ui/components/stats";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@nous-research/ui/ui/components/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useModalBehavior } from "@/hooks/useModalBehavior";
import { usePageHeader } from "@/contexts/usePageHeader";
import { useI18n } from "@/i18n";
import { PluginSlot } from "@/plugins";
import { ModelPickerDialog } from "@/components/ModelPickerDialog";

type TabType = "plaza" | "token";

// Must match _AUX_TASK_SLOTS in hermes_cli/web_server.py.
const AUX_TASKS: readonly { key: string; label: string; hint: string }[] = [
  { key: "vision", label: "视觉", hint: "图像分析" },
  { key: "web_extract", label: "网页提取", hint: "页面摘要" },
  { key: "compression", label: "压缩", hint: "上下文压缩" },
  { key: "session_search", label: "会话搜索", hint: "回忆查询" },
  { key: "skills_hub", label: "技能中心", hint: "技能搜索" },
  { key: "approval", label: "审批", hint: "智能自动审批" },
  { key: "mcp", label: "MCP", hint: "MCP 工具路由" },
  { key: "title_generation", label: "标题生成", hint: "会话标题" },
  { key: "curator", label: "策展", hint: "技能使用审查" },
] as const;

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatCost(n: number): string {
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(3)}`;
  if (n > 0) return `$${n.toFixed(4)}`;
  return "$0";
}

/** Short model name: strip vendor prefix like "openrouter/" or "anthropic/". */
function shortModelName(model: string): string {
  const slashIdx = model.indexOf("/");
  if (slashIdx > 0) return model.slice(slashIdx + 1);
  return model;
}

/** Extract vendor prefix from a model string like "anthropic/claude-opus-4.7" → "anthropic". */
function modelVendor(model: string, fallback?: string): string {
  const slashIdx = model.indexOf("/");
  if (slashIdx > 0) return model.slice(0, slashIdx);
  return fallback || "";
}

function TokenBar({
  input,
  output,
  cacheRead,
  reasoning,
}: {
  input: number;
  output: number;
  cacheRead: number;
  reasoning: number;
}) {
  const total = input + output + cacheRead + reasoning;
  if (total === 0) return null;

  const segments = [
    { value: cacheRead, color: "bg-blue-400/60", dotColor: "bg-blue-400", label: "Cache Read" },
    { value: reasoning, color: "bg-purple-400/60", dotColor: "bg-purple-400", label: "Reasoning" },
    { value: input, color: "bg-[#ffe6cb]/70", dotColor: "bg-[#ffe6cb]", label: "Input" },
    { value: output, color: "bg-emerald-500/70", dotColor: "bg-emerald-500", label: "Output" },
  ].filter((s) => s.value > 0);

  return (
    <div className="space-y-1.5">
      {/* Stacked bar — segments fill proportionally to their share of total */}
      <div className="relative flex min-h-[1.5rem] w-full items-stretch overflow-hidden">
        {segments.map((s, i) => (
          <div
            key={i}
            className={`${s.color} relative flex items-center transition-all duration-300`}
            style={{ width: `${(s.value / total) * 100}%` }}
          >
            {/* Stepped fill pattern overlay */}
            <div
              className="absolute inset-0 opacity-30"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(to right, transparent 0 0.4rem, currentColor 0.4rem calc(0.4rem + 1px))",
              }}
            />
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
        {segments.map((s, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${s.dotColor}`} />
            {s.label} {formatTokens(s.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

function CapabilityBadges({
  capabilities,
}: {
  capabilities: ModelsAnalyticsModelEntry["capabilities"];
}) {
  const hasAny =
    capabilities.supports_tools ||
    capabilities.supports_vision ||
    capabilities.supports_reasoning ||
    capabilities.model_family;
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {capabilities.supports_tools && (
        <span className="inline-flex items-center gap-1 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
          <Wrench className="h-2.5 w-2.5" /> Tools
        </span>
      )}
      {capabilities.supports_vision && (
        <span className="inline-flex items-center gap-1 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
          <Eye className="h-2.5 w-2.5" /> Vision
        </span>
      )}
      {capabilities.supports_reasoning && (
        <span className="inline-flex items-center gap-1 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-medium text-purple-600 dark:text-purple-400">
          <Brain className="h-2.5 w-2.5" /> Reasoning
        </span>
      )}
      {capabilities.model_family && (
        <span className="inline-flex items-center bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {capabilities.model_family}
        </span>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/*  Per-card "Use as" menu                                              */
/* ──────────────────────────────────────────────────────────────────── */

function UseAsMenu({
  provider,
  model,
  isMain,
  mainAuxTask,
  onAssigned,
}: {
  provider: string;
  model: string;
  /** True when this card's model+provider match config.yaml's main slot. */
  isMain: boolean;
  /** If this model is assigned to a specific aux task, that task's key. */
  mainAuxTask: string | null;
  onAssigned(): void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assign = async (
    scope: "main" | "auxiliary",
    task: string,
  ) => {
    if (!provider || !model) {
      setError("Missing provider/model");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.setModelAssignment({ scope, provider, model, task });
      onAssigned();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest?.("[data-use-as-menu]")) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="relative" data-use-as-menu>
      <Button
        size="sm"
        outlined
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className="text-[10px] h-6 px-2"
        prefix={busy ? <Spinner /> : null}
      >
        Use as <ChevronDown className="h-3 w-3" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-50 min-w-[220px] border border-border bg-card shadow-lg">
          <button
            type="button"
            onClick={() => assign("main", "")}
            disabled={busy}
            className="flex w-full items-center justify-between px-3 py-2 text-xs hover:bg-muted/50 disabled:opacity-40"
          >
            <span className="flex items-center gap-2">
              <Star className="h-3 w-3" />
              Main model
            </span>
            {isMain && (
              <span className="text-[9px] uppercase tracking-wider text-primary/80">
                current
              </span>
            )}
          </button>

          <div className="border-t border-border/50 px-3 py-1.5 text-[9px] uppercase tracking-wider text-muted-foreground">
            Auxiliary task
          </div>

          <button
            type="button"
            onClick={() => assign("auxiliary", "")}
            disabled={busy}
            className="flex w-full items-center justify-between px-3 py-1.5 text-xs hover:bg-muted/50 disabled:opacity-40"
          >
            <span>All auxiliary tasks</span>
          </button>

          {AUX_TASKS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => assign("auxiliary", t.key)}
              disabled={busy}
              className="flex w-full items-center justify-between px-3 py-1.5 text-xs hover:bg-muted/50 disabled:opacity-40"
            >
              <span>{t.label}</span>
              {mainAuxTask === t.key && (
                <span className="text-[9px] uppercase tracking-wider text-primary/80">
                  current
                </span>
              )}
            </button>
          ))}

          {error && (
            <div className="px-3 py-2 text-[10px] text-destructive border-t border-border/50">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/*  ModelCard                                                           */
/* ──────────────────────────────────────────────────────────────────── */

function ModelCard({
  entry,
  rank,
  main,
  aux,
  onAssigned,
  showTokens,
}: {
  entry: ModelsAnalyticsModelEntry;
  rank: number;
  main: { provider: string; model: string } | null;
  aux: AuxiliaryTaskAssignment[];
  onAssigned(): void;
  showTokens: boolean;
}) {
  const { t } = useI18n();
  const provider = entry.provider || modelVendor(entry.model);
  const totalTokens = entry.input_tokens + entry.output_tokens;
  const caps = entry.capabilities;

  const isMain =
    !!main &&
    main.provider === provider &&
    main.model === entry.model;

  // First aux task currently using this model (if any).
  const mainAuxTask =
    aux.find(
      (a) => a.provider === provider && a.model === entry.model,
    )?.task ?? null;

  return (
    <Card className={isMain ? "ring-1 ring-primary/40" : undefined}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground/50 text-xs font-mono">
                #{rank}
              </span>
              <CardTitle className="text-sm font-mono-ui truncate">
                {shortModelName(entry.model)}
              </CardTitle>
              {isMain && (
                <span className="inline-flex items-center gap-0.5 bg-primary/15 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-primary">
                  <Star className="h-2.5 w-2.5" /> main
                </span>
              )}
              {mainAuxTask && (
                <span className="inline-flex items-center bg-purple-500/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-purple-600 dark:text-purple-400">
                  aux · {mainAuxTask}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1">
              {provider && (
                <Badge tone="secondary" className="text-[9px]">
                  {provider}
                </Badge>
              )}
              {caps.context_window && caps.context_window > 0 && (
                <span className="text-[10px] text-muted-foreground">
                  {formatTokenCount(caps.context_window)} ctx
                </span>
              )}
              {caps.max_output_tokens && caps.max_output_tokens > 0 && (
                <span className="text-[10px] text-muted-foreground">
                  {formatTokenCount(caps.max_output_tokens)} out
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {showTokens ? (
              <div className="text-right">
                <div className="text-xs font-mono font-semibold">
                  {formatTokens(totalTokens)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {t.models.tokens}
                </div>
              </div>
            ) : (
              entry.sessions > 0 && (
                <div className="text-right">
                  <div className="text-xs font-mono font-semibold">
                    {entry.sessions}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {t.models.sessions}
                  </div>
                </div>
              )
            )}
            <UseAsMenu
              provider={provider}
              model={entry.model}
              isMain={isMain}
              mainAuxTask={mainAuxTask}
              onAssigned={onAssigned}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 pt-3">
        {showTokens && (
          <>
            <TokenBar
              input={entry.input_tokens}
              output={entry.output_tokens}
              cacheRead={entry.cache_read_tokens}
              reasoning={entry.reasoning_tokens}
            />

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="text-center">
                <div className="font-mono font-semibold">{entry.sessions}</div>
                <div className="text-[10px] text-muted-foreground">
                  {t.models.sessions}
                </div>
              </div>
              <div className="text-center">
                <div className="font-mono font-semibold">
                  {formatTokens(entry.avg_tokens_per_session)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {t.models.avgPerSession}
                </div>
              </div>
              <div className="text-center">
                <div className="font-mono font-semibold">
                  {entry.api_calls > 0 ? formatTokens(entry.api_calls) : "—"}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {t.models.apiCalls}
                </div>
              </div>
            </div>
          </>
        )}

        <div className="flex items-center justify-between text-[10px] text-muted-foreground border-t border-border/30 pt-2">
          <div className="flex items-center gap-3">
            {showTokens && entry.estimated_cost > 0 && (
              <span className="flex items-center gap-0.5">
                <DollarSign className="h-2.5 w-2.5" />
                {formatCost(entry.estimated_cost)}
              </span>
            )}
            {showTokens && entry.tool_calls > 0 && (
              <span className="flex items-center gap-0.5">
                <Zap className="h-2.5 w-2.5" />
                {entry.tool_calls} {t.models.toolCalls}
              </span>
            )}
          </div>
          {entry.last_used_at > 0 && (
            <span>{timeAgo(entry.last_used_at)}</span>
          )}
        </div>

        <CapabilityBadges capabilities={entry.capabilities} />
      </CardContent>
    </Card>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/*  Model Settings panel (top of page)                                  */
/* ──────────────────────────────────────────────────────────────────── */

type PickerTarget =
  | { kind: "main" }
  | { kind: "aux"; task: string };

function AuxiliaryTasksModal({
  aux,
  refreshKey,
  onSaved,
  onClose,
}: {
  aux: AuxiliaryModelsResponse | null;
  refreshKey: number;
  onSaved(): void;
  onClose(): void;
}) {
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const modalRef = useModalBehavior({ open: true, onClose });

  const resetAllAux = async () => {
    setConfirmReset(false);
    setResetBusy(true);
    try {
      await api.setModelAssignment({
        scope: "auxiliary",
        task: "__reset__",
        provider: "",
        model: "",
      });
      onSaved();
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/85 backdrop-blur-sm p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="aux-modal-title"
    >
      <div className="relative w-full max-w-2xl max-h-[80vh] border border-border bg-card shadow-2xl flex flex-col">
        <Button
          ghost
          size="icon"
          onClick={onClose}
          className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
          aria-label="关闭"
        >
          <X />
        </Button>

        <header className="p-5 pb-3 border-b border-border">
          <div className="flex items-center justify-between gap-3 pr-8">
            <h2
              id="aux-modal-title"
              className="font-display text-base tracking-wider uppercase"
            >
              辅助任务
            </h2>
            <Button
              size="sm"
              outlined
              onClick={() => setConfirmReset(true)}
              disabled={resetBusy}
              className="text-[10px] h-6"
              prefix={resetBusy ? <Spinner /> : null}
            >
              全部重置为自动
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground/80 mt-2">
            辅助任务负责处理视觉、会话搜索、上下文压缩等附属工作。
            <span className="font-mono">auto</span> 表示“使用主模型”。
            如需为特定任务指定更便宜或更快的模型,可以单独覆盖。
          </p>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-1">
          {AUX_TASKS.map((t) => {
            const cur = aux?.tasks.find((a) => a.task === t.key);
            const isAuto =
              !cur || cur.provider === "auto" || !cur.provider;
            return (
              <div
                key={t.key}
                className="flex items-center justify-between gap-3 px-3 py-2 border border-border/30 bg-card/50 hover:bg-muted/20 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-medium">{t.label}</span>
                    <span className="text-[10px] text-muted-foreground/60">
                      {t.hint}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate">
                    {isAuto
                      ? "auto (使用主模型)"
                      : `${cur?.provider} · ${cur?.model || "(提供商默认)"}`}
                  </div>
                </div>
                <Button
                  size="sm"
                  outlined
                  onClick={() => setPicker({ kind: "aux", task: t.key })}
                  className="text-[10px] h-6"
                >
                  更换
                </Button>
              </div>
            );
          })}
        </div>

        {picker && picker.kind === "aux" && (
          <ModelPickerDialog
            key={`picker-${refreshKey}`}
            loader={api.getModelOptions}
            alwaysGlobal
            title={`设置辅助任务:${
              AUX_TASKS.find((t) => t.key === picker.task)?.label ??
              picker.task
            }`}
            onApply={async ({ provider, model }) => {
              await api.setModelAssignment({
                scope: "auxiliary",
                task: picker.task,
                provider,
                model,
              });
              onSaved();
            }}
            onClose={() => setPicker(null)}
          />
        )}
        <ConfirmDialog
          open={confirmReset}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => void resetAllAux()}
          title="重置辅助模型"
          description="将所有辅助任务重置为“自动”?这会覆盖你已设置的所有逐任务覆盖。"
          destructive
          confirmLabel="全部重置"
          loading={resetBusy}
        />
      </div>
    </div>
  );
}

function ModelSettingsPanel({
  aux,
  refreshKey,
  onSaved,
}: {
  aux: AuxiliaryModelsResponse | null;
  refreshKey: number;
  onSaved(): void;
}) {
  const [auxModalOpen, setAuxModalOpen] = useState(false);
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  const mainProv = aux?.main.provider ?? "";
  const mainModel = aux?.main.model ?? "";

  const applyAssignment = async ({
    scope,
    task,
    provider,
    model,
  }: {
    scope: "main" | "auxiliary";
    task: string;
    provider: string;
    model: string;
  }) => {
    await api.setModelAssignment({ scope, task, provider, model });
    onSaved();
  };

  // Count how many aux tasks have overrides
  const auxOverrideCount = aux?.tasks.filter(
    (a) => a.provider && a.provider !== "auto",
  ).length ?? 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-sm">模型设置</CardTitle>
            <span className="text-[10px] text-muted-foreground">
              应用于新会话
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-3">
        {/* Main row */}
        <div className="flex items-center justify-between gap-3 bg-muted/20 border border-border/50 px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-0.5">
              <Star className="h-3 w-3 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wider">
                主模型
              </span>
            </div>
            <div className="text-xs font-mono text-muted-foreground truncate">
              {mainProv || "(未设置)"}
              {mainProv && mainModel && " · "}
              {mainModel || "(未设置)"}
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => setPicker({ kind: "main" })}
            className="text-xs"
          >
            更换
          </Button>
        </div>

        {/* Auxiliary tasks summary + open modal */}
        <div className="flex items-center justify-between gap-3 bg-muted/20 border border-border/50 px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-0.5">
              <Cpu className="h-3 w-3 text-muted-foreground" />
              <span className="text-xs font-medium uppercase tracking-wider">
                辅助任务
              </span>
            </div>
            <div className="text-xs font-mono text-muted-foreground truncate">
              {auxOverrideCount > 0
                ? `${auxOverrideCount} 项覆盖 · ${AUX_TASKS.length - auxOverrideCount} 项自动`
                : `${AUX_TASKS.length} 个任务 · 全部自动`}
            </div>
          </div>
          <Button
            size="sm"
            outlined
            onClick={() => setAuxModalOpen(true)}
            className="text-xs"
          >
            配置
          </Button>
        </div>

        {picker && (
          <ModelPickerDialog
            key={`picker-${refreshKey}`}
            loader={api.getModelOptions}
            alwaysGlobal
            title="设置主模型"
            onApply={async ({ provider, model }) => {
              await applyAssignment({
                scope: "main",
                task: "",
                provider,
                model,
              });
            }}
            onClose={() => setPicker(null)}
          />
        )}

        {auxModalOpen && (
          <AuxiliaryTasksModal
            aux={aux}
            refreshKey={refreshKey}
            onSaved={onSaved}
            onClose={() => setAuxModalOpen(false)}
          />
        )}
      </CardContent>
    </Card>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/*  Token Management                                                     */
/* ──────────────────────────────────────────────────────────────────── */

interface TokenItem {
  id: string;
  name: string;
  key: string;
  group: string;
  expiryDate: string;
  quota: number;
  usedQuota: number;
  unlimited: boolean;
  ipLimit: string;
  modelLimit: string[];
  createdAt: string;
  status: "active" | "disabled";
}

function AddTokenModal({ onClose, onAdd }: { onClose: () => void; onAdd: (token: TokenItem) => void }) {
  const modalRef = useModalBehavior({ open: true, onClose });
  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [expiryMode, setExpiryMode] = useState<"never" | "month" | "day" | "hour">("never");
  const [quota, setQuota] = useState(1);
  const [unlimited, setUnlimited] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim()) {
      alert("请输入名称");
      return;
    }
    setSaving(true);

    // 模拟保存（实际应该调用API）
    const newToken: TokenItem = {
      id: `token-${Date.now()}`,
      name: name.trim(),
      key: `sk-${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`,
      group: group.trim() || "默认为用户的分组",
      expiryDate: expiryMode === "never" ? "永不过期" : expiryDate,
      quota,
      usedQuota: 0,
      unlimited,
      ipLimit: "无限制",
      modelLimit: [],
      createdAt: new Date().toISOString(),
      status: "active",
    };

    setTimeout(() => {
      onAdd(newToken);
      setSaving(false);
      onClose();
    }, 500);
  };

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/85 backdrop-blur-sm p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-2xl max-h-[85vh] border border-border bg-card shadow-2xl flex flex-col">
        <Button
          ghost
          size="icon"
          onClick={onClose}
          className="absolute right-2 top-2 text-muted-foreground hover:text-foreground z-10"
          aria-label="关闭"
        >
          <X />
        </Button>

        <header className="p-5 pb-3 border-b border-border">
          <h2 className="font-display text-base tracking-wider">
            <span className="text-muted-foreground">新建</span> 创建新的令牌
          </h2>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* 基本信息 */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center">
                <Settings2 className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <h3 className="font-medium text-sm">基本信息</h3>
                <p className="text-xs text-muted-foreground">设置令牌的基本信息</p>
              </div>
            </div>

            <div className="space-y-3 pl-13">
              <div>
                <label className="text-xs font-medium">
                  名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="请输入名称"
                  className="mt-1 w-full px-3 py-2 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div>
                <label className="text-xs font-medium">令牌分组</label>
                <div className="mt-1 relative">
                  <select
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary appearance-none"
                  >
                    <option value="">令牌分组，默认为用户的分组</option>
                    <option value="CC 自营">CC 自营</option>
                    <option value="CC 自营 满血反力">CC 自营 满血反力</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                </div>
              </div>
            </div>
          </div>

          {/* 过期时间 */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-orange-500/10 flex items-center justify-center">
                <Calendar className="h-5 w-5 text-orange-500" />
              </div>
              <div>
                <h3 className="font-medium text-sm">过期时间 <span className="text-red-500">*</span></h3>
                <p className="text-xs text-muted-foreground">过期时间快捷设置</p>
              </div>
            </div>

            <div className="space-y-3 pl-13">
              <input
                type="datetime-local"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />

              <div className="flex gap-2">
                {[
                  { label: "永不过期", value: "never" },
                  { label: "一个月", value: "month" },
                  { label: "一天", value: "day" },
                  { label: "一小时", value: "hour" },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setExpiryMode(item.value as any)}
                    className={`px-3 py-1.5 text-xs border transition-colors ${
                      expiryMode === item.value
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border hover:bg-muted"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 额度设置 */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center">
                <DollarSign className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <h3 className="font-medium text-sm">额度设置</h3>
                <p className="text-xs text-muted-foreground">设置令牌可用额度和数量</p>
              </div>
            </div>

            <div className="space-y-3 pl-13">
              <div>
                <label className="text-xs font-medium">金额 <span className="text-red-500">*</span></label>
                <div className="mt-1 flex items-center">
                  <span className="px-3 py-2 bg-muted border border-r-0 border-border text-sm text-muted-foreground">$</span>
                  <input
                    type="number"
                    value={quota}
                    onChange={(e) => setQuota(Number(e.target.value))}
                    step="0.000001"
                    className="flex-1 px-3 py-2 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="unlimited"
                  checked={unlimited}
                  onChange={(e) => setUnlimited(e.target.checked)}
                  className="w-4 h-4"
                />
                <label htmlFor="unlimited" className="text-xs font-medium cursor-pointer">
                  无限额度
                </label>
              </div>

              <p className="text-xs text-muted-foreground">
                令牌的额度仅用于限制令牌本身的最大额度使用量，实际的使用受到账户的剩余额度限制
              </p>
            </div>
          </div>

          {/* 访问限制 */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center">
                <Settings2 className="h-5 w-5 text-purple-500" />
              </div>
              <div>
                <h3 className="font-medium text-sm">访问限制</h3>
                <p className="text-xs text-muted-foreground">设置令牌的访问限制</p>
              </div>
            </div>

            <div className="space-y-3 pl-13">
              <div>
                <label className="text-xs font-medium">模型限制列表</label>
                <div className="mt-1 text-xs text-muted-foreground">
                  留空则不限制模型
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-border flex justify-end gap-3">
          <Button outlined onClick={onClose} disabled={saving}>
            <X className="h-4 w-4" />
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={saving} prefix={saving ? <Spinner /> : null}>
            <Plus className="h-4 w-4" />
            提交
          </Button>
        </div>
      </div>
    </div>
  );
}

function TokenManagement() {
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchName, setSearchName] = useState("");
  const [searchKey, setSearchKey] = useState("");

  const handleAddToken = (token: TokenItem) => {
    setTokens([token, ...tokens]);
  };

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    // TODO: 显示复制成功提示
  };

  const handleToggleStatus = (id: string) => {
    setTokens(tokens.map(t =>
      t.id === id ? { ...t, status: t.status === "active" ? "disabled" : "active" } : t
    ));
  };

  const handleDelete = (id: string) => {
    if (confirm("确定要删除此令牌吗？")) {
      setTokens(tokens.filter(t => t.id !== id));
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Settings2 className="h-4 w-4" />
              令牌管理
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => setShowAddModal(true)}
                prefix={<Plus className="h-3 w-3" />}
              >
                添加令牌
              </Button>
              <Button size="sm" outlined>
                复制所有令牌
              </Button>
              <Button size="sm" outlined className="text-red-500 hover:text-red-600">
                删除所有令牌
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-3">
          <div className="flex gap-3">
            <div className="flex-1">
              <input
                type="text"
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
                placeholder="搜索关键字"
                className="w-full px-3 py-1.5 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex-1">
              <input
                type="text"
                value={searchKey}
                onChange={(e) => setSearchKey(e.target.value)}
                placeholder="密钥"
                className="w-full px-3 py-1.5 text-sm border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <Button size="sm">查询</Button>
            <Button size="sm" outlined>重置</Button>
          </div>
        </CardContent>
      </Card>

      {/* 令牌列表 */}
      {tokens.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 border-b border-border">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">
                      <input type="checkbox" className="w-3 h-3" />
                    </th>
                    <th className="px-3 py-2 text-left font-medium">名称</th>
                    <th className="px-3 py-2 text-left font-medium">状态</th>
                    <th className="px-3 py-2 text-left font-medium">剩余额度/总额度</th>
                    <th className="px-3 py-2 text-left font-medium">分组</th>
                    <th className="px-3 py-2 text-left font-medium">密钥</th>
                    <th className="px-3 py-2 text-left font-medium">可用模型</th>
                    <th className="px-3 py-2 text-left font-medium">IP限制</th>
                    <th className="px-3 py-2 text-left font-medium">创建时间</th>
                    <th className="px-3 py-2 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((token) => (
                    <tr key={token.id} className="border-b border-border hover:bg-muted/20">
                      <td className="px-3 py-2">
                        <input type="checkbox" className="w-3 h-3" />
                      </td>
                      <td className="px-3 py-2 font-medium">{token.name}</td>
                      <td className="px-3 py-2">
                        <Badge tone={token.status === "active" ? "success" : "secondary"}>
                          {token.status === "active" ? "已启用" : "已禁用"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <span className={token.unlimited ? "text-green-600" : ""}>
                          {token.unlimited ? "无限额度" : `${token.usedQuota}/${token.quota}`}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone="secondary" className="text-[10px]">
                          {token.group.split(" ")[0]}
                        </Badge>
                        {token.group.includes("满血反力") && (
                          <Badge tone="secondary" className="text-[10px] ml-1">
                            {token.group.split(" ").slice(1).join(" ")}
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <code className="text-[10px]">{token.key}</code>
                          <button
                            onClick={() => handleCopyKey(token.key)}
                            className="p-1 hover:bg-muted rounded"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2">{token.modelLimit.length > 0 ? token.modelLimit.join(", ") : "无限制"}</td>
                      <td className="px-3 py-2">{token.ipLimit}</td>
                      <td className="px-3 py-2">{new Date(token.createdAt).toLocaleString("zh-CN")}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => handleToggleStatus(token.id)}
                            className="px-2 py-1 text-[10px] border border-border hover:bg-muted rounded"
                          >
                            {token.status === "active" ? "禁用" : "启用"}
                          </button>
                          <button className="px-2 py-1 text-[10px] border border-border hover:bg-muted rounded">
                            编辑
                          </button>
                          <button
                            onClick={() => handleDelete(token.id)}
                            className="px-2 py-1 text-[10px] border border-red-500 text-red-500 hover:bg-red-50 dark:hover:bg-red-950 rounded"
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-12">
            <div className="flex flex-col items-center text-muted-foreground">
              <Settings2 className="h-8 w-8 mb-3 opacity-40" />
              <p className="text-sm font-medium">暂无令牌</p>
              <p className="text-xs mt-1 text-muted-foreground/60">
                点击"添加令牌"按钮创建新的令牌
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {showAddModal && (
        <AddTokenModal
          onClose={() => setShowAddModal(false)}
          onAdd={handleAddToken}
        />
      )}
    </div>
  );
}

function ModelPlaza() {
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [sortBy, setSortBy] = useState("随机");
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());

  const CATEGORIES = ["全部", "通用", "对话", "编程", "创作", "分析", "视觉", "推理"];
  const SORT_OPTIONS = ["随机", "热门", "最新"];

  useEffect(() => {
    const loadModels = async () => {
      try {
        setLoading(true);
        const data = await api.getPlazaModels();
        setModels(data);
        setError("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载模型失败");
      } finally {
        setLoading(false);
      }
    };

    loadModels();
  }, []);

  const handleSubscribe = async (modelId: string) => {
    try {
      if (subscribedIds.has(modelId)) {
        await api.unsubscribePlazaModel(modelId);
        setSubscribedIds((prev) => {
          const next = new Set(prev);
          next.delete(modelId);
          return next;
        });
      } else {
        await api.subscribePlazaModel(modelId);
        setSubscribedIds((prev) => new Set(prev).add(modelId));
      }
      // Reload to get updated subscriber counts
      const data = await api.getPlazaModels();
      setModels(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "订阅操作失败");
    }
  };

  const filteredAndSortedModels = useMemo(() => {
    let filtered = models;

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (model) =>
          model.name.toLowerCase().includes(query) ||
          model.provider.toLowerCase().includes(query) ||
          model.model.toLowerCase().includes(query) ||
          model.description.toLowerCase().includes(query)
      );
    }

    // Filter by category
    if (selectedCategory !== "全部") {
      filtered = filtered.filter((model) => model.category === selectedCategory);
    }

    // Sort
    let sorted = [...filtered];
    if (sortBy === "热门") {
      sorted.sort((a, b) => b.subscriberCount - a.subscriberCount);
    } else if (sortBy === "最新") {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return sorted;
  }, [models, searchQuery, selectedCategory, sortBy]);

  if (loading) {
    return (
      <Card>
        <CardContent className="py-16">
          <div className="flex items-center justify-center text-muted-foreground">
            <Spinner className="mr-2" />
            <span className="text-sm">加载中...</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-6">
        {error && (
          <div className="mb-4 px-4 py-3 border border-red-500/30 bg-red-500/10 text-red-400 text-sm rounded">
            {error}
          </div>
        )}

        {/* Search Bar */}
        <div className="mb-4">
          <div className="relative">
            <Star className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索模型..."
              className="w-full pl-10 pr-4 py-2 bg-background border border-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        {/* Category Filter */}
        <div className="mb-4 flex flex-wrap gap-2">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={cn(
                "px-3 py-1.5 text-xs uppercase tracking-wider border rounded transition-colors",
                selectedCategory === category
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-input bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
              )}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Sort Options */}
        <div className="mb-6 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            共 {filteredAndSortedModels.length} 个模型
          </div>
          <div className="flex gap-2">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option}
                onClick={() => setSortBy(option)}
                className={cn(
                  "px-3 py-1 text-xs uppercase tracking-wider border rounded transition-colors",
                  sortBy === option
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-input bg-background text-muted-foreground hover:border-primary/50"
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {/* Models Grid */}
        {filteredAndSortedModels.length === 0 ? (
          <div className="py-16 text-center">
            <Brain className="h-12 w-12 mx-auto mb-3 opacity-40 text-muted-foreground" />
            <p className="text-sm font-medium text-muted-foreground">
              {searchQuery || selectedCategory !== "全部" ? "未找到匹配的模型" : "暂无模型"}
            </p>
            <p className="text-xs mt-1 text-muted-foreground/60">
              {searchQuery || selectedCategory !== "全部" ? "尝试修改搜索条件" : "敬请期待"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAndSortedModels.map((model: any) => {
              const isSubscribed = subscribedIds.has(model.id);

              return (
                <div
                  key={model.id}
                  className="group relative p-4 border border-border bg-card hover:border-primary/50 hover:shadow-lg transition-all rounded-lg"
                >
                  {/* Icon & Category */}
                  <div className="mb-3 flex items-start justify-between">
                    <div className="text-2xl">{model.icon || "🤖"}</div>
                    <span className="px-2 py-0.5 bg-muted text-muted-foreground text-xs uppercase tracking-wider rounded">
                      {model.category}
                    </span>
                  </div>

                  {/* Name & Provider */}
                  <div className="mb-2">
                    <h3 className="text-sm font-semibold text-foreground">{model.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">
                      {model.provider} / {model.model}
                    </p>
                  </div>

                  {/* Description */}
                  <p className="mb-3 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                    {model.description}
                  </p>

                  {/* Capabilities */}
                  {model.capabilities && model.capabilities.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1">
                      {model.capabilities.map((cap: string) => (
                        <span
                          key={cap}
                          className="px-2 py-0.5 bg-primary/10 text-primary text-xs rounded"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex items-center justify-between border-t border-border pt-3 mb-3">
                    <div className="text-xs text-muted-foreground">{model.subscriberCount} 人订阅</div>
                  </div>

                  {/* Subscribe Button */}
                  <Button
                    onClick={() => handleSubscribe(model.id)}
                    className={cn(
                      "w-full",
                      isSubscribed
                        ? "bg-primary text-primary-foreground hover:bg-primary/90"
                        : "border border-input bg-background hover:bg-accent"
                    )}
                  >
                    <Star className={cn("h-3.5 w-3.5 mr-1.5", isSubscribed && "fill-current")} />
                    {isSubscribed ? "已订阅" : "+ 订阅"}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* ──────────────────────────────────────────────────────────────────── */
/*  Page                                                                */
/* ──────────────────────────────────────────────────────────────────── */

export default function ModelsPage() {
  const [activeTab, setActiveTab] = useState<TabType>("plaza");
  const [data, setData] = useState<ModelsAnalyticsResponse | null>(null);
  const [aux, setAux] = useState<AuxiliaryModelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveKey, setSaveKey] = useState(0);
  // Gate the token/cost UI on `dashboard.show_token_analytics`.  See
  // hermes_cli/config.py for the rationale: the numbers exclude auxiliary
  // calls and retries, so they're misleading next to provider billing.
  const [showTokens, setShowTokens] = useState(false);
  const { t } = useI18n();
  const { setAfterTitle, setEnd } = usePageHeader();

  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        const dash = (cfg?.dashboard ?? {}) as { show_token_analytics?: unknown };
        setShowTokens(dash.show_token_analytics === true);
      })
      .catch(() => {
        // Default to hidden on any failure — safer than showing wrong numbers.
        setShowTokens(false);
      });
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      api.getModelsAnalytics(30),
      api.getAuxiliaryModels().catch(() => null),
    ])
      .then(([models, auxData]) => {
        setData(models);
        setAux(auxData);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  const onAssigned = useCallback(() => {
    // Reload aux state after any assignment change.
    api
      .getAuxiliaryModels()
      .then(setAux)
      .catch(() => {});
    setSaveKey((k) => k + 1);
  }, []);

  useEffect(() => {
    console.log("ModelsPage useEffect triggered, activeTab:", activeTab);
    setAfterTitle(
      <div className="flex items-center gap-1.5 ml-3">
        <button
          type="button"
          onClick={() => {
            console.log("Switching to plaza");
            setActiveTab("plaza");
          }}
          className={cn(
            "text-center",
            "font-mondwest text-[0.65rem] tracking-[0.15em] uppercase",
            "px-3 py-1.5 border border-current/30",
            "transition-colors",
            activeTab === "plaza"
              ? "text-midground bg-current/10"
              : "text-midground/60 hover:text-midground hover:bg-current/5",
          )}
        >
          模型广场
        </button>
        <button
          type="button"
          onClick={() => {
            console.log("Switching to token");
            setActiveTab("token");
          }}
          className={cn(
            "text-center",
            "font-mondwest text-[0.65rem] tracking-[0.15em] uppercase",
            "px-3 py-1.5 border border-current/30",
            "transition-colors",
            activeTab === "token"
              ? "text-midground bg-current/10"
              : "text-midground/60 hover:text-midground hover:bg-current/5",
          )}
        >
          令牌管理
        </button>
      </div>,
    );
    return () => {
      setAfterTitle(null);
      setEnd(null);
    };
  }, [activeTab, setAfterTitle, setEnd]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <PluginSlot name="models:top" />

      {activeTab === "plaza" && <ModelPlaza />}

      {activeTab === "token" && <TokenManagement />}

      <PluginSlot name="models:bottom" />
    </div>
  );
}
