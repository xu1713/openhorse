import { useState, useEffect, useMemo } from "react";
import { Search, Heart } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";
import { cn } from "@/lib/utils";
import { api, type PublishedSkill } from "@/lib/api";

const CATEGORIES = ["全部", "内容创作", "设计", "开发", "知识管理", "数据分析", "自动化"];
const SORT_OPTIONS = ["随机", "热门", "最新"];

export default function PlazaPage() {
  const [skills, setSkills] = useState<PublishedSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("全部");
  const [sortBy, setSortBy] = useState("随机");
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set());

  const loadSkills = async () => {
    try {
      setLoading(true);
      const data = await api.getPlazaSkills();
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

  const handleSubscribe = async (skillId: string) => {
    try {
      if (subscribedIds.has(skillId)) {
        await api.unsubscribePlazaSkill(skillId);
        setSubscribedIds((prev) => {
          const next = new Set(prev);
          next.delete(skillId);
          return next;
        });
      } else {
        await api.subscribePlazaSkill(skillId);
        setSubscribedIds((prev) => new Set(prev).add(skillId));
      }
      // Reload to get updated subscriber counts
      await loadSkills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "订阅操作失败");
    }
  };

  const filteredAndSortedSkills = useMemo(() => {
    let filtered = skills;

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (skill) =>
          skill.title.toLowerCase().includes(query) ||
          skill.name.toLowerCase().includes(query) ||
          skill.description.toLowerCase().includes(query)
      );
    }

    // Filter by category
    if (selectedCategory !== "全部") {
      filtered = filtered.filter((skill) => skill.category === selectedCategory);
    }

    // Sort
    let sorted = [...filtered];
    if (sortBy === "热门") {
      sorted.sort((a, b) => b.subscriberCount - a.subscriberCount);
    } else if (sortBy === "最新") {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortBy === "随机") {
      // Keep original order or could add random shuffle
    }

    return sorted;
  }, [skills, searchQuery, selectedCategory, sortBy]);

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      {/* Header */}
      <div className="mb-6">
        <h1 className="font-mondwest text-[1.2rem] tracking-[0.1em] uppercase text-midground">
          智能体广场
        </h1>
        <p className="mt-2 font-mondwest text-[0.7rem] tracking-[0.05em] opacity-60">
          探索和订阅智能体
        </p>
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

      {/* Search Bar */}
      <div className="mb-6">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-midground/40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索技能..."
            className={cn(
              "w-full pl-12 pr-4 py-3",
              "bg-black/40 border border-current/30",
              "font-mondwest text-[0.85rem] tracking-[0.05em] text-midground",
              "placeholder:text-midground/40",
              "focus:outline-none focus:border-current/60",
              "transition-colors",
            )}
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
              "px-4 py-2 border font-mondwest text-[0.7rem] tracking-[0.1em] uppercase",
              "transition-colors",
              selectedCategory === category
                ? "border-current/60 bg-current/20 text-midground"
                : "border-current/20 bg-current/5 text-midground/60 hover:border-current/40 hover:text-midground",
            )}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Sort Options */}
      <div className="mb-6 flex items-center justify-between">
        <div className="font-mondwest text-[0.7rem] tracking-[0.05em] opacity-60">
          共 {filteredAndSortedSkills.length} 个智能体
        </div>
        <div className="flex gap-2">
          {SORT_OPTIONS.map((option) => (
            <button
              key={option}
              onClick={() => setSortBy(option)}
              className={cn(
                "px-3 py-1.5 border font-mondwest text-[0.65rem] tracking-[0.1em] uppercase",
                "transition-colors",
                sortBy === option
                  ? "border-current/60 bg-current/20 text-midground"
                  : "border-current/20 bg-current/5 text-midground/60 hover:border-current/40 hover:text-midground",
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {/* Skills Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-midground/60">
          <div className="font-mondwest text-[0.7rem] tracking-[0.2em] uppercase">
            加载中...
          </div>
        </div>
      ) : filteredAndSortedSkills.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center py-16",
            "border border-current/20 bg-background-base/30",
          )}
        >
          <div className="font-mondwest text-[0.7rem] tracking-[0.2em] uppercase text-midground/40">
            {searchQuery || selectedCategory !== "全部" ? "未找到匹配的智能体" : "暂无智能体"}
          </div>
          <p className="mt-2 text-[0.7rem] opacity-40">
            {searchQuery || selectedCategory !== "全部" ? "尝试修改搜索条件" : "敬请期待"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAndSortedSkills.map((skill) => {
            const isSubscribed = subscribedIds.has(skill.id);

            return (
              <div
                key={skill.id}
                className={cn(
                  "group relative p-5",
                  "border border-current/20 bg-background-base/30",
                  "hover:border-current/40 hover:shadow-lg hover:shadow-current/5",
                  "transition-all duration-200",
                  "rounded-lg",
                )}
              >
                {/* Icon & Category */}
                <div className="mb-3 flex items-start justify-between">
                  <div className="text-3xl">{skill.icon || "📦"}</div>
                  <span
                    className={cn(
                      "px-2 py-1 border border-current/20 bg-current/10",
                      "text-[0.6rem] tracking-[0.1em] uppercase rounded",
                      "text-midground/70",
                    )}
                  >
                    {skill.category}
                  </span>
                </div>

                {/* Title & Version */}
                <div className="mb-2">
                  <h3 className="font-mondwest text-[0.9rem] tracking-[0.05em] text-midground">
                    {skill.title}{" "}
                    <span className="text-[0.7rem] opacity-60">v{skill.version}</span>
                  </h3>
                  <p className="font-mondwest text-[0.65rem] tracking-[0.05em] opacity-50 mt-1">
                    {skill.name}
                  </p>
                </div>

                {/* Description */}
                <p className="mb-4 font-mondwest text-[0.75rem] leading-relaxed tracking-[0.02em] text-midground/80 line-clamp-3">
                  {skill.description}
                </p>

                {/* Footer */}
                <div className="flex items-center justify-between border-t border-current/10 pt-3 mb-3">
                  <div className="flex items-center gap-3 text-[0.65rem] opacity-60">
                    <span>{skill.author}</span>
                    <span>{skill.subscriberCount} 人订阅</span>
                  </div>
                </div>

                {/* Subscribe Button */}
                <Button
                  onClick={() => handleSubscribe(skill.id)}
                  className={cn(
                    "w-full flex items-center justify-center gap-2",
                    "font-mondwest text-[0.7rem] tracking-[0.1em] uppercase",
                    "px-4 py-2.5 border transition-colors",
                    isSubscribed
                      ? "border-current/60 bg-current/20 text-midground hover:bg-current/30"
                      : "border-current/30 bg-current/10 text-midground hover:bg-current/20",
                  )}
                >
                  {isSubscribed ? (
                    <>
                      <Heart className="h-3.5 w-3.5 fill-current" />
                      已订阅
                    </>
                  ) : (
                    <>
                      <Heart className="h-3.5 w-3.5" />
                      + 订阅
                    </>
                  )}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
