import { Link, useLocation } from "wouter";
import { useUser, UserButton } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateOpenaiConversation, useListOpenaiConversations, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { LayoutDashboard, MessageSquare, Brain, Settings, Sparkles, FileText, ListChecks, Menu, X, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const navItems = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { href: "/chat",      icon: MessageSquare,   label: "Chat"   },
  { href: "/memories",  icon: Brain,           label: "Memory" },
  { href: "/notes",     icon: FileText,        label: "Notes" },
  { href: "/routines",  icon: ListChecks,      label: "Routines" },
  { href: "/settings",  icon: Settings,        label: "Settings" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const { user } = useUser();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { data: conversations = [], isLoading: conversationsLoading } = useListOpenaiConversations();
  const createConversation = useCreateOpenaiConversation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const displayName = user?.firstName ?? user?.emailAddresses[0]?.emailAddress?.split("@")[0] ?? "User";
  const activeConversationId = location.match(/^\/chat\/(\d+)/)?.[1];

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

    return (
      <>
        <div className={cn("flex items-center gap-2", isCollapsed ? "justify-center px-2 py-4" : "justify-between px-4 py-4")}>
          {!isCollapsed && (
            <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0" onClick={closeDrawer}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
                <Sparkles className="h-4 w-4 text-primary" />
              </span>
              <span className="text-sm font-semibold tracking-[0.16em] text-foreground">OMNIX</span>
            </Link>
          )}
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          )}
        </div>

        <div className={cn("px-3", isCollapsed && "px-2")}>
          <button
            type="button"
            onClick={startNewChat}
            disabled={createConversation.isPending}
            className={cn(
              "flex min-h-10 w-full items-center gap-2 rounded-xl border border-border/80 bg-white/[0.025] px-3 text-sm text-foreground transition-colors hover:border-primary/30 hover:bg-primary/[0.06] disabled:opacity-50",
              isCollapsed && "justify-center px-0"
            )}
            aria-label="Start a new chat"
            title={isCollapsed ? "New chat" : undefined}
          >
            <Plus className="h-4 w-4 shrink-0 text-primary" />
            {!isCollapsed && <span>New chat</span>}
          </button>
        </div>

        <nav aria-label="Main navigation" className={cn("space-y-1 px-3 py-4", isCollapsed && "px-2")}>
          {navItems.map((item) => {
            const isActive = location === item.href || location.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeDrawer}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors",
                  isCollapsed && "justify-center px-0",
                  isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                )}
                title={isCollapsed ? item.label : undefined}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {!isCollapsed && (
          <section className="flex min-h-0 flex-1 flex-col px-3 pb-3" aria-label="Recent conversations">
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-[11px] font-medium text-muted-foreground">Recent</p>
              <Link href="/chat" onClick={closeDrawer} className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground">
                All chats
              </Link>
            </div>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
              {conversationsLoading ? (
                <div className="space-y-2 px-2 py-2" aria-label="Loading conversations">
                  <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              ) : conversations.length ? (
                conversations.slice(0, 18).map((conversation) => {
                  const active = String(conversation.id) === activeConversationId;
                  return (
                    <Link
                      key={conversation.id}
                      href={`/chat/${conversation.id}`}
                      onClick={closeDrawer}
                      className={cn(
                        "block truncate rounded-lg px-3 py-2 text-[13px] transition-colors",
                        active ? "bg-white/[0.07] text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                      )}
                      title={conversation.title}
                    >
                      {conversation.title}
                    </Link>
                  );
                })
              ) : (
                <p className="px-3 py-2 text-xs leading-relaxed text-muted-foreground/80">Your conversations will appear here.</p>
              )}
            </div>
          </section>
        )}

        <div className={cn("mt-auto border-t border-border/70 p-4", isCollapsed && "px-2")}>
          <div className={cn("flex items-center gap-3", isCollapsed && "justify-center")}>
            <UserButton />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground/90">{displayName}</p>
                <p className="text-xs text-muted-foreground">OMNIX companion</p>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] bg-background overflow-hidden">
      <div className="md:hidden fixed inset-x-0 top-0 z-40 h-16 border-b border-border/70 bg-sidebar/95 backdrop-blur-xl flex items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2" onClick={() => setMobileOpen(false)}>
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <span className="font-semibold tracking-[0.16em] text-sm text-foreground">OMNIX</span>
        </Link>
        <button type="button" onClick={() => setMobileOpen((open) => !open)} className="w-10 h-10 rounded-xl border border-border/70 flex items-center justify-center text-muted-foreground hover:text-foreground" aria-label="Toggle navigation">
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" />
          <aside className="relative flex h-full w-[min(86vw,320px)] flex-col border-r border-border/70 bg-sidebar shadow-2xl">
            <div className="flex items-center justify-end px-3 pt-3">
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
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
      <main className="relative h-full min-w-0 flex-1 overflow-auto bg-background pt-16 md:pt-0">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-20" />
        <div className="relative z-10 min-h-full">{children}</div>
      </main>
    </div>
  );
}
