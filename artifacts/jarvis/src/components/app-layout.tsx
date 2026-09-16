import { Link, useLocation } from "wouter";
import { useUser, UserButton } from "@clerk/react";
import { LayoutDashboard, MessageSquare, Brain, Settings, Sparkles, FileText, ListChecks, Menu, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", icon: LayoutDashboard, label: "Home" },
  { href: "/chat",      icon: MessageSquare,   label: "Chat"   },
  { href: "/memories",  icon: Brain,           label: "Memory" },
  { href: "/notes",     icon: FileText,        label: "Notes" },
  { href: "/routines",  icon: ListChecks,      label: "Routines" },
  { href: "/settings",  icon: Settings,        label: "Settings" },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user } = useUser();
  const [mobileOpen, setMobileOpen] = useState(false);

  const displayName = user?.firstName ?? user?.emailAddresses[0]?.emailAddress?.split("@")[0] ?? "User";

  return (
    <div className="flex min-h-[100dvh] bg-background overflow-hidden">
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
        <div className="md:hidden fixed inset-0 z-30 bg-background/80 backdrop-blur-sm pt-16">
          <nav className="bg-sidebar border-b border-border/70 p-3 space-y-1">
            {navItems.map((item) => {
              const isActive = location === item.href || location.startsWith(item.href + "/");
              return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={cn("flex items-center gap-3 rounded-xl px-4 py-3 text-sm", isActive ? "bg-primary/10 text-primary" : "text-muted-foreground")}>
                <item.icon className="w-4 h-4" /><span>{item.label}</span>
              </Link>;
            })}
          </nav>
        </div>
      )}
      {/* Sidebar */}
      <aside
        className="hidden md:flex w-60 flex-shrink-0 border-r border-sidebar-border/70 bg-sidebar flex-col"
      >
        {/* Logo */}
        <div className="p-5 border-b border-border/40">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-primary/10 border border-primary/35">
                <Sparkles className="w-4 h-4 text-primary" />
              </div>
            </div>
            <div>
               <p className="text-[10px] text-muted-foreground tracking-[0.16em] uppercase">Personal companion</p>
               <h1 className="text-base font-bold tracking-[0.18em] text-primary">OMNIX</h1>
            </div>
          </div>
        </div>

        {/* Greeting */}
         <div className="px-5 py-4 border-b border-sidebar-border/70">
          <p className="text-xs text-muted-foreground">Welcome back,</p>
          <p className="text-sm font-semibold text-foreground/90 truncate">{displayName}</p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const isActive =
              location === item.href || location.startsWith(item.href + "/");
            return (
              <Link key={item.href} href={item.href}>
                <div
                  className={cn(
                     "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 cursor-pointer group",
                    isActive
                      ? "omni-card-active text-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-white/[0.03] border border-transparent"
                  )}
                >
                  <item.icon
                    className={cn(
                      "w-4 h-4 transition-all shrink-0",
                      isActive
                           ? "text-primary"
                        : "group-hover:text-primary/70"
                    )}
                  />
                  <span className="text-sm font-medium">{item.label}</span>
                  {isActive && (
                    <div
                      className="ml-auto w-1.5 h-1.5 rounded-full bg-primary"

                    />
                  )}
                </div>
              </Link>
            );
          })}
        </nav>

        {/* User */}
         <div className="px-5 py-4 border-t border-sidebar-border/70">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-[10px] text-muted-foreground tracking-[0.14em] uppercase">
              Omni · ready
            </span>
          </div>
          <div className="flex items-center gap-3 px-1">
            <UserButton />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate text-foreground/80">{displayName}</p>
              <p className="text-[10px] text-muted-foreground">Active</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
       <main className="flex-1 min-w-0 overflow-auto bg-background relative pt-16 md:pt-0">
         <div className="absolute inset-0 bg-grid opacity-30 pointer-events-none" />
         <div className="relative z-10 min-h-full">{children}</div>
      </main>
    </div>
  );
}
