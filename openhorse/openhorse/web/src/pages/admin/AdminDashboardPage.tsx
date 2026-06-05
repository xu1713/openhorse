import { useState, useEffect } from "react";
import { TrendingUp, Users, DollarSign, Zap, Activity } from "lucide-react";
import { api, type DashboardSummary, type UserRanking } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function AdminDashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [rechargeRanking, setRechargeRanking] = useState<UserRanking[]>([]);
  const [tokenUsageRanking, setTokenUsageRanking] = useState<UserRanking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const [summaryData, rechargeData, tokenData] = await Promise.all([
        api.getAdminDashboardSummary(),
        api.getAdminRechargeRanking(),
        api.getAdminTokenUsageRanking(),
      ]);

      setSummary(summaryData);
      setRechargeRanking(rechargeData);
      setTokenUsageRanking(tokenData);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载数据失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat("zh-CN").format(num);
  };

  const formatCurrency = (num: number) => {
    return `¥${formatNumber(num)}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-500">
        <div className="text-sm">加载中...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={cn(
          "mb-4 px-4 py-3 rounded-md",
          "border border-red-300 bg-red-50",
          "text-sm text-red-700",
        )}
      >
        {error}
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">数据面板</h1>
        <p className="mt-2 text-sm text-slate-600">
          查看平台整体经营和用量数据
        </p>
      </div>

      {/* Main Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {/* Total Recharge */}
        <div className="p-5 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-green-50">
              <DollarSign className="h-5 w-5 text-green-600" />
            </div>
            <span className="text-xs text-green-600 font-medium">+{formatCurrency(summary.monthRecharge)} 本月</span>
          </div>
          <div className="text-sm text-slate-600 mb-1">充值总额</div>
          <div className="text-2xl font-bold text-slate-900">
            {formatCurrency(summary.totalRecharge)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            今日: {formatCurrency(summary.todayRecharge)}
          </div>
        </div>

        {/* Total Token Used */}
        <div className="p-5 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-blue-50">
              <Zap className="h-5 w-5 text-blue-600" />
            </div>
            <span className="text-xs text-blue-600 font-medium">+{formatNumber(summary.monthTokenUsed)} 本月</span>
          </div>
          <div className="text-sm text-slate-600 mb-1">Token 总消耗</div>
          <div className="text-2xl font-bold text-slate-900">
            {formatNumber(summary.totalTokenUsed)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            今日: {formatNumber(summary.todayTokenUsed)}
          </div>
        </div>

        {/* Total Users */}
        <div className="p-5 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-purple-50">
              <Users className="h-5 w-5 text-purple-600" />
            </div>
            <span className="text-xs text-purple-600 font-medium">
              {summary.activeUsers} 活跃
            </span>
          </div>
          <div className="text-sm text-slate-600 mb-1">用户总数</div>
          <div className="text-2xl font-bold text-slate-900">
            {formatNumber(summary.totalUsers)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            活跃率: {summary.totalUsers > 0 ? ((summary.activeUsers / summary.totalUsers) * 100).toFixed(1) : "0.0"}%
          </div>
        </div>

        {/* Total Orders */}
        <div className="p-5 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between mb-3">
            <div className="p-2 rounded-lg bg-amber-50">
              <Activity className="h-5 w-5 text-amber-600" />
            </div>
            <span className="text-xs text-green-600 font-medium">
              {summary.successOrders} 成功
            </span>
          </div>
          <div className="text-sm text-slate-600 mb-1">订单总数</div>
          <div className="text-2xl font-bold text-slate-900">
            {formatNumber(summary.totalOrders)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            成功率: {summary.totalOrders > 0 ? ((summary.successOrders / summary.totalOrders) * 100).toFixed(1) : "0.0"}%
          </div>
        </div>
      </div>

      {/* Trend Charts Placeholder */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="h-5 w-5 text-blue-600" />
            <h3 className="text-lg font-semibold text-slate-900">充值趋势</h3>
          </div>
          <div className="flex items-center justify-center h-64 border-2 border-dashed border-slate-200 rounded-lg">
            <div className="text-center">
              <div className="text-sm text-slate-500 mb-2">充值趋势图表</div>
              <div className="text-xs text-slate-400">
                可集成 recharts 或其他图表库展示近 30 天充值趋势
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="h-5 w-5 text-green-600" />
            <h3 className="text-lg font-semibold text-slate-900">Token 消耗趋势</h3>
          </div>
          <div className="flex items-center justify-center h-64 border-2 border-dashed border-slate-200 rounded-lg">
            <div className="text-center">
              <div className="text-sm text-slate-500 mb-2">Token 消耗趋势图表</div>
              <div className="text-xs text-slate-400">
                可集成 recharts 或其他图表库展示近 30 天 Token 消耗趋势
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* User Rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recharge Ranking */}
        <div className="p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">用户充值排行</h3>
          <div className="space-y-3">
            {rechargeRanking.map((user, index) => (
              <div
                key={user.username}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm",
                      index === 0 && "bg-amber-100 text-amber-700",
                      index === 1 && "bg-slate-200 text-slate-700",
                      index === 2 && "bg-orange-100 text-orange-700",
                      index > 2 && "bg-slate-100 text-slate-600",
                    )}
                  >
                    {index + 1}
                  </div>
                  <span className="font-medium text-slate-900">{user.username}</span>
                </div>
                <span className="font-semibold text-green-700">
                  {formatCurrency(user.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Token Usage Ranking */}
        <div className="p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Token 消耗排行</h3>
          <div className="space-y-3">
            {tokenUsageRanking.map((user, index) => (
              <div
                key={user.username}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm",
                      index === 0 && "bg-amber-100 text-amber-700",
                      index === 1 && "bg-slate-200 text-slate-700",
                      index === 2 && "bg-orange-100 text-orange-700",
                      index > 2 && "bg-slate-100 text-slate-600",
                    )}
                  >
                    {index + 1}
                  </div>
                  <span className="font-medium text-slate-900">{user.username}</span>
                </div>
                <span className="font-semibold text-blue-700 font-mono text-sm">
                  {formatNumber(user.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
