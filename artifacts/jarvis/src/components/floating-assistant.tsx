import { useState } from "react";
import { Mic, X, Sparkles, MessageSquare, Brain, ListChecks, Settings } from "lucide-react";
import { Link } from "wouter";
import WakeWordOverlay from "./wake-word-overlay";

const quickLinks = [
  { icon: MessageSquare, label: "New Chat", href: "/chat" },
  { icon: Brain, label: "Memory", href: "/memories" },
  { icon: ListChecks, label: "Routines", href: "/routines" },
  { icon: Settings, label: "Settings", href: "/settings" },
];

export default function FloatingAssistant() {
  const [expanded, setExpanded] = useState(false);
  const [wakeOpen, setWakeOpen] = useState(false);

  return (
    <>
      <WakeWordOverlay open={wakeOpen} onClose={() => setWakeOpen(false)} />

      {/* Floating container */}
      <div className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3">
        {/* Quick links — visible when expanded */}
        {expanded && (
          <div className="flex flex-col gap-2 items-end animate-slide-up">
            {quickLinks.map(({ icon: Icon, label, href }) => (
              <Link key={href} href={href} onClick={() => setExpanded(false)}>
                <div className="omni-surface flex items-center gap-2 px-4 py-2.5 rounded-2xl cursor-pointer transition-transform hover:-translate-y-0.5">
                  <Icon className="w-4 h-4 text-primary" />
                  <span className="text-sm font-medium text-foreground/90 whitespace-nowrap">{label}</span>
                </div>
              </Link>
            ))}

            {/* Wake word button inside expanded */}
              <button
              onClick={() => { setExpanded(false); setWakeOpen(true); }}
                className="omni-surface flex items-center gap-2 px-4 py-2.5 rounded-2xl transition-transform hover:-translate-y-0.5 text-primary"
            >
              <Mic className="w-4 h-4 text-primary" />
              <span className="text-sm font-semibold text-primary whitespace-nowrap">Hey Omni</span>
            </button>
          </div>
        )}

        {/* Main FAB */}
        <div className="relative">
          {/* Pulse rings */}
          {!expanded && (
            <>
              <div className="absolute -inset-2 rounded-full border border-primary/20 animate-ping" style={{ animationDuration: "3.5s" }} />
            </>
          )}

          <button
            onClick={() => setExpanded((e) => !e)}
            className="w-14 h-14 rounded-2xl flex items-center justify-center transition-transform hover:-translate-y-0.5 active:scale-95 bg-primary text-primary-foreground border border-primary/60"
            aria-label={expanded ? "Close assistant menu" : "Open assistant menu"}
            style={{
              background: expanded ? "hsl(var(--card))" : undefined,
              color: expanded ? "hsl(var(--primary))" : undefined,
            }}
          >
            {expanded
              ? <X className="w-6 h-6 text-primary" />
              : <Sparkles className="w-7 h-7 text-white" style={{ filter: "drop-shadow(0 0 8px rgba(255,255,255,0.6))" }} />
            }
          </button>
        </div>
      </div>
    </>
  );
}
