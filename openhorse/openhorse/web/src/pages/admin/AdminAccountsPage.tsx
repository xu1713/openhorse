import { useState, useEffect } from "react";
import { Users, CheckCircle, XCircle, Key, Trash2, Search } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { api, type Account } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function AdminAccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const loadAccounts = async () => {
    try {
      setLoading(true);
      const data = await api.getAdminAccounts();
      setAccounts(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载账号失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleEnable = async (id: string) => {
    if (!confirm("确定要启用此账号吗？")) return;

    try {
      await api.enableAdminAccount(id);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "启用失败");
    }
  };

  const handleDisable = async (id: string) => {
    if (!confirm("确定要禁用此账号吗？禁用后该用户将无法登录。")) return;

    try {
      await api.disableAdminAccount(id);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "禁用失败");
    }
  };

  const handleResetPassword = async (id: string) => {
    if (!confirm("确定要重置此账号的密码吗？")) return;

    try {
      const result = await api.resetAdminAccountPassword(id);
      alert(`密码已重置为: ${result.newPassword}\n请通知用户尽快修改密码。`);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "重置密码失败");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("确定要删除此账号吗？此操作无法撤销！")) return;

    try {
      await api.deleteAdminAccount(id);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  };

  const getRoleLabel = (role: string) => {
    const labels: Record<string, string> = {
      admin: "管理员",
      user: "普通用户",
    };
    return labels[role] || role;
  };

  const getRoleColor = (role: string) => {
    const colors: Record<string, string> = {
      admin: "text-purple-700 border-purple-300 bg-purple-50",
      user: "text-blue-700 border-blue-300 bg-blue-50",
    };
    return colors[role] || "text-slate-700 border-slate-300 bg-slate-50";
  };

  const filteredAccounts = accounts.filter((account) =>
    account.username.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat("zh-CN").format(num);
  };

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            账号管理
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            查看和管理平台注册账号、角色、状态和 Token 余额
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="搜索用户名..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={cn(
                "pl-9 pr-4 py-2 rounded-md",
                "bg-white border border-slate-300",
                "text-sm text-slate-950",
                "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                "transition-all",
              )}
            />
          </div>
        </div>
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

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-slate-600">总用户数</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {accounts.length}
              </div>
            </div>
            <Users className="h-8 w-8 text-blue-500" />
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-slate-600">活跃用户</div>
              <div className="text-2xl font-bold text-green-700 mt-1">
                {accounts.filter((a) => a.status === "active").length}
              </div>
            </div>
            <CheckCircle className="h-8 w-8 text-green-500" />
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div>
            <div className="text-sm text-slate-600">充值总额</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              ¥{formatNumber(accounts.reduce((sum, a) => sum + a.totalRechargeAmount, 0))}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div>
            <div className="text-sm text-slate-600">Token 总消耗</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">
              {formatNumber(accounts.reduce((sum, a) => sum + a.totalTokenUsed, 0))}
            </div>
          </div>
        </div>
      </div>

      {/* Accounts Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-500">
          <div className="text-sm">加载中...</div>
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center py-16 rounded-lg",
            "border border-slate-200 bg-white",
          )}
        >
          <div className="text-sm text-slate-400">
            {searchTerm ? "未找到匹配的账号" : "暂无账号"}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">用户名</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">角色</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">状态</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-700">Token 余额</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-700">充值总额</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-700">消耗 Token</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">注册时间</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">最近登录</th>
                <th className="px-4 py-3 text-center font-semibold text-slate-700">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAccounts.map((account) => (
                <tr key={account.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {account.username}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "px-2 py-1 border text-xs font-medium rounded",
                        getRoleColor(account.role),
                      )}
                    >
                      {getRoleLabel(account.role)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {account.status === "active" ? (
                      <span className="flex items-center gap-1 text-green-700">
                        <CheckCircle className="h-3.5 w-3.5" />
                        正常
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-red-700">
                        <XCircle className="h-3.5 w-3.5" />
                        已禁用
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-900">
                    {formatNumber(account.tokenBalance)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700">
                    ¥{formatNumber(account.totalRechargeAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700">
                    {formatNumber(account.totalTokenUsed)}
                  </td>
                  <td className="px-4 py-3 text-slate-600 text-xs">
                    {new Date(account.createdAt).toLocaleDateString("zh-CN")}
                  </td>
                  <td className="px-4 py-3 text-slate-600 text-xs">
                    {account.lastLoginAt
                      ? new Date(account.lastLoginAt).toLocaleString("zh-CN")
                      : "从未登录"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1">
                      {account.status === "active" ? (
                        <Button
                          onClick={() => handleDisable(account.id)}
                          className={cn(
                            "text-xs px-2 py-1 rounded",
                            "border border-slate-300 bg-white text-slate-700",
                            "hover:bg-slate-50 transition-colors",
                          )}
                          title="禁用账号"
                        >
                          <XCircle className="h-3 w-3" />
                        </Button>
                      ) : (
                        <Button
                          onClick={() => handleEnable(account.id)}
                          className={cn(
                            "text-xs px-2 py-1 rounded",
                            "border border-green-300 bg-green-50 text-green-700",
                            "hover:bg-green-100 transition-colors",
                          )}
                          title="启用账号"
                        >
                          <CheckCircle className="h-3 w-3" />
                        </Button>
                      )}

                      <Button
                        onClick={() => handleResetPassword(account.id)}
                        className={cn(
                          "text-xs px-2 py-1 rounded",
                          "border border-blue-300 bg-blue-50 text-blue-700",
                          "hover:bg-blue-100 transition-colors",
                        )}
                        title="重置密码"
                      >
                        <Key className="h-3 w-3" />
                      </Button>

                      {account.role !== "admin" && (
                        <Button
                          onClick={() => handleDelete(account.id)}
                          className={cn(
                            "text-xs px-2 py-1 rounded",
                            "border border-red-300 bg-red-50 text-red-700",
                            "hover:bg-red-100 transition-colors",
                          )}
                          title="删除账号"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
