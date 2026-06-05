import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Brain,
  Cpu,
  Coins,
  CreditCard,
  Wallet,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  AnalyticsResponse,
  AnalyticsDailyEntry,
  AnalyticsDailyByModelEntry,
  AnalyticsModelEntry,
  AnalyticsSessionsResponse,
  AnalyticsSkillEntry,
} from "@/lib/api";
import { timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { Button } from "@nous-research/ui/ui/components/button";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@nous-research/ui/ui/components/badge";
import { usePageHeader } from "@/contexts/usePageHeader";
import { useI18n } from "@/i18n";
import { PluginSlot } from "@/plugins";

const PERIODS = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
] as const;

const CHART_HEIGHT_PX = 160;
const RMB_PER_MILLION_TOKENS = 3;

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function estimateCostCny(totalTokens: number): number {
  return (totalTokens / 1_000_000) * RMB_PER_MILLION_TOKENS;
}

function formatCny(amount: number): string {
  if (amount >= 100) return `¥${amount.toFixed(2)}`;
  if (amount >= 0.01) return `¥${amount.toFixed(2)}`;
  if (amount > 0) return `¥${amount.toFixed(4)}`;
  return "¥0.00";
}

function formatDate(day: string): string {
  try {
    const d = new Date(day + "T00:00:00");
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return day;
  }
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

function useTableSort<T>(
  data: T[],
  defaultKey: keyof T & string,
  defaultDir: "asc" | "desc" = "desc",
) {
  const [sortKey, setSortKey] = useState<string>(defaultKey);
  const [sortDir, setSortDir] = useState<"asc" | "desc">(defaultDir);

  const sorted = useMemo(() => {
    return [...data].sort((a, b) => {
      const aVal = a[sortKey as keyof T];
      const bVal = b[sortKey as keyof T];
      // Nulls always last regardless of direction
      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;
      if (aVal === bVal) return 0;
      const cmp = aVal > bVal ? 1 : -1;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, sortKey, sortDir]);

  const toggle = useCallback(
    (key: string) => {
      if (key === sortKey) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir("desc");
      }
    },
    [sortKey],
  );

  return { sorted, sortKey, sortDir, toggle };
}

function SortHeader({
  label,
  col,
  sortKey,
  sortDir,
  toggle,
  className,
}: {
  label: string;
  col: string;
  sortKey: string;
  sortDir: "asc" | "desc";
  toggle: (key: string) => void;
  className?: string;
}) {
  const active = col === sortKey;
  return (
    <th
      onClick={() => toggle(col)}
      className={`cursor-pointer select-none ${className ?? ""}`}
    >
      <span className="inline-flex items-center gap-1.5 rounded px-1 -mx-1 py-0.5 hover:bg-muted/40 transition-colors">
        {label}
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="h-3.5 w-3.5 text-foreground/80 shrink-0" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 text-foreground/80 shrink-0" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 text-muted-foreground/40 shrink-0" />
        )}
      </span>
    </th>
  );
}



// Distinct color palette for model series — paired with a deterministic
// hash so the same model always maps to the same color regardless of order.
const MODEL_PALETTE = [
  "#10b981", // emerald
  "#e9d5ff", // light purple
  "#60a5fa", // blue
  "#fbbf24", // amber
  "#f472b6", // pink
  "#a3e635", // lime
  "#22d3ee", // cyan
  "#fb923c", // orange
  "#c084fc", // violet
  "#94a3b8", // slate
];

function shortModelName(model: string): string {
  const slash = model.indexOf("/");
  return slash > 0 ? model.slice(slash + 1) : model;
}

function modelColor(model: string, models: string[]): string {
  const idx = models.indexOf(model);
  if (idx >= 0) return MODEL_PALETTE[idx % MODEL_PALETTE.length];
  return MODEL_PALETTE[0];
}

/**
 * Build a contiguous date range and pivot daily_by_model into a per-day
 * table { day, byModel: { [model]: tokens } }.  We track tokens (not
 * estimated_cost) to stay consistent with the rest of the page, which
 * computes CNY via estimateCostCny(tokens) at ¥3/M tokens.
 */
function buildModelCostMatrix(
  rows: AnalyticsDailyByModelEntry[],
  days: number,
): {
  matrix: { day: string; byModel: Record<string, number>; total: number }[];
  models: string[];
  grandTotalTokens: number;
} {
  const modelSet = new Set<string>();
  const dayIndex = new Map<string, Record<string, number>>();
  let grandTotalTokens = 0;

  for (const r of rows) {
    modelSet.add(r.model);
    const tokens =
      (Number(r.input_tokens) || 0) + (Number(r.output_tokens) || 0);
    grandTotalTokens += tokens;
    const bucket = dayIndex.get(r.day) ?? {};
    bucket[r.model] = (bucket[r.model] ?? 0) + tokens;
    dayIndex.set(r.day, bucket);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const matrix: { day: string; byModel: Record<string, number>; total: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const dayStr = `${yyyy}-${mm}-${dd}`;
    const byModel = dayIndex.get(dayStr) ?? {};
    const total = Object.values(byModel).reduce((a, b) => a + b, 0);
    matrix.push({ day: dayStr, byModel, total });
  }

  const totalsByModel = new Map<string, number>();
  for (const m of modelSet) {
    let s = 0;
    for (const day of matrix) s += day.byModel[m] ?? 0;
    totalsByModel.set(m, s);
  }
  const models = [...modelSet].sort(
    (a, b) => (totalsByModel.get(b) ?? 0) - (totalsByModel.get(a) ?? 0),
  );

  return { matrix, models, grandTotalTokens };
}

function formatMonthDay(day: string): string {
  // day is "YYYY-MM-DD" → "MM-DD"
  return day.length >= 10 ? day.slice(5) : day;
}

const STACK_HEIGHT_PX = 240;
const Y_AXIS_TICK_COUNT = 4;

function ModelCostStackedChart({
  rows,
  days,
}: {
  rows: AnalyticsDailyByModelEntry[];
  days: number;
}) {
  const { matrix, models, grandTotalTokens } = useMemo(
    () => buildModelCostMatrix(rows, days),
    [rows, days],
  );

  const maxTotal = useMemo(() => {
    const m = Math.max(...matrix.map((d) => d.total), 0);
    if (m === 0) return 1;
    const magnitude = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / magnitude) * magnitude;
  }, [matrix]);

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let i = 0; i <= Y_AXIS_TICK_COUNT; i++) {
      ticks.push((maxTotal / Y_AXIS_TICK_COUNT) * i);
    }
    return ticks.reverse();
  }, [maxTotal]);

  const showAllLabels = matrix.length <= 14;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">模型消耗分布</CardTitle>
        <p className="text-xs text-muted-foreground">
          总计:{formatCny(estimateCostCny(grandTotalTokens))}
        </p>
      </CardHeader>
      <CardContent>
        <div className="flex gap-3">
          {/* Y axis ticks */}
          <div
            className="flex flex-col justify-between text-[10px] text-muted-foreground/70 text-right shrink-0"
            style={{ height: STACK_HEIGHT_PX, paddingTop: 0, paddingBottom: 16 }}
          >
            {yTicks.map((v, i) => (
              <span key={i} className="leading-none">
                {formatTokens(v)}
              </span>
            ))}
          </div>

          {/* Plot area */}
          <div className="relative flex-1 min-w-0">
            {/* Grid lines */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ paddingBottom: 16 }}
            >
              {yTicks.map((_, i) => (
                <div
                  key={i}
                  className="absolute left-0 right-0 border-t border-current/10"
                  style={{
                    top: `${(i / Y_AXIS_TICK_COUNT) * STACK_HEIGHT_PX}px`,
                  }}
                />
              ))}
            </div>

            {/* Bars */}
            <div
              className="relative flex items-end gap-[3px]"
              style={{ height: STACK_HEIGHT_PX }}
            >
              {matrix.map((d) => {
                const stack = models
                  .map((m) => ({ model: m, value: d.byModel[m] ?? 0 }))
                  .filter((s) => s.value > 0);
                return (
                  <div
                    key={d.day}
                    className="group relative flex-1 min-w-0 flex flex-col justify-end"
                    style={{ height: STACK_HEIGHT_PX }}
                  >
                    {/* Tooltip */}
                    {d.total > 0 && (
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-10 pointer-events-none">
                        <div className="bg-card border border-border px-2.5 py-1.5 text-[10px] text-foreground shadow-lg whitespace-nowrap">
                          <div className="font-medium mb-1">{d.day}</div>
                          {stack.map((s) => (
                            <div
                              key={s.model}
                              className="flex items-center gap-1.5"
                            >
                              <span
                                className="inline-block h-2 w-2 rounded-sm"
                                style={{ background: modelColor(s.model, models) }}
                              />
                              <span className="font-mono">
                                {shortModelName(s.model)}
                              </span>
                              <span className="ml-auto pl-3 font-mono">
                                {formatTokens(s.value)}
                              </span>
                            </div>
                          ))}
                          <div className="border-t border-current/20 mt-1 pt-1 flex items-center gap-2">
                            <span>合计</span>
                            <span className="ml-auto font-mono">
                              {formatTokens(d.total)} ·{" "}
                              {formatCny(estimateCostCny(d.total))}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Stack segments */}
                    {stack.map((s) => {
                      const h = (s.value / maxTotal) * STACK_HEIGHT_PX;
                      return (
                        <div
                          key={s.model}
                          style={{
                            height: Math.max(h, 1),
                            background: modelColor(s.model, models),
                            opacity: 0.85,
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* X axis labels */}
            <div className="flex gap-[3px] mt-1">
              {matrix.map((d, idx) => {
                const show =
                  showAllLabels ||
                  idx === 0 ||
                  idx === matrix.length - 1 ||
                  idx % Math.ceil(matrix.length / 8) === 0;
                return (
                  <div
                    key={d.day}
                    className="flex-1 min-w-0 text-center text-[10px] text-muted-foreground/70"
                  >
                    {show ? formatMonthDay(d.day) : ""}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Legend */}
        {models.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 mt-4 text-xs">
            {models.map((m) => (
              <div key={m} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ background: modelColor(m, models) }}
                />
                <span className="font-mono text-muted-foreground">
                  {shortModelName(m)}
                </span>
              </div>
            ))}
          </div>
        )}

        {grandTotalTokens === 0 && (
          <p className="text-center text-xs text-muted-foreground mt-4">
            暂无消费记录
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function TokenBarChart({ daily }: { daily: AnalyticsDailyEntry[] }) {
  const { t } = useI18n();
  if (daily.length === 0) return null;

  const maxTokens = Math.max(
    ...daily.map((d) => d.input_tokens + d.output_tokens),
    1,
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">
            {t.analytics.dailyTokenUsage}
          </CardTitle>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <div className="h-2.5 w-2.5 bg-amber-500" />
            {t.analytics.input}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-2.5 w-2.5 bg-emerald-500" />
            {t.analytics.output}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div
          className="flex items-end gap-[2px]"
          style={{ height: CHART_HEIGHT_PX }}
        >
          {daily.map((d) => {
            const total = d.input_tokens + d.output_tokens;
            const inputH = Math.round(
              (d.input_tokens / maxTokens) * CHART_HEIGHT_PX,
            );
            const outputH = Math.round(
              (d.output_tokens / maxTokens) * CHART_HEIGHT_PX,
            );
            return (
              <div
                key={d.day}
                className="flex-1 min-w-0 group relative flex flex-col justify-end"
                style={{ height: CHART_HEIGHT_PX }}
              >
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block z-10 pointer-events-none">
                  <div className="bg-card border border-border px-2.5 py-1.5 text-[10px] text-foreground shadow-lg whitespace-nowrap">
                    <div className="font-medium">{formatDate(d.day)}</div>
                    <div>
                      {t.analytics.input}: {formatTokens(d.input_tokens)}
                    </div>
                    <div>
                      {t.analytics.output}: {formatTokens(d.output_tokens)}
                    </div>
                    <div>
                      {t.analytics.total}: {formatTokens(total)}
                    </div>
                  </div>
                </div>

                <div
                  className="w-full bg-amber-500/70"
                  style={{ height: Math.max(inputH, total > 0 ? 1 : 0) }}
                />

                <div
                  className="w-full bg-emerald-500/70"
                  style={{
                    height: Math.max(outputH, d.output_tokens > 0 ? 1 : 0),
                  }}
                />
              </div>
            );
          })}
        </div>

        <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
          <span>{daily.length > 0 ? formatDate(daily[0].day) : ""}</span>
          {daily.length > 2 && (
            <span>{formatDate(daily[Math.floor(daily.length / 2)].day)}</span>
          )}
          <span>
            {daily.length > 1 ? formatDate(daily[daily.length - 1].day) : ""}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function DailyTable({ daily }: { daily: AnalyticsDailyEntry[] }) {
  const { t } = useI18n();
  const { sorted, sortKey, sortDir, toggle } = useTableSort(daily, "day", "desc");

  if (daily.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">
            {t.analytics.dailyBreakdown}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-xs">
                <SortHeader label={t.analytics.date} col="day" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-left py-2 pr-4 font-medium" />
                <SortHeader label={t.sessions.title} col="sessions" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.input} col="input_tokens" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.output} col="output_tokens" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 pl-4 font-medium" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((d) => (
                <tr
                    key={d.day}
                    className="border-b border-border/50 hover:bg-secondary/20 transition-colors"
                  >
                  <td className="py-2 pr-4 font-medium">
                      {formatDate(d.day)}
                    </td>
                  <td className="text-right py-2 px-4 text-muted-foreground">
                      {d.sessions}
                    </td>
                  <td className="text-right py-2 px-4">
                    <span className="text-amber-600 dark:text-amber-400">
                        {formatTokens(d.input_tokens)}
                      </span>
                  </td>
                  <td className="text-right py-2 pl-4">
                    <span className="text-emerald-600 dark:text-emerald-400">
                        {formatTokens(d.output_tokens)}
                      </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function ModelTable({ models }: { models: AnalyticsModelEntry[] }) {
  const { t } = useI18n();
  const { sorted, sortKey, sortDir, toggle } = useTableSort(models, "input_tokens", "desc");

  if (models.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">
            {t.analytics.perModelBreakdown}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-xs">
                <SortHeader label={t.analytics.model} col="model" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-left py-2 pr-4 font-medium" />
                <SortHeader label={t.sessions.title} col="sessions" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.tokens} col="input_tokens" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 pl-4 font-medium" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => (
                <tr
                  key={m.model}
                  className="border-b border-border/50 hover:bg-secondary/20 transition-colors"
                >
                  <td className="py-2 pr-4">
                    <span className="font-mono-ui text-xs">{m.model}</span>
                  </td>
                  <td className="text-right py-2 px-4 text-muted-foreground">
                    {m.sessions}
                  </td>
                  <td className="text-right py-2 pl-4">
                    <span className="text-amber-600 dark:text-amber-400">
                      {formatTokens(m.input_tokens)}
                    </span>
                    {" / "}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatTokens(m.output_tokens)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function UsageSummaryCards({
  data,
  days,
}: {
  data: AnalyticsResponse;
  days: number;
}) {
  const totalTokens = data.totals.total_input + data.totals.total_output;
  const estimatedCost = estimateCostCny(totalTokens);
  const totalSessions = data.totals.total_sessions;
  const totalApiCalls =
    data.totals.total_api_calls ??
    data.daily.reduce((sum, d) => sum + d.sessions, 0);
  const avgPerDay = days > 0 ? totalSessions / days : 0;

  const cards = [
    {
      title: "账户数据",
      icon: CreditCard,
      items: [
        {
          label: "预估费用",
          value: formatCny(estimatedCost),
          icon: Wallet,
          iconClass: "bg-sky-500 text-white",
        },
        {
          label: "输入 + 输出",
          value: formatTokens(totalTokens),
          icon: TrendingDown,
          iconClass: "bg-fuchsia-500 text-white",
        },
      ],
      action: (
        <button
          type="button"
          className="rounded-full border border-border px-4 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted"
        >
          查看
        </button>
      ),
    },
    {
      title: "使用统计",
      icon: Activity,
      items: [
        {
          label: "请求次数",
          value: String(totalApiCalls),
          icon: Zap,
          iconClass: "bg-emerald-500 text-white",
        },
        {
          label: "统计次数",
          value: String(totalSessions),
          icon: TrendingUp,
          iconClass: "bg-cyan-500 text-white",
        },
      ],
      spark: [
        "M 0 70 C 18 48, 32 24, 46 24 L 66 24 C 82 24, 94 52, 108 62",
      ],
      sparkColors: ["#06b6d4"],
    },
    {
      title: "资源消耗",
      icon: Sparkles,
      items: [
        {
          label: "统计额度",
          value: formatCny(estimatedCost),
          icon: Coins,
          iconClass: "bg-amber-400 text-white",
        },
        {
          label: "统计Tokens",
          value: totalTokens.toLocaleString("en-US"),
          icon: Cpu,
          iconClass: "bg-pink-500 text-white",
        },
      ],
      spark: [
        "M 0 64 L 28 28 L 54 18 L 82 64",
        "M 0 72 L 30 42 L 54 28 L 82 72",
      ],
      sparkColors: ["#f59e0b", "#ec4899"],
    },
  ] as const;

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.title} className="overflow-hidden rounded-[28px] border border-border/70 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 px-5 py-4">
              <div className="flex items-center gap-3">
                <Icon className="h-5 w-5 text-foreground" />
                <CardTitle className="text-[1.05rem] font-medium tracking-tight">
                  {card.title}
                </CardTitle>
              </div>
              {"action" in card ? card.action : null}
            </CardHeader>
            <CardContent className="px-5 py-5">
              <div className="flex items-stretch justify-between gap-4">
                <div className="flex min-w-0 flex-1 flex-col gap-8">
                  {card.items.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <div key={item.label} className="flex items-center gap-4">
                        <div
                          className={cn(
                            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                            item.iconClass,
                          )}
                        >
                          <ItemIcon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[0.95rem] text-muted-foreground">
                            {item.label}
                          </p>
                          <p className="mt-1 text-[1.05rem] font-semibold tracking-tight text-foreground">
                            {item.value}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  {card.title === "使用统计" && (
                    <p className="text-xs text-muted-foreground">
                      日均会话 {avgPerDay.toFixed(1)}
                    </p>
                  )}
                </div>

                {card.spark ? (
                  <div className="hidden items-center justify-center self-center lg:flex">
                    <svg
                      width="120"
                      height="90"
                      viewBox="0 0 120 90"
                      fill="none"
                      className="overflow-visible"
                    >
                      {card.spark.map((path, index) => (
                        <path
                          key={`${card.title}-${index}`}
                          d={path}
                          stroke={card.sparkColors[index]}
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ))}
                    </svg>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function SkillTable({ skills }: { skills: AnalyticsSkillEntry[] }) {
  const { t } = useI18n();
  const { sorted, sortKey, sortDir, toggle } = useTableSort(skills, "total_count", "desc");

  if (skills.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-muted-foreground" />
          <CardTitle className="text-base">{t.analytics.topSkills}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-xs">
                <SortHeader label={t.analytics.skill} col="skill" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-left py-2 pr-4 font-medium" />
                <SortHeader label={t.analytics.loads} col="view_count" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.edits} col="manage_count" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.total} col="total_count" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 px-4 font-medium" />
                <SortHeader label={t.analytics.lastUsed} col="last_used_at" sortKey={sortKey} sortDir={sortDir} toggle={toggle} className="text-right py-2 pl-4 font-medium" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((skill) => (
                <tr
                  key={skill.skill}
                  className="border-b border-border/50 hover:bg-secondary/20 transition-colors"
                >
                  <td className="py-2 pr-4">
                    <span className="font-mono-ui text-xs">{skill.skill}</span>
                  </td>
                  <td className="text-right py-2 px-4 text-muted-foreground">
                    {skill.view_count}
                  </td>
                  <td className="text-right py-2 px-4 text-muted-foreground">
                    {skill.manage_count}
                  </td>
                  <td className="text-right py-2 px-4">{skill.total_count}</td>
                  <td className="text-right py-2 pl-4 text-muted-foreground">
                    {skill.last_used_at ? timeAgo(skill.last_used_at) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function formatDateTime(epoch: number | null): string {
  if (!epoch) return "—";
  const d = new Date(epoch * 1000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function formatDuration(start: number, end: number | null): string {
  if (!end || end < start) return "—";
  const sec = Math.max(0, end - start);
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}m ${s.toFixed(0)}s`;
}

function SourceBadge({ source }: { source: string }) {
  const s = (source || "").toLowerCase();
  const tone =
    s === "cli" ? "bg-amber-200/40 text-amber-900"
    : s === "telegram" || s === "discord" || s === "slack"
      ? "bg-sky-200/40 text-sky-900"
    : s === "weixin" || s === "wecom" || s === "feishu" || s === "dingtalk"
      ? "bg-emerald-200/40 text-emerald-900"
    : "bg-zinc-200/40 text-zinc-700";
  return (
    <span
      className={cn(
        "inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded-sm",
        tone,
      )}
    >
      {source || "—"}
    </span>
  );
}

const SOURCE_OPTIONS = [
  { value: "", label: "全部来源" },
  { value: "cli", label: "CLI" },
  { value: "telegram", label: "Telegram" },
  { value: "discord", label: "Discord" },
  { value: "slack", label: "Slack" },
  { value: "weixin", label: "微信" },
  { value: "wecom", label: "企业微信" },
  { value: "feishu", label: "飞书" },
  { value: "dingtalk", label: "钉钉" },
  { value: "qqbot", label: "QQ" },
];

function SessionDetailTable({ days }: { days: number }) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [model, setModel] = useState("");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<AnalyticsSessionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRows = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getAnalyticsSessions({ days, page, page_size: pageSize, model, source, q })
      .then(setData)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [days, page, pageSize, model, source, q]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  // Reset to page 1 when filters or window change.
  useEffect(() => {
    setPage(1);
  }, [days, model, source, q, pageSize]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">调用明细</CardTitle>
        <p className="text-xs text-muted-foreground">
          按会话粒度展示 — OpenHorse 不记录单次 API 调用,仅汇总每个会话的累计用量
        </p>
      </CardHeader>
      <CardContent>
        {/* Filter row */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className={cn(
              "h-7 px-2 text-xs bg-card border border-border",
              "outline-none focus:border-primary/60",
            )}
          >
            {SOURCE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="模型名称(精确)"
            className={cn(
              "h-7 px-2 text-xs bg-card border border-border w-44",
              "outline-none focus:border-primary/60",
            )}
          />

          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索 标题 / 会话 ID"
            className={cn(
              "h-7 px-2 text-xs bg-card border border-border flex-1 min-w-40",
              "outline-none focus:border-primary/60",
            )}
          />

          <Button
            type="button"
            size="sm"
            outlined
            onClick={() => {
              setSource("");
              setModel("");
              setQ("");
            }}
          >
            重置
          </Button>

          <Button
            type="button"
            size="sm"
            outlined
            onClick={fetchRows}
            disabled={loading}
            prefix={loading ? <Spinner /> : <RefreshCw />}
          >
            刷新
          </Button>
        </div>

        {error && (
          <p className="text-xs text-destructive mb-2">{error}</p>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="text-left py-2 pr-3 font-medium whitespace-nowrap">
                  时间
                </th>
                <th className="text-left py-2 px-3 font-medium">来源</th>
                <th className="text-left py-2 px-3 font-medium">模型</th>
                <th className="text-left py-2 px-3 font-medium">会话标题</th>
                <th className="text-right py-2 px-3 font-medium">用时</th>
                <th className="text-right py-2 px-3 font-medium">输入</th>
                <th className="text-right py-2 px-3 font-medium">输出</th>
                <th className="text-right py-2 px-3 font-medium">缓存读</th>
                <th className="text-right py-2 px-3 font-medium">API 次数</th>
                <th className="text-right py-2 pl-3 font-medium">花费</th>
              </tr>
            </thead>
            <tbody>
              {data && data.rows.length === 0 && !loading && (
                <tr>
                  <td
                    colSpan={10}
                    className="text-center py-8 text-muted-foreground/60"
                  >
                    无数据
                  </td>
                </tr>
              )}
              {data?.rows.map((r) => {
                const totalTokens =
                  (r.input_tokens || 0) + (r.output_tokens || 0);
                const cny =
                  r.actual_cost_usd != null
                    ? r.actual_cost_usd * 7.2
                    : estimateCostCny(totalTokens);
                return (
                  <tr
                    key={r.id}
                    className="border-b border-border/30 hover:bg-secondary/10"
                  >
                    <td className="py-2 pr-3 whitespace-nowrap font-mono text-muted-foreground">
                      {formatDateTime(r.started_at)}
                    </td>
                    <td className="py-2 px-3">
                      <SourceBadge source={r.source} />
                    </td>
                    <td className="py-2 px-3 font-mono">
                      {r.model ? shortModelName(r.model) : "—"}
                    </td>
                    <td className="py-2 px-3 max-w-xs">
                      <div className="truncate" title={r.title || r.id}>
                        {r.title || (
                          <span className="text-muted-foreground/60 font-mono">
                            {r.id.slice(0, 8)}…
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-muted-foreground">
                      {formatDuration(r.started_at, r.ended_at)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {formatTokens(r.input_tokens || 0)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {formatTokens(r.output_tokens || 0)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-muted-foreground/80">
                      {r.cache_read_tokens
                        ? formatTokens(r.cache_read_tokens)
                        : "—"}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {r.api_call_count || 0}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono">
                      {cny > 0 ? formatCny(cny) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3 pt-3 border-t border-border/50 text-xs text-muted-foreground">
            <div>
              第 {(data.page - 1) * data.page_size + 1}–
              {Math.min(data.page * data.page_size, data.total)} 条 / 共{" "}
              {data.total} 条
            </div>

            <div className="flex items-center gap-2">
              <span>每页:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-7 px-2 text-xs bg-card border border-border outline-none focus:border-primary/60"
              >
                {[10, 20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>

              <Button
                type="button"
                size="sm"
                outlined
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={data.page <= 1 || loading}
              >
                上一页
              </Button>
              <span>
                {data.page} / {totalPages}
              </span>
              <Button
                type="button"
                size="sm"
                outlined
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={data.page >= totalPages || loading}
              >
                下一页
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Gated on `dashboard.show_token_analytics` (default off).  When off the
  // page renders an explanation card instead of fetching analytics — the
  // local token counts exclude auxiliary calls and provider retries, so
  // they diverge from provider billing in ways that mislead users.
  const [showTokens, setShowTokens] = useState<boolean | null>(null);
  const { t } = useI18n();
  const { setAfterTitle, setEnd } = usePageHeader();

  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        const dash = (cfg?.dashboard ?? {}) as { show_token_analytics?: unknown };
        setShowTokens(dash.show_token_analytics === true);
      })
      .catch(() => setShowTokens(false));
  }, []);

  const load = useCallback(() => {
    if (!showTokens) return;
    setLoading(true);
    setError(null);
    api
      .getAnalytics(days)
      .then(setData)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [days, showTokens]);

  useLayoutEffect(() => {
    const periodLabel =
      PERIODS.find((p) => p.days === days)?.label ?? `${days}d`;
    setAfterTitle(
      <span className="flex items-center gap-2">
        {loading && <Spinner className="shrink-0 text-base text-primary" />}
        <Badge tone="secondary" className="text-[10px]">
          {periodLabel}
        </Badge>
      </span>,
    );
    setEnd(
      showTokens === false ? null : (
        <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PERIODS.map((p) => (
              <Button
                key={p.label}
                type="button"
                size="sm"
                outlined={days !== p.days}
                onClick={() => setDays(p.days)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            outlined
            onClick={load}
            disabled={loading}
            prefix={loading ? <Spinner /> : <RefreshCw />}
          >
            {t.common.refresh}
          </Button>
        </div>
      ),
    );
    return () => {
      setAfterTitle(null);
      setEnd(null);
    };
  }, [days, loading, load, setAfterTitle, setEnd, t.common.refresh, showTokens]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <PluginSlot name="analytics:top" />

      {showTokens === false && (
        <Card>
          <CardContent className="py-12">
            <div className="mx-auto flex max-w-2xl flex-col gap-3 text-sm text-muted-foreground">
              <h2 className="font-display text-base tracking-wider uppercase text-foreground">
                Token analytics hidden
              </h2>
              <p>
                The token, cost, and per-day analytics on this page are a
                local debug estimate. They only count successful main-agent
                responses with a usable <span className="font-mono">usage</span>{" "}
                block, and silently exclude auxiliary calls (context
                compression, title generation, vision, session search, web
                extract, smart approvals, MCP routing, plugin LLM access)
                plus provider-side retries and fallback attempts. Cache
                writes are missing entirely.
              </p>
              <p>
                On models with heavy auxiliary traffic (Kimi K2.6, MiniMax
                M2.7) the local total can be 10x–100x lower than what your
                provider bills. Hiding these numbers is safer than letting
                them look authoritative.
              </p>
              <p>
                Check your provider dashboard (OpenRouter, Anthropic, etc.)
                for actual usage and billing. To re-enable the local debug
                estimate anyway, set{" "}
                <span className="font-mono">
                  dashboard.show_token_analytics: true
                </span>{" "}
                in <a href="/config" className="underline">Config</a>.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {showTokens && loading && !data && (
        <div className="flex items-center justify-center py-24">
          <Spinner className="text-2xl text-primary" />
        </div>
      )}

      {showTokens && error && (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-destructive text-center">{error}</p>
          </CardContent>
        </Card>
      )}

      {showTokens && data && (
        <>
          <UsageSummaryCards data={data} days={days} />

          <ModelCostStackedChart rows={data.daily_by_model ?? []} days={days} />
          <TokenBarChart daily={data.daily ?? []} />
          <DailyTable daily={data.daily ?? []} />
          <ModelTable models={data.by_model ?? []} />

          <SessionDetailTable days={days} />

          <SkillTable skills={data.skills.top_skills} />
        </>
      )}

      {data &&
        data.daily.length === 0 &&
        data.by_model.length === 0 &&
        data.skills.top_skills.length === 0 && (
          <Card>
            <CardContent className="py-12">
              <div className="flex flex-col items-center text-muted-foreground">
                <BarChart3 className="h-8 w-8 mb-3 opacity-40" />
                <p className="text-sm font-medium">{t.analytics.noUsageData}</p>
                <p className="text-xs mt-1 text-muted-foreground/60">
                  {t.analytics.startSession}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      <PluginSlot name="analytics:bottom" />
    </div>
  );
}
