import { useState, useEffect, type FormEvent } from "react";
import { Wallet, QrCode, CheckCircle, Clock, XCircle } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { api, type RechargeOrder } from "@/lib/api";
import { cn } from "@/lib/utils";

const MIN_RECHARGE_AMOUNT = 10;
const TOKEN_PER_CNY = 1000;

const QUICK_AMOUNTS = [10, 50, 100, 200, 500];

export default function RechargePage() {
  const [balance, setBalance] = useState(0);
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"wechat" | "alipay">("wechat");
  const [orders, setOrders] = useState<RechargeOrder[]>([]);
  const [currentOrder, setCurrentOrder] = useState<RechargeOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadBalance = async () => {
    try {
      const data = await api.getRechargeBalance();
      setBalance(data.balance);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载余额失败");
    }
  };

  const loadOrders = async () => {
    try {
      const data = await api.getRechargeOrders();
      setOrders(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载订单失败");
    }
  };

  useEffect(() => {
    loadBalance();
    loadOrders();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(amount);

    if (!amountNum || amountNum < MIN_RECHARGE_AMOUNT) {
      setError(`充值金额不能低于 ${MIN_RECHARGE_AMOUNT} 元`);
      return;
    }

    try {
      setLoading(true);
      setError("");

      const order = await api.createRechargeOrder({
        amountCny: amountNum,
        paymentMethod,
      });

      setCurrentOrder(order);
      setAmount("");
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建订单失败");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAmount = (quickAmount: number) => {
    setAmount(quickAmount.toString());
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!confirm("确定要取消这个订单吗？")) return;

    try {
      await api.cancelRechargeOrder(orderId);
      setCurrentOrder(null);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "取消订单失败");
    }
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      pending: "待支付",
      paid: "已支付",
      failed: "支付失败",
      cancelled: "已取消",
      expired: "已过期",
    };
    return labels[status] || status;
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: "text-yellow-700 border-yellow-300 bg-yellow-50",
      paid: "text-green-700 border-green-300 bg-green-50",
      failed: "text-red-700 border-red-300 bg-red-50",
      cancelled: "text-slate-700 border-slate-300 bg-slate-50",
      expired: "text-slate-700 border-slate-300 bg-slate-50",
    };
    return colors[status] || "text-slate-700 border-slate-300 bg-slate-50";
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "pending":
        return <Clock className="h-4 w-4" />;
      case "paid":
        return <CheckCircle className="h-4 w-4" />;
      case "failed":
      case "cancelled":
      case "expired":
        return <XCircle className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat("zh-CN").format(num);
  };

  const tokenAmount = parseFloat(amount) * TOKEN_PER_CNY || 0;

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">充值中心</h1>
        <p className="mt-2 text-sm text-slate-600">
          为账号充值获得 Token 余额，用于使用平台服务
        </p>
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

      {/* Current Balance */}
      <div className="mb-6 p-6 rounded-lg border border-slate-200 bg-gradient-to-br from-blue-50 to-purple-50 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-600 mb-2">
              <Wallet className="h-4 w-4" />
              当前 Token 余额
            </div>
            <div className="text-3xl font-bold text-slate-900">
              {formatNumber(balance)}
            </div>
          </div>
          <div className="p-4 rounded-full bg-white/80">
            <Wallet className="h-8 w-8 text-blue-600" />
          </div>
        </div>
      </div>

      {/* Recharge Form */}
      {!currentOrder ? (
        <div className="mb-6 p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">充值</h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Amount Input */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                充值金额（人民币）
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500">¥</span>
                <input
                  type="number"
                  min={MIN_RECHARGE_AMOUNT}
                  step="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                  placeholder={`最低 ${MIN_RECHARGE_AMOUNT} 元`}
                  className={cn(
                    "w-full pl-10 pr-4 py-3 rounded-md text-lg",
                    "bg-white border border-slate-300",
                    "text-slate-950 font-semibold",
                    "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                    "transition-all",
                  )}
                />
              </div>
              {tokenAmount > 0 && (
                <div className="mt-2 text-sm text-slate-600">
                  将获得 <span className="font-semibold text-blue-700">{formatNumber(tokenAmount)}</span> Token
                  （1 元 = {TOKEN_PER_CNY} Token）
                </div>
              )}
            </div>

            {/* Quick Amounts */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                快捷金额
              </label>
              <div className="flex flex-wrap gap-2">
                {QUICK_AMOUNTS.map((quickAmount) => (
                  <button
                    key={quickAmount}
                    type="button"
                    onClick={() => handleQuickAmount(quickAmount)}
                    className={cn(
                      "px-4 py-2 rounded-md border text-sm font-medium",
                      "transition-all",
                      amount === quickAmount.toString()
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-slate-300 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50",
                    )}
                  >
                    ¥{quickAmount}
                  </button>
                ))}
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                支付方式
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("wechat")}
                  className={cn(
                    "p-4 rounded-lg border-2 text-left",
                    "transition-all",
                    paymentMethod === "wechat"
                      ? "border-green-500 bg-green-50"
                      : "border-slate-200 bg-white hover:border-green-300",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-2xl">💚</div>
                    <div>
                      <div className="font-semibold text-slate-900">微信支付</div>
                      <div className="text-xs text-slate-600">扫码支付</div>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod("alipay")}
                  className={cn(
                    "p-4 rounded-lg border-2 text-left",
                    "transition-all",
                    paymentMethod === "alipay"
                      ? "border-blue-500 bg-blue-50"
                      : "border-slate-200 bg-white hover:border-blue-300",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-2xl">💙</div>
                    <div>
                      <div className="font-semibold text-slate-900">支付宝</div>
                      <div className="text-xs text-slate-600">扫码支付</div>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loading || !amount || parseFloat(amount) < MIN_RECHARGE_AMOUNT}
              className={cn(
                "w-full py-3 rounded-md",
                "text-base font-semibold text-white",
                "bg-blue-600 hover:bg-blue-700",
                "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-600",
                "transition-colors shadow-sm",
              )}
            >
              {loading ? "创建订单中..." : "立即充值"}
            </Button>
          </form>
        </div>
      ) : (
        /* Payment QR Code */
        <div className="mb-6 p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-yellow-50 border border-yellow-300 text-yellow-700 font-medium mb-4">
              <Clock className="h-4 w-4" />
              等待支付
            </div>

            <h2 className="text-xl font-semibold text-slate-900 mb-2">
              请使用{paymentMethod === "wechat" ? "微信" : "支付宝"}扫码支付
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              订单号: {currentOrder.orderNo}
            </p>

            {/* QR Code Placeholder */}
            <div className="inline-flex flex-col items-center mb-6">
              {currentOrder.qrCodeUrl ? (
                <img
                  src={currentOrder.qrCodeUrl}
                  alt="支付二维码"
                  className="h-64 w-64 rounded-lg border-2 border-slate-300 bg-slate-50 object-contain"
                />
              ) : currentOrder.paymentUrl ? (
                <a
                  href={currentOrder.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-64 w-64 items-center justify-center rounded-lg border-2 border-slate-300 bg-slate-50 text-sm font-medium text-blue-700 hover:bg-blue-50"
                >
                  打开支付链接
                </a>
              ) : (
                <div className="w-64 h-64 border-2 border-slate-300 rounded-lg flex items-center justify-center bg-slate-50">
                  <div className="text-center">
                    <QrCode className="h-16 w-16 text-slate-400 mx-auto mb-2" />
                    <div className="text-sm text-slate-500">等待支付二维码</div>
                  </div>
                </div>
              )}
              <div className="mt-4 text-lg font-bold text-slate-900">
                ¥{currentOrder.amountCny}
              </div>
              <div className="text-sm text-slate-600">
                获得 {formatNumber(currentOrder.tokenAmount)} Token
              </div>
            </div>

            <div className="flex gap-3 justify-center">
              <Button
                onClick={() => handleCancelOrder(currentOrder.id)}
                className={cn(
                  "px-6 py-2 rounded-md border border-slate-300",
                  "bg-white text-slate-700 hover:bg-slate-50",
                  "transition-colors",
                )}
              >
                取消订单
              </Button>
              <Button
                onClick={loadBalance}
                className={cn(
                  "px-6 py-2 rounded-md",
                  "bg-blue-600 text-white hover:bg-blue-700",
                  "transition-colors shadow-sm",
                )}
              >
                我已完成支付
              </Button>
            </div>

            <div className="mt-4 text-xs text-slate-500">
              订单将在 15 分钟后自动取消
            </div>
          </div>
        </div>
      )}

      {/* Order History */}
      <div className="p-6 rounded-lg border border-slate-200 bg-white shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900 mb-4">充值记录</h2>

        {orders.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            暂无充值记录
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "flex items-center gap-1.5 px-2 py-1 border text-xs font-medium rounded",
                        getStatusColor(order.status),
                      )}
                    >
                      {getStatusIcon(order.status)}
                      {getStatusLabel(order.status)}
                    </span>
                    <span className="text-xs text-slate-600">{order.orderNo}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-slate-900">¥{order.amountCny}</div>
                    <div className="text-xs text-slate-600">
                      {formatNumber(order.tokenAmount)} Token
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{order.paymentMethod === "wechat" ? "微信支付" : "支付宝"}</span>
                  <span>{new Date(order.createdAt).toLocaleString("zh-CN")}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
