import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, Trash2, Tag, Pencil, Check, X, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useListMemories, getListMemoriesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

const CATEGORIES = ["general", "preference", "fact", "task", "context", "personal"];
const MAX_LENGTH = 300;
const CAPACITY = 100;

const categoryColors: Record<string, string> = {
  general: "text-cyan-400 border-cyan-400/30 bg-cyan-400/5",
  preference: "text-purple-400 border-purple-400/30 bg-purple-400/5",
  fact: "text-blue-400 border-blue-400/30 bg-blue-400/5",
  task: "text-yellow-400 border-yellow-400/30 bg-yellow-400/5",
  context: "text-green-400 border-green-400/30 bg-green-400/5",
  personal: "text-pink-400 border-pink-400/30 bg-pink-400/5",
};

const selectClass =
  "h-9 rounded-md border border-input bg-background px-2 text-sm capitalize text-foreground";

// Plain fetch on purpose: same-origin, the browser sends the login cookie.
async function memoryRequest(method: string, path: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const data = await res.json();
      if (data && typeof data.error === "string") message = data.error;
    } catch {
      /* keep the default message */
    }
    throw new Error(message);
  }
  return res.status === 204 ? null : res.json();
}

export default function MemoriesPage() {
  const { data: rawMemories, isLoading } = useListMemories();
  const memories = Array.isArray(rawMemories) ? rawMemories : undefined;
  const queryClient = useQueryClient();

  const [filterCat, setFilterCat] = useState("all");
  const [search, setSearch] = useState("");

  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editCategory, setEditCategory] = useState("general");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: getListMemoriesQueryKey() });

  async function handleAdd() {
    if (!newContent.trim() || adding) return;
    setAdding(true);
    setAddError("");
    try {
      await memoryRequest("POST", "/api/memories", { content: newContent, category: newCategory });
      setNewContent("");
      await refresh();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setAdding(false);
    }
  }

  function startEdit(id: number, content: string, category: string) {
    setEditingId(id);
    setEditContent(content);
    setEditCategory(category);
    setEditError("");
  }

  async function handleSave() {
    if (editingId === null || saving) return;
    setSaving(true);
    setEditError("");
    try {
      await memoryRequest("PATCH", `/api/memories/${editingId}`, {
        content: editContent,
        category: editCategory,
      });
      setEditingId(null);
      await refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    if (!window.confirm("Delete this memory?")) return;
    try {
      await memoryRequest("DELETE", `/api/memories/${id}`);
      await refresh();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not delete.");
    }
  }

  const query = search.trim().toLowerCase();
  const filtered =
    memories?.filter(
      (m) =>
        (filterCat === "all" || m.category === filterCat) &&
        (query === "" || m.content.toLowerCase().includes(query)),
    ) ?? [];
  const count = memories?.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6 sm:py-6">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-6">
        <p className="text-xs text-primary/70 tracking-[0.3em] uppercase">Neural Memory Bank</p>
        <h1 className="text-2xl font-bold text-foreground tracking-wide mt-1">Memories</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          OMNIX saves important things you tell it about yourself and uses them in every chat. You can
          also say "remember that..." in a chat. It does not save passwords or card/ID numbers, and it
          skips sensitive topics unless you ask it to remember them. Edit or delete anything here.
        </p>
      </motion.div>

      {/* Add memory */}
      <div className="hud-card mb-6 rounded-xl p-4">
        <p className="mb-2 text-sm font-medium text-foreground">Add a memory</p>
        <Textarea
          value={newContent}
          onChange={(e) => setNewContent(e.target.value.slice(0, MAX_LENGTH))}
          placeholder="Example: I prefer short answers in Hinglish."
          rows={2}
          data-testid="input-new-memory"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className={selectClass}
            data-testid="select-new-category"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <Button onClick={handleAdd} disabled={adding || !newContent.trim()} size="sm" data-testid="button-add-memory">
            <Plus className="mr-1 h-4 w-4" />
            {adding ? "Saving..." : "Add"}
          </Button>
          <span className="ml-auto text-xs text-muted-foreground/60">
            {newContent.length}/{MAX_LENGTH}
          </span>
        </div>
        {addError && <p className="mt-2 text-xs text-destructive">{addError}</p>}
      </div>

      {/* Search and filter */}
      <div className="mb-3 relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search memories"
          className="pl-9"
          data-testid="input-search-memories"
        />
      </div>
      <div className="flex gap-2 flex-wrap mb-4">
        {["all", ...CATEGORIES].map((cat) => (
          <button
            key={cat}
            onClick={() => setFilterCat(cat)}
            className={cn(
              "px-3 py-1 rounded-full text-xs border transition-all capitalize tracking-wide",
              filterCat === cat
                ? "bg-primary/15 border-primary/40 text-primary"
                : "bg-transparent border-border/40 text-muted-foreground hover:border-border",
            )}
            data-testid={`filter-${cat}`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Stats bar */}
      <div className="hud-card mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-4 sm:flex-nowrap sm:gap-6">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-primary" />
          <span className="text-sm text-foreground font-medium">{count} memories stored</span>
        </div>
        <div className="h-1 min-w-16 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-gradient-to-r from-primary/60 to-primary rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, (count / CAPACITY) * 100)}%` }}
          />
        </div>
        <span className="text-xs text-muted-foreground/50">{CAPACITY} capacity</span>
      </div>

      {/* Memories grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24 bg-muted/20 rounded-xl" />)
        ) : filtered.length > 0 ? (
          <AnimatePresence>
            {filtered.map((memory) => (
              <motion.div
                key={memory.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="hud-card p-4 rounded-xl group"
                data-testid={`memory-${memory.id}`}
              >
                {editingId === memory.id ? (
                  <div>
                    <Textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value.slice(0, MAX_LENGTH))}
                      rows={3}
                      data-testid={`input-edit-memory-${memory.id}`}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className={selectClass}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <Button size="sm" onClick={handleSave} disabled={saving || !editContent.trim()}>
                        <Check className="mr-1 h-4 w-4" />
                        {saving ? "Saving..." : "Save"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        <X className="mr-1 h-4 w-4" />
                        Cancel
                      </Button>
                    </div>
                    {editError && <p className="mt-2 text-xs text-destructive">{editError}</p>}
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border capitalize mb-2",
                          categoryColors[memory.category] ?? categoryColors.general,
                        )}
                      >
                        <Tag className="w-2.5 h-2.5" />
                        {memory.category}
                      </span>
                      <p className="text-sm text-foreground leading-relaxed break-words">{memory.content}</p>
                      <p className="text-xs text-muted-foreground/40 mt-2">
                        {new Date(memory.createdAt).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                    <div className="flex shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => startEdit(memory.id, memory.content, memory.category)}
                        className="h-9 w-9 text-muted-foreground/70 hover:text-primary"
                        data-testid={`button-edit-memory-${memory.id}`}
                      >
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDelete(memory.id)}
                        className="h-9 w-9 text-muted-foreground/70 hover:text-destructive"
                        data-testid={`button-delete-memory-${memory.id}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        ) : (
          <div className="col-span-2 text-center py-16">
            <Brain className="w-10 h-10 text-muted-foreground/20 mx-auto mb-4" />
            <p className="text-muted-foreground/60 tracking-wide">
              {query || filterCat !== "all" ? "No matching memories" : "No memories stored yet"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
