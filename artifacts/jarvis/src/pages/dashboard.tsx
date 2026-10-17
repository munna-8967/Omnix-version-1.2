import { useState, useRef, useEffect, useCallback } from "react";
import { useUser } from "@clerk/react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Sparkles, Mic, Brain, Zap, MessageSquare } from "lucide-react";
import {
  useGetDashboardStats,
  useCreateOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { savePendingChatPrompt } from "@/lib/pending-chat-prompt";
import { createChatTimingUi } from "@/lib/chat-timing";

// ─── Types ────────────────────────────────────────────────────────────────────
type OrbState = "idle" | "listening" | "thinking" | "responding" | "executing";

const STATE_CONFIG: Record<OrbState, {
  core: string; glow: string; glowOuter: string; speed: string;
  label: string; labelColor: string; anim: string;
  ringColor: string; waveColor: string;
}> = {
  idle: {
    core:       "radial-gradient(circle at 34% 28%, rgba(255,255,255,0.18) 0%, #2aa7ad 32%, #176b78 100%)",
    glow:       "rgba(42,167,173,0.34)",
    glowOuter:  "rgba(42,167,173,0.12)",
    speed:      "3.2s",
    label:      "Tap to speak",
    labelColor: "rgba(118,211,214,0.82)",
    anim:       "orb-breathe",
    ringColor:  "rgba(42,167,173,",
    waveColor:  "#76d3d6",
  },
  listening: {
    core:       "radial-gradient(circle at 34% 28%, rgba(255,255,255,0.22) 0%, #d06f67 28%, #9e464f 100%)",
    glow:       "rgba(208,111,103,0.38)",
    glowOuter:  "rgba(208,111,103,0.14)",
    speed:      "0.85s",
    label:      "Listening…",
    labelColor: "#f1aaa4",
    anim:       "orb-listen",
    ringColor:  "rgba(208,111,103,",
    waveColor:  "#f1aaa4",
  },
  thinking: {
    core:       "radial-gradient(circle at 34% 28%, rgba(255,255,255,0.18) 0%, #c38c43 30%, #80602d 100%)",
    glow:       "rgba(195,140,67,0.34)",
    glowOuter:  "rgba(195,140,67,0.12)",
    speed:      "1.5s",
    label:      "Thinking…",
    labelColor: "#e8bd76",
    anim:       "orb-think",
    ringColor:  "rgba(195,140,67,",
    waveColor:  "#e8bd76",
  },
  responding: {
    core:       "radial-gradient(circle at 34% 28%, rgba(255,255,255,0.18) 0%, #059669 30%, #2563eb 100%)",
    glow:       "rgba(5,150,105,0.55)",
    glowOuter:  "rgba(5,150,105,0.18)",
    speed:      "2s",
    label:      "Responding…",
    labelColor: "#6ee7b7",
    anim:       "orb-breathe",
    ringColor:  "rgba(5,150,105,",
    waveColor:  "#6ee7b7",
  },
  executing: {
    core:       "radial-gradient(circle at 34% 28%, rgba(255,255,255,0.28) 0%, #f59e0b 25%, #7c3aed 100%)",
    glow:       "rgba(245,158,11,0.65)",
    glowOuter:  "rgba(245,158,11,0.22)",
    speed:      "0.45s",
    label:      "Executing…",
    labelColor: "#fde68a",
    anim:       "orb-execute",
    ringColor:  "rgba(245,158,11,",
    waveColor:  "#fde68a",
  },
};

const WAVE_BARS = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2 - Math.PI / 2;
  return {
    x:     Math.cos(angle) * 128,
    y:     Math.sin(angle) * 128,
    angle: (i / 20) * 360,
    h:     8 + (i % 3) * 9 + (i % 7) * 4,
    dur:   `${0.32 + (i % 6) * 0.065}s`,
    delay: `${(i / 20) * 0.45}s`,
  };
});

// ─── Orb ─────────────────────────────────────────────────────────────────────
function OmniOrb({ state, onTap }: { state: OrbState; onTap: () => void }) {
  const cfg = STATE_CONFIG[state];
  const OrbIcon = state === "idle" ? Sparkles
    : state === "listening" ? Mic
    : state === "thinking" ? Brain
    : state === "responding" ? MessageSquare
    : Zap;

  return (
    <div className="relative flex items-center justify-center animate-float-orb" style={{ width: 240, height: 240 }}>
      <div className="absolute rounded-full pointer-events-none" style={{
        inset: -36,
        background: `radial-gradient(circle, ${cfg.glowOuter} 0%, transparent 65%)`,
        filter: "blur(32px)",
        animation: `${cfg.anim} ${cfg.speed} ease-in-out infinite`,
        willChange: "transform",
      }} />
      <div className="absolute rounded-full pointer-events-none" style={{
        inset: 10, border: `1px solid ${cfg.ringColor}0.15)`, animation: "ripple 3s ease-out infinite",
      }} />
      <div className="absolute rounded-full pointer-events-none" style={{
        inset: 20, border: `1px dashed ${cfg.ringColor}0.2)`,
      }} />
      <div className="absolute rounded-full pointer-events-none" style={{
        inset: 44, border: `1px solid ${cfg.ringColor}0.35)`,
      }} />
      <button
        type="button"
        onClick={onTap}
        disabled={state !== "idle" && state !== "listening"}
        aria-label={state === "listening" ? "Stop listening" : state === "idle" ? "Start voice conversation" : STATE_CONFIG[state].label}
        className="absolute rounded-full cursor-pointer select-none disabled:cursor-default"
        style={{
           inset: 62,
          background: cfg.core,
          boxShadow: `0 0 32px ${cfg.glow}, 0 0 64px ${cfg.glowOuter}, inset 0 1px 0 rgba(255,255,255,0.15)`,
          animation: `${cfg.anim} ${cfg.speed} ease-in-out infinite`,
          willChange: "transform",
          transition: "box-shadow 0.6s ease, background 0.6s ease",
        }}
      />
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
         <OrbIcon className="w-10 h-10" style={{
          color: "#fff",
          filter: `drop-shadow(0 0 12px ${cfg.glow})`,
          opacity: state === "listening" ? 0.95 : 0.85,
        }} />
      </div>
      {(state === "listening" || state === "thinking") && WAVE_BARS.map((bar, i) => (
        <div key={i} className="absolute pointer-events-none" style={{
          left: "50%", top: "50%",
          transformOrigin: "bottom center",
          transform: `translate(calc(-50% + ${bar.x}px), calc(-50% + ${bar.y}px)) rotate(${bar.angle}deg)`,
          width: 3, height: bar.h,
        }}>
          <div style={{
            width: "100%", height: "100%", borderRadius: 3,
            background: cfg.waveColor,
            opacity: state === "thinking" ? 0.4 : 0.85,
            animation: `wave-bar ${bar.dur} ease-in-out infinite`,
            animationDelay: bar.delay,
            transformOrigin: "bottom center",
          }} />
        </div>
      ))}
    </div>
  );
}

// ─── Time-aware greeting ──────────────────────────────────────────────────────
function buildGreeting(firstName: string, hour: number, totalConversations: number): string {
  const greeting = hour < 10
    ? `Good morning, ${firstName}. How would you like to begin?`
    : hour < 13
    ? `Morning energy is high, ${firstName}. What's on your mind?`
    : hour < 17
    ? `Afternoon check-in, ${firstName}. ${totalConversations > 0 ? `${totalConversations} conversation${totalConversations > 1 ? "s" : ""} so far today.` : "What are you thinking about?"}`
    : hour < 21
    ? `Evening, ${firstName}. The day is winding down.`
    : `Late night, ${firstName}. I'm here.`;

  return greeting;
}

// ─── Web commands ─────────────────────────────────────────────────────────────
const WEB_COMMANDS: { match: RegExp; url: string; label: string }[] = [
  { match: /youtube/i,        url: "https://youtube.com",      label: "YouTube"   },
  { match: /spotify/i,        url: "https://open.spotify.com", label: "Spotify"   },
  { match: /netflix/i,        url: "https://netflix.com",      label: "Netflix"   },
  { match: /\bgoogle\b/i,     url: "https://google.com",       label: "Google"    },
  { match: /maps/i,           url: "https://maps.google.com",  label: "Maps"      },
  { match: /weather/i,        url: "https://weather.com",      label: "Weather"   },
  { match: /instagram/i,      url: "https://instagram.com",    label: "Instagram" },
  { match: /twitter|x\.com/i, url: "https://x.com",           label: "X"         },
];

// ─── Dashboard Page ───────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { user } = useUser();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [orbState, setOrbState]     = useState<OrbState>("idle");
  const [transcript, setTranscript] = useState("");
  const [textInput, setTextInput]   = useState("");
  const [isStartingChat, setIsStartingChat] = useState(false);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const firstName = user?.firstName ?? user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] ?? "there";
  const hour = new Date().getHours();

  const { data: stats }         = useGetDashboardStats();
  const { mutateAsync: createConversation } = useCreateOpenaiConversation();
  const queryClient = useQueryClient();

  const greeting = buildGreeting(
    firstName,
    hour,
    stats?.totalConversations ?? 0,
  );

  const startConversation = useCallback(async (text: string) => {
    const initialMessage = text.trim();
    if (!initialMessage || isStartingChat) return;

    const timing = createChatTimingUi();
    timing.mark("home_chat_submitted");
    setIsStartingChat(true);
    const firstLine = initialMessage.split(/\r?\n/, 1)[0].replace(/\s+/g, " ").trim();
    const title = firstLine.length > 64 ? `${firstLine.slice(0, 63).trimEnd()}…` : firstLine;
    try {
      const conversationCreateStartedAt = timing.now();
      const conversation = await createConversation({ data: { title: title || "New conversation" } });
      timing.mark("conversation_created", {
        durationMs: timing.durationMs(conversationCreateStartedAt),
      });
      const conversationListRefreshStartedAt = timing.now();
      await queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      timing.mark("conversation_list_refresh_completed", {
        durationMs: timing.durationMs(conversationListRefreshStartedAt),
      });
      const promptHandoffSaved = savePendingChatPrompt(conversation.id, initialMessage);
      timing.mark("pending_prompt_handoff", { saved: promptHandoffSaved });
      if (!promptHandoffSaved) {
        toast({
          title: "Conversation created",
          description: "Your browser could not pass the message to chat. Please send it again there.",
          variant: "destructive",
        });
      }
      setTextInput("");
      timing.mark("chat_navigation_started");
      navigate(`/chat/${conversation.id}`);
    } catch {
      timing.mark("home_chat_start_failed");
      setOrbState("idle");
      toast({ title: "Error", description: "Could not start a conversation.", variant: "destructive" });
    } finally {
      timing.mark("home_chat_start_finished");
      setIsStartingChat(false);
    }
  }, [createConversation, isStartingChat, navigate, queryClient, toast]);

  // ── Voice ──────────────────────────────────────────────────────────────────
  const processCommand = useCallback(async (text: string) => {
    if (!text.trim()) { setOrbState("idle"); return; }
    for (const cmd of WEB_COMMANDS) {
      if (cmd.match.test(text)) {
        setOrbState("executing");
        toast({ title: `Opening ${cmd.label}…` });
        window.open(cmd.url, "_blank", "noopener");
        setTimeout(() => { setOrbState("idle"); setTranscript(""); }, 1500);
        return;
      }
    }
    setOrbState("responding");
    await startConversation(text);
    setTranscript("");
  }, [startConversation, toast]);

  const handleOrbTap = useCallback(() => {
    if (orbState === "listening") {
      recRef.current?.stop();
      recRef.current = null;
      if (transcript) {
        setOrbState("thinking");
        setTimeout(() => processCommand(transcript), 500);
      } else {
        setOrbState("idle");
      }
      return;
    }
    if (orbState !== "idle") return;

    type SpeechRecognitionLike = {
      continuous: boolean; interimResults: boolean; lang: string;
      start(): void; stop(): void;
      onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
    };
    const Win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = Win.SpeechRecognition || Win.webkitSpeechRecognition;

    if (!SpeechRec) {
      composerRef.current?.focus();
      toast({ title: "Speech input isn't available", description: "Type your message in the composer below." });
      return;
    }

    setOrbState("listening");
    setTranscript("");
    const rec = new SpeechRec();
    rec.continuous = false; rec.interimResults = true; rec.lang = "en-US";
    recRef.current = rec;

    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) interim += e.results[i][0].transcript;
      setTranscript(interim);
      if (e.results[e.results.length - 1].isFinal) {
        recRef.current = null;
        setOrbState("thinking");
        setTimeout(() => processCommand(interim), 400);
      }
    };
    rec.onerror = () => { setOrbState("idle"); setTranscript(""); recRef.current = null; };
    rec.onend = () => {};
    rec.start();
  }, [orbState, transcript, processCommand, toast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code === "Space" && e.target === document.body && orbState === "idle") {
        e.preventDefault(); handleOrbTap();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [orbState, handleOrbTap]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-5 text-center sm:px-8">
        <div className="mb-2 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <Sparkles className="h-5 w-5 text-primary" />
          </span>
          <h1 className="text-2xl font-semibold tracking-[0.24em] text-foreground sm:text-3xl">OMNIX</h1>
        </div>
        <p className="mb-5 text-sm tracking-wide text-muted-foreground">Think clearly. Move forward.</p>
        <p className="mb-2 max-w-xl text-base font-medium text-foreground/85 sm:text-lg">{greeting}</p>

        <div className="mt-1">
          <OmniOrb state={orbState} onTap={handleOrbTap} />
        </div>
        <div className="min-h-10 max-w-full px-3">
          {transcript && orbState !== "idle" ? (
            <p
              className="max-w-[min(80vw,32rem)] truncate rounded-full px-3 py-1 text-sm font-medium"
              style={{ color: STATE_CONFIG[orbState].labelColor, background: STATE_CONFIG[orbState].glow.replace("0.55", "0.08") }}
            >
              “{transcript}”
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{STATE_CONFIG[orbState].label}</p>
          )}
        </div>
        {orbState === "idle" && (
          <p className="mt-1 text-[11px] text-muted-foreground/55">Tap the presence orb or press Space to speak</p>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void processCommand(textInput);
        }}
        className="shrink-0 border-t border-border/70 bg-background/90 px-3 pt-3 backdrop-blur-xl sm:px-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}
      >
        <div className="mx-auto w-full max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-card/80 p-2 shadow-lg shadow-black/10 transition-colors focus-within:border-primary/40">
            <Textarea
              ref={composerRef}
              aria-label="Start a conversation with Omni"
              value={textInput}
              onChange={(event) => setTextInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void processCommand(textInput);
                }
              }}
              placeholder={`Message Omni…`}
              disabled={isStartingChat}
              rows={1}
              className="max-h-36 min-h-11 resize-none border-0 bg-transparent px-3 py-3 text-sm shadow-none focus-visible:ring-0"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />
            <button
              type="submit"
              disabled={!textInput.trim() || isStartingChat}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Send message"
            >
              {isStartingChat ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <ArrowUp className="h-5 w-5" />}
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-muted-foreground/50">Enter to send · Shift+Enter for a new line</p>
        </div>
      </form>
    </div>
  );
}
