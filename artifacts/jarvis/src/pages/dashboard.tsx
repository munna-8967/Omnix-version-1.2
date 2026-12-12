import { useState, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Sparkles } from "lucide-react";
import {
  useCreateOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { savePendingChatPrompt } from "@/lib/pending-chat-prompt";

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

// ─── Rotating tagline (changes on every app reopen / page load) ───────────────
const TAGLINES = [
  "Think clearly. Move forward.",
  "One clear step at a time.",
  "Less noise. More progress.",
  "Ask better. Decide faster.",
  "Small steps, steady momentum.",
  "Focus on what matters next.",
  "Clarity first. Action next.",
  "Turn ideas into progress.",
];
function pickTagline(): string {
  let last = -1;
  try { last = Number(localStorage.getItem("omnix:tagline-index") ?? "-1"); } catch { /* storage blocked */ }
  let i = Math.floor(Math.random() * TAGLINES.length);
  if (TAGLINES.length > 1 && i === last) i = (i + 1) % TAGLINES.length;
  try { localStorage.setItem("omnix:tagline-index", String(i)); } catch { /* ignore */ }
  return TAGLINES[i];
}
const TAGLINE = pickTagline(); // computed once per page load

// ─── Dashboard Page ───────────────────────────────────────────────────────────
export default function DashboardPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [textInput, setTextInput]   = useState("");
  const [isStartingChat, setIsStartingChat] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const { mutateAsync: createConversation } = useCreateOpenaiConversation();
  const queryClient = useQueryClient();

  const startConversation = useCallback(async (text: string) => {
    const initialMessage = text.trim();
    if (!initialMessage || isStartingChat) return;

    setIsStartingChat(true);
    const firstLine = initialMessage.split(/\r?\n/, 1)[0].replace(/\s+/g, " ").trim();
    const title = firstLine.length > 64 ? `${firstLine.slice(0, 63).trimEnd()}…` : firstLine;
    try {
      const conversation = await createConversation({ data: { title: title || "New conversation" } });
      await queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      if (!savePendingChatPrompt(conversation.id, initialMessage)) {
        toast({
          title: "Conversation created",
          description: "Your browser could not pass the message to chat. Please send it again there.",
          variant: "destructive",
        });
      }
      setTextInput("");
      navigate(`/chat/${conversation.id}`);
    } catch {
      toast({ title: "Error", description: "Could not start a conversation.", variant: "destructive" });
    } finally {
      setIsStartingChat(false);
    }
  }, [createConversation, isStartingChat, navigate, queryClient, toast]);

  const processCommand = useCallback(async (text: string) => {
    if (!text.trim()) return;
    for (const cmd of WEB_COMMANDS) {
      if (cmd.match.test(text)) {
        toast({ title: `Opening ${cmd.label}…` });
        window.open(cmd.url, "_blank", "noopener");
        return;
      }
    }
    await startConversation(text);
  }, [startConversation, toast]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-5 text-center sm:px-8">
        <div className="mb-2 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <Sparkles className="h-5 w-5 text-primary" />
          </span>
          <h1 className="text-2xl font-semibold tracking-[0.24em] text-foreground sm:text-3xl">OMNIX</h1>
        </div>
        <p className="mb-5 text-sm tracking-wide text-muted-foreground">{TAGLINE}</p>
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
