import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, Trash2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useListMemories,
  useDeleteMemory,
  getListMemoriesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

const CATEGORIES = ["general", "preference", "fact", "task", "context", "personal"];

const categoryColors: Record<string, string> = {
  general: "text-cyan-400 border-cyan-400/30 bg-cyan-400/5",
  preference: "text-purple-400 border-purple-400/30 bg-purple-400/5",
  fact: "text-blue-400 border-blue-400/30 bg-blue-400/5",
  task: "text-yellow-400 border-yellow-400/30 bg-yellow-400/5",
  context: "text-green-400 border-green-400/30 bg-green-400/5",
  personal: "text-pink-400 border-pink-400/30 bg-pink-400/5",
};

export default function MemoriesPage() {
  const { data: memories, isLoading } = useListMemories();
  const deleteMemory = useDeleteMemory();
  const queryClient = useQueryClient();

  const [filterCat, setFilterCat] = useState<string>("all");

  async function handleDelete(id: number) {
    await deleteMemory.mutateAsync({ id });
    queryClient.invalidateQueries({ queryKey: getListMemoriesQueryKey() });
  }

  const filtered = memories?.filter((m) => filterCat === "all" || m.category === filterCat) ?? [];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-6">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <div className="mb-2">
          <div>
            <p className="text-xs text-primary/70 tracking-[0.3em] uppercase">Neural Memory Bank</p>
            <h1 className="text-2xl font-bold text-foreground tracking-wide mt-1">Memories</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              View and manage saved memories. Automatic capture from conversations is not supported by the current service.
            </p>
          </div>
        </div>

        {/* Filter */}
        <div className="flex gap-2 flex-wrap mt-4">
          {["all", ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCat(cat)}
              className={cn(
                "px-3 py-1 rounded-full text-xs border transition-all capitalize tracking-wide",
                filterCat === cat
                  ? "bg-primary/15 border-primary/40 text-primary"
                  : "bg-transparent border-border/40 text-muted-foreground hover:border-border"
              )}
              data-testid={`filter-${cat}`}
            >
              {cat}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Stats bar */}
      <div className="hud-card mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-4 sm:flex-nowrap sm:gap-6">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-primary" style={{ filter: "drop-shadow(0 0 4px rgba(0,229,255,0.6))" }} />
          <span className="text-sm text-foreground font-medium">{memories?.length ?? 0} memories stored</span>
        </div>
        <div className="h-1 min-w-16 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-gradient-to-r from-primary/60 to-primary rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, ((memories?.length ?? 0) / 50) * 100)}%` }}
          />
        </div>
        <span className="text-xs text-muted-foreground/50">50 capacity</span>
      </div>

      {/* Memories grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 bg-muted/20 rounded-xl" />
          ))
        ) : filtered.length > 0 ? (
          <AnimatePresence>
            {filtered.map((memory, i) => (
              <motion.div
                key={memory.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: i * 0.04 }}
                className="hud-card p-4 rounded-xl group"
                data-testid={`memory-${memory.id}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <span className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border capitalize mb-2",
                      categoryColors[memory.category] ?? categoryColors.general
                    )}>
                      <Tag className="w-2.5 h-2.5" />
                      {memory.category}
                    </span>
                    <p className="text-sm text-foreground leading-relaxed">{memory.content}</p>
                    <p className="text-xs text-muted-foreground/40 mt-2">
                      {new Date(memory.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => handleDelete(memory.id)}
                    className="h-9 w-9 shrink-0 text-muted-foreground/70 opacity-100 transition-opacity hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100"
                    data-testid={`button-delete-memory-${memory.id}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        ) : (
          <div className="col-span-2 text-center py-16">
            <Brain className="w-10 h-10 text-muted-foreground/20 mx-auto mb-4" />
            <p className="text-muted-foreground/60 tracking-wide">
              {filterCat !== "all" ? `No ${filterCat} memories` : "No memories stored yet"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
