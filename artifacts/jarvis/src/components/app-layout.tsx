import { Link, useLocation } from "wouter";
import { useAuth, useUser, UserButton } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateOpenaiConversation, useListOpenaiConversations, useDeleteOpenaiConversation,
  getListOpenaiConversationsQueryKey, getGetOpenaiConversationQueryKey,
  getCreateOpenaiConversationUrl, getDeleteOpenaiConversationUrl, getOpenaiConversation,
} from "@workspace/api-client-react";
import { LayoutDashboard, Brain, Settings, Sparkles, FileText, Menu, X, Plus, Pin, PinOff, Search, Pencil, Download, Upload, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useConversationPins } from "@/lib/conversation-pins";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";

async function send<T>(url: string, method: "PATCH" | "POST", body: unknown, getToken: () => Promise<string | null>): Promise<T> {
  const token = await getToken();
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

async function downloadBackup(id: number) {
  const c = await getOpenaiConversation(id);
  const backup = {
    format: "omnix-conversation-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    conversation: { id: c.id, title: c.title, createdAt: c.createdAt, messages: c.messages },
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `omnix-chat-${c.id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ConversationContextMenu({ conversationId, title, pinned, onTogglePin, onDeleted, children }: {
  conversationId: number;
  title: string;
  pinned: boolean;
  onTogglePin: () => "pinned" | "unpinned" | null;
  onDeleted: () => void;
  children: ReactNode;
}) {
  const [, setLocation] = useLocation();
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteChat = useDeleteOpenaiConversation();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const swallowClick = useRef(false);

  const refreshList = () => queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
  const cancelPress = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  };

  async function run(action: () => Promise<void>, errorTitle: string) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast({ title: errorTitle, description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  function pin() {
    const result = onTogglePin();
    toast(result ? { title: result === "pinned" ? "Pinned on this device" : "Unpinned" } : { title: "Pinning is unavailable", variant: "destructive" });
  }

  function rename() {
    const next = window.prompt("Rename chat", title)?.replace(/\s+/g, " ").trim();
    if (!next || next === title) return;
    void run(async () => {
      await send(getDeleteOpenaiConversationUrl(conversationId), "PATCH", { title: next }, getToken);
      await refreshList();
      await queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(conversationId) });
      toast({ title: "Chat renamed" });
    }, "Could not rename chat");
  }

  function restore(file: File) {
    void run(async () => {
      let data: unknown;
      try { data = JSON.parse(await file.text()); } catch { throw new Error("That file is not valid JSON."); }
      const r = await send<{ id: number; title: string; messageCount: number }>(`${getCreateOpenaiConversationUrl()}/restore`, "POST", data, getToken);
      await refreshList();
      toast({ title: "Conversation restored", description: `“${r.title}” was added as a new chat.` });
      setLocation(`/chat/${r.id}`);
    }, "Could not restore backup");
  }

  function remove() {
    if (!window.confirm(`Delete “${title}” and all its messages? This cannot be undone.`)) return;
    void run(async () => {
      await deleteChat.mutateAsync({ id: conversationId });
      await refreshList();
      queryClient.removeQueries({ queryKey: getGetOpenaiConversationQueryKey(conversationId) });
      if (pinned) onTogglePin();
      toast({ title: "Conversation deleted" });
      onDeleted();
    }, "Could not delete conversation");
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    swallowClick.current = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const { clientX, clientY } = e;
    origin.current = { x: clientX, y: clientY };
    timer.current = window.setTimeout(() => {
      timer.current = null;
      swallowClick.current = true;
      rowRef.current?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
    }, 500);
  }

  const item = "mr-2 h-4 w-4";
  return (
    <>
      <ContextMenu onOpenChange={(open) => { if (open) swallowClick.current = true; }}>
        <ContextMenuTrigger asChild>
          <div
            ref={rowRef}
            className="select-none"
            onPointerDown={onPointerDown}
            onPointerMove={(e) => origin.current && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 8 && cancelPress()}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onClickCapture={(e) => {
              if (!swallowClick.current) return;
              swallowClick.current = false;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {children}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">
          <ContextMenuItem onSelect={pin}>
            {pinned ? <PinOff className={item} /> : <Pin className={item} />}
            {pinned ? "Unpin on this device" : "Pin on this device"}
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => setTimeout(rename, 0)}><Pencil className={item} />Rename…</ContextMenuItem>
          <ContextMenuItem disabled={busy} onSelect={() => void run(async () => { await downloadBackup(conversationId); toast({ title: "Backup downloaded" }); }, "Could not export conversation")}>
            <Download className={item} />Download JSON backup
          </ContextMenuItem>
          <ContextMenuItem disabled={busy} onSelect={() => fileRef.current?.click()}><Upload className={item} />Restore from backup…</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem className="text-destructive focus:text-destructive" disabled={busy} onSelect={() => setTimeout(remove, 0)}>
            <Trash2 className={item} />Delete conversation…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) restore(file);
        }}
      />
    </>
  );
}

const navItems = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { href: "/memories",  icon: Brain,           label: "Memory" },
  { href: "/notes",     icon: FileText,        label: "Notes" },
];

const settingsItem = { href: "/settings", icon: Settings, label: "Settings" };
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const { user } = useUser();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { data: conversations = [], isLoading: conversationsLoading } = useListOpenaiConversations();
  const { pinnedIds, togglePin } = useConversationPins(user?.id);
  const createConversation = useCreateOpenaiConversation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const displayName = user?.firstName ?? user?.emailAddresses[0]?.emailAddress?.split("@")[0] ?? "User";
  const activeConversationId = location.match(/^\/chat\/(\d+)/)?.[1];
  const searchTerm = searchOpen ? searchQuery.trim().toLowerCase() : "";
  const isSearching = searchTerm.length > 0;
  const recentConversations = [...conversations]
    .filter((conversation) => !isSearching || conversation.title.toLowerCase().includes(searchTerm))
    .sort((left, right) => Number(pinnedIds.has(right.id)) - Number(pinnedIds.has(left.id)));

  function toggleSearch(isCollapsed: boolean) {
    if (isCollapsed) {
      setCollapsed(false);
      setSearchOpen(true);
      return;
    }
    setSearchOpen((open) => !open);
    setSearchQuery("");
  }

  async function startNewChat() {
    try {
      const conversation = await createConversation.mutateAsync({ data: { title: "New conversation" } });
      queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      setMobileOpen(false);
      setLocation(`/chat/${conversation.id}`);
    } catch {
      toast({ title: "Could not start a new chat", variant: "destructive" });
    }
  }

  function renderNavigation(isCollapsed: boolean, isMobile = false) {
    const closeDrawer = () => {
      if (isMobile) setMobileOpen(false);
    };

    const navLink = (item: typeof settingsItem, extra?: string) => {
      const isActive = location === item.href || location.startsWith(item.href + "/");
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={closeDrawer}
          className={cn(
            "flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
            isCollapsed && "justify-center px-0",
            isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground",
            extra
          )}
          title={isCollapsed ? item.label : undefined}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          {!isCollapsed && <span className="truncate">{item.label}</span>}
        </Link>
      );
    };

    return (
      <>
        <div className={cn("flex h-14 shrink-0 items-center justify-between px-4", isCollapsed && "justify-center px-2")}>
          {!isCollapsed && <span className="text-sm font-semibold tracking-[0.16em] text-foreground">OMNIX</span>}
          <button
            type="button"
            onClick={() => toggleSearch(isCollapsed)}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/[0.05] hover:text-foreground",
              searchOpen && !isCollapsed ? "bg-primary/10 text-primary" : "text-muted-foreground"
            )}
            aria-label="Search conversations"
            aria-expanded={searchOpen && !isCollapsed}
            title="Search conversations"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {searchOpen && !isCollapsed && (
          <div className="px-3 pb-1">
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchOpen(false);
                  setSearchQuery("");
                }
              }}
              placeholder="Search conversations…"
              aria-label="Search conversation history"
              className="h-9 w-full rounded-lg border border-border/70 bg-background/60 px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/40"
            />
          </div>
        )}

        <nav aria-label="Main navigation" className={cn("space-y-1 px-3 py-4", isCollapsed && "px-2")}>
          {navItems.map((item) => navLink(item))}
        </nav>

        <section className="flex min-h-0 flex-1 flex-col px-3 pb-3" aria-label="Recent conversations">
          <div className={cn("mb-2 flex items-center px-2", isCollapsed ? "justify-center px-0" : "justify-between")}>
            {!isCollapsed && <p className="text-[11px] font-medium text-muted-foreground">Recent</p>}
            <button
              type="button"
              onClick={startNewChat}
              disabled={createConversation.isPending}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-50"
              aria-label="Create a new conversation"
              title="Create a new conversation"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          {!isCollapsed && (
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
              {conversationsLoading ? (
                <div className="space-y-2 px-2 py-2" aria-label="Loading conversations">
                  {["w-4/5", "w-3/5", "w-2/3"].map((w) => <div key={w} className={`h-3 ${w} animate-pulse rounded bg-muted`} />)}
                </div>
              ) : recentConversations.length ? (
                (isSearching ? recentConversations : recentConversations.slice(0, 18)).map((conversation) => {
                  const active = String(conversation.id) === activeConversationId;
                  return (
                    <ConversationContextMenu
                      key={conversation.id}
                      conversationId={conversation.id}
                      title={conversation.title}
                      pinned={pinnedIds.has(conversation.id)}
                      onTogglePin={() => togglePin(conversation.id)}
                      onDeleted={() => {
                        if (active) setLocation("/dashboard");
                      }}
                    >
                      <Link
                        href={`/chat/${conversation.id}`}
                        onClick={closeDrawer}
                        draggable={false}
                        className={cn(
                          "flex items-center gap-2 truncate rounded-lg px-3 py-2 text-[13px] transition-colors",
                          active ? "bg-white/[0.07] text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                        )}
                        title={conversation.title}
                      >
                        {pinnedIds.has(conversation.id) && <Pin className="h-3 w-3 shrink-0 text-primary" />}
                        <span className="truncate">{conversation.title}</span>
                      </Link>
                    </ConversationContextMenu>
                  );
                })
              ) : (
                <p className="px-3 py-2 text-xs leading-relaxed text-muted-foreground/80">{isSearching ? "No conversations match your search." : "Your conversations will appear here."}</p>
              )}
            </div>
          )}
        </section>

        <div className={cn("mt-auto border-t border-border/70 p-4", isCollapsed && "px-2")}>
          <div className={cn("flex items-center gap-3", isCollapsed && "justify-center")}>
            <UserButton />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground/90">{displayName}</p>
              </div>
            )}
          </div>
          {navLink(settingsItem, "mt-3")}
        </div>
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] bg-background overflow-hidden">
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" />
          <aside className="relative flex h-full w-[min(86vw,320px)] flex-col border-r border-border/70 bg-sidebar shadow-2xl">
            {renderNavigation(false, true)}
          </aside>
        </div>
      )}
      {/* Sidebar */}
      <aside
        className={cn(
          "hidden md:flex h-full flex-shrink-0 flex-col border-r border-sidebar-border/70 bg-sidebar transition-[width] duration-200",
          collapsed ? "w-[4.5rem]" : "w-[17rem]"
        )}
      >
        {renderNavigation(collapsed)}
      </aside>

      {/* Main content */}
      <main className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-20" />
        <header className="relative z-40 flex h-16 shrink-0 items-center justify-between border-b border-border/70 bg-sidebar/95 px-4 backdrop-blur-xl sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground md:hidden"
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="hidden h-10 w-10 items-center justify-center rounded-xl border border-border/70 text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground md:flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href="/dashboard" className="ml-auto flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
              <Sparkles className="h-4 w-4 text-primary" />
            </span>
            <span className="text-sm font-semibold tracking-[0.16em] text-foreground">OMNIX</span>
          </Link>
        </header>
        <div className="relative z-10 min-h-0 flex-1 overflow-auto">{children}</div>
      </main>
    </div>
  );
}
