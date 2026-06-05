import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@nous-research/ui/ui/components/button";
import { Typography } from "@/components/NouiTypography";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { saveAuthSession } from "@/lib/auth";

export default function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.login({ username, password });
      saveAuthSession(response.token, response.user);

      // Redirect based on role
      if (response.user.role === "admin") {
        navigate("/admin/skills", { replace: true });
      } else {
        navigate("/sessions", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败，请检查用户名和密码");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={cn(
        "flex min-h-screen items-center justify-center",
        "bg-gradient-to-br from-slate-50 to-slate-100",
      )}
    >
      <div
        className={cn(
          "w-full max-w-md p-8 rounded-lg",
          "border border-slate-200 bg-white shadow-xl",
        )}
      >
        <div className="mb-8 text-center">
          <Typography
            className="font-bold text-[2rem] leading-tight tracking-tight text-slate-950"
          >
            OPENHORSE
          </Typography>
          <p className="mt-2 text-sm text-slate-600">
            登录系统
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="username"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              用户名
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              className={cn(
                "w-full px-4 py-2.5 rounded-md",
                "bg-white border border-slate-300",
                "text-slate-950 placeholder:text-slate-400",
                "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                "transition-all",
              )}
              placeholder="请输入用户名"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              密码
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className={cn(
                "w-full px-4 py-2.5 rounded-md",
                "bg-white border border-slate-300",
                "text-slate-950 placeholder:text-slate-400",
                "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                "transition-all",
              )}
              placeholder="请输入密码"
            />
          </div>

          {error && (
            <div
              className={cn(
                "px-4 py-3 rounded-md text-sm",
                "border border-red-300 bg-red-50",
                "text-red-700",
              )}
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className={cn(
              "w-full py-3 rounded-md",
              "text-sm font-medium text-white",
              "bg-blue-600 hover:bg-blue-700",
              "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-600",
              "transition-colors shadow-sm",
            )}
          >
            {loading ? "登录中..." : "登录"}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-xs text-slate-500">
            OPENHORSE Dashboard v1.0
          </p>
        </div>
      </div>
    </div>
  );
}
