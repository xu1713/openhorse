import { useCallback, useState, type ComponentType, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Package, Cpu, Megaphone, Menu, X, LogOut, Users, BarChart3 } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { Typography } from "@/components/NouiTypography";
import { cn } from "@/lib/utils";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { clearAuthSession, getAuthUser } from "@/lib/auth";

interface AdminNavItem {
  path: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { path: "/admin/agents", label: "智能体", icon: Package },
  { path: "/admin/providers", label: "渠道商管理", icon: Cpu },
  { path: "/admin/announcements", label: "发布公告", icon: Megaphone },
  { path: "/admin/accounts", label: "账号管理", icon: Users },
  { path: "/admin/dashboard", label: "数据面板", icon: BarChart3 },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const user = getAuthUser();

  const handleLogout = () => {
    clearAuthSession();
    navigate("/login");
  };

  return (
    <div className="openhorse-admin flex h-dvh max-h-dvh min-h-0 flex-col overflow-hidden bg-slate-50 text-slate-900 antialiased">
      {/* Mobile header */}
      <header
        className={cn(
          "lg:hidden fixed top-0 left-0 right-0 z-40 h-14",
          "flex items-center gap-3 px-4",
          "border-b border-slate-200",
          "bg-white shadow-sm",
        )}
      >
        <Button
          ghost
          size="icon"
          onClick={() => setMobileOpen(true)}
          aria-label="打开导航"
          aria-expanded={mobileOpen}
          className="text-slate-600 hover:text-slate-900"
        >
          <Menu />
        </Button>

        <Typography className="font-bold text-lg text-slate-950">
          OPENHORSE 管理端
        </Typography>
      </header>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <Button
          ghost
          aria-label="关闭导航"
          onClick={closeMobile}
          className={cn(
            "lg:hidden fixed inset-0 z-40 p-0 block",
            "bg-black/40 backdrop-blur-sm",
          )}
        />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pt-14 lg:pt-0">
        <div className="flex min-h-0 min-w-0 flex-1">
          {/* Sidebar */}
          <aside
            className={cn(
              "fixed top-0 left-0 z-50 flex h-dvh max-h-dvh w-64 min-h-0 flex-col",
              "border-r border-slate-200",
              "bg-white shadow-sm",
              "transition-transform duration-200 ease-out",
              mobileOpen ? "translate-x-0" : "-translate-x-full",
              "lg:sticky lg:top-0 lg:translate-x-0 lg:shrink-0",
            )}
          >
            {/* Sidebar header */}
            <div
              className={cn(
                "flex h-20 shrink-0 flex-col justify-between gap-2 px-4 py-3",
                "border-b border-slate-200",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <Typography className="font-bold text-xl text-slate-950">
                  OPENHORSE
                </Typography>

                <Button
                  ghost
                  size="icon"
                  onClick={closeMobile}
                  aria-label="关闭导航"
                  className="lg:hidden text-slate-600 hover:text-slate-900"
                >
                  <X />
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    "flex-1 text-center text-xs font-medium",
                    "px-2 py-1.5 rounded border border-slate-200",
                    "text-slate-700 bg-slate-50",
                  )}
                >
                  管理员
                </div>
                {user && (
                  <div
                    className={cn(
                      "flex-1 text-center text-xs",
                      "px-2 py-1.5",
                      "text-slate-600",
                    )}
                  >
                    {user.username}
                  </div>
                )}
              </div>
            </div>

            {/* Admin navigation */}
            <nav
              className="min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden py-2"
              aria-label="管理员导航"
            >
              <ul className="flex flex-col gap-1 px-2">
                {ADMIN_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.path;

                  return (
                    <li key={item.path}>
                      <NavLink
                        to={item.path}
                        onClick={closeMobile}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-md",
                          "px-3 py-2.5",
                          "text-sm font-medium",
                          "whitespace-nowrap transition-all cursor-pointer",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                          isActive
                            ? "text-blue-700 bg-blue-50 shadow-sm"
                            : "text-slate-700 hover:text-slate-900 hover:bg-slate-50",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>

                        {isActive && (
                          <span
                            aria-hidden
                            className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r bg-blue-600"
                          />
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Sidebar footer */}
            <div
              className={cn(
                "flex shrink-0 items-center justify-between gap-2",
                "px-3 py-3",
                "border-t border-slate-200",
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  ghost
                  size="icon"
                  onClick={handleLogout}
                  aria-label="退出登录"
                  title="退出登录"
                  className="text-slate-600 hover:text-slate-900"
                >
                  <LogOut className="h-4 w-4" />
                </Button>
                <ThemeSwitcher dropUp />
                <LanguageSwitcher />
              </div>
            </div>
          </aside>

          {/* Main content area */}
          <div className="relative z-2 flex min-w-0 min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 sm:px-6 pt-4 sm:pt-6 lg:pt-8 pb-6 sm:pb-8 bg-slate-50">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
