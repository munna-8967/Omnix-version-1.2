import { useState, useRef, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Send, Mic, MicOff, Loader2, Sparkles, Copy, Check, Volume2, Square } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { useGetOpenaiConversation, getGetOpenaiConversationQueryKey, getSendOpenaiMessageUrl, getSendOpenaiVoiceMessageUrl } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth, useUser } from "@clerk/react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useConversationPins } from "@/lib/conversation-pins";
import { consumePendingChatPrompt } from "@/lib/pending-chat-prompt";
import { createChatTimingUi } from "@/lib/chat-timing";
import ConversationActionsMenu from "@/components/conversation-actions-menu";
import { useLocation } from "wouter";

interface ChatDetailPageProps { id: number; }

interface StreamedMessage {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  isVoice?: boolean;
}

function MessageBody({ content }: { content: string }) {
  const blocks: Array<{ type: "text"; value: string } | { type: "code"; value: string; language: string }> = [];
  const fencePattern = /```([^\n`]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fencePattern.exec(content)) !== null) {
    if (match.index > lastIndex) blocks.push({ type: "text", value: content.slice(lastIndex, match.index) });
    blocks.push({ type: "code", value: match[2].replace(/\n$/, ""), language: match[1].trim() });
    lastIndex = fencePattern.lastIndex;
  }
  if (lastIndex < content.length) blocks.push({ type: "text", value: content.slice(lastIndex) });

  function renderTextBlock(value: string, blockIndex: number) {
    const lines = value.split("\n");
    const output: React.ReactNode[] = [];
    let paragraph: string[] = [];
    let listItems: Array<{ text: string; ordered: boolean }> = [];

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const text = paragraph.join(" ").trim();
      if (text) output.push(<p key={`p-${blockIndex}-${output.length}`} className="m-0">{renderInline(text)}</p>);
      paragraph = [];
    };
    const flushList = () => {
      if (!listItems.length) return;
      const ordered = listItems[0].ordered;
      const items = listItems;
      const List = ordered ? "ol" : "ul";
      output.push(
        <List key={`list-${blockIndex}-${output.length}`} className={cn("my-2 space-y-1 pl-5", ordered ? "list-decimal" : "list-disc")}>
          {items.map((item, index) => <li key={index} className="pl-1">{renderInline(item.text)}</li>)}
        </List>
      );
      listItems = [];
    };

    lines.forEach((line) => {
      const bullet = line.match(/^\s*[-*]\s+(.+)$/);
      const number = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (bullet || number) {
        flushParagraph();
        const ordered = Boolean(number);
        if (listItems.length && listItems[0].ordered !== ordered) flushList();
        listItems.push({ text: (bullet ?? number)![1], ordered });
        return;
      }
      flushList();
      if (!line.trim()) {
        flushParagraph();
        return;
      }
      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        flushParagraph();
        output.push(<h3 key={`h-${blockIndex}-${output.length}`} className="m-0 text-[1.02em] font-semibold text-foreground">{renderInline(heading[2])}</h3>);
        return;
      }
      paragraph.push(line.trim());
    });
    flushList();
    flushParagraph();
    return output;
  }

  function renderInline(text: string) {
    return text.split(/(`[^`]+`)/g).map((part, index) =>
      part.startsWith("`") && part.endsWith("`")
        ? <code key={index} className="rounded-md border border-border/70 bg-background/70 px-1.5 py-0.5 font-mono text-[0.9em] text-primary">{part.slice(1, -1)}</code>
        : part
    );
  }

  return (
    <div className="chat-prose min-w-0 space-y-3 [overflow-wrap:anywhere]">
      {blocks.map((block, index) =>
        block.type === "code" ? (
          <div key={`code-${index}`} className="max-w-full overflow-hidden rounded-xl border border-border/70 bg-background/70">
            {block.language && <div className="border-b border-border/70 px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">{block.language}</div>}
            <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-relaxed sm:text-[13px]"><code>{block.value}</code></pre>
          </div>
        ) : (
          <div key={`text-${index}`} className="space-y-2">{renderTextBlock(block.value, index)}</div>
        )
      )}
    </div>
  );
}

export default function ChatDetailPage({ id }: ChatDetailPageProps) {
  const { data: conversation, isLoading } = useGetOpenaiConversation(id);
  const { getToken } = useAuth();
  const { user } = useUser();
  const [, setLocation] = useLocation();
  const { pinnedIds, togglePin } = useConversationPins(user?.id);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const [streamedMessages, setStreamedMessages] = useState<StreamedMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [canStopGeneration, setCanStopGeneration] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearLatestRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sendAbortRef = useRef<AbortController | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const firstName = user?.firstName ?? "User";

  const allMessages = [
    ...(conversation?.messages ?? []).map((m) => ({ role: m.role as "user" | "assistant", content: m.content, id: String(m.id) })),
    ...streamedMessages,
  ];

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container || !isNearLatestRef.current) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [conversation?.messages?.length, streamedMessages]);

  function handleMessagesScroll() {
    const container = messagesContainerRef.current;
    if (!container) return;
    const distanceFromLatest = container.scrollHeight - container.scrollTop - container.clientHeight;
    const isNearLatest = distanceFromLatest <= 48;
    isNearLatestRef.current = isNearLatest;
    setShowJumpToLatest((visible) => visible === !isNearLatest ? visible : !isNearLatest);
  }

  function jumpToLatest() {
    const container = messagesContainerRef.current;
    if (!container) return;
    isNearLatestRef.current = true;
    setShowJumpToLatest(false);
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }

  async function sendMessage(messageOverride?: string) {
    const userMsg = (messageOverride ?? input).trim();
    if (!userMsg || isSending) return;
    const timing = createChatTimingUi();
    timing.mark("send_submitted");
    const controller = new AbortController();
    sendAbortRef.current = controller;
    setInput("");
    setIsSending(true);
    setCanStopGeneration(true);

    setStreamedMessages((prev) => [
      ...prev,
      { role: "user", content: userMsg },
      { role: "assistant", content: "", streaming: true },
    ]);

    try {
      const authStartedAt = timing.now();
      timing.mark("authentication_started");
      const token = await getToken();
      timing.mark("authentication_completed", {
        durationMs: timing.durationMs(authStartedAt),
        tokenAvailable: Boolean(token),
      });
      if (controller.signal.aborted) return;
      const url = getSendOpenaiMessageUrl(id);
      const apiRequestStartedAt = timing.now();
      timing.mark("api_request_started");
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Chat-Timing-Id": timing.timingId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content: userMsg }),
        signal: controller.signal,
      });
      timing.mark("api_response_headers_received", {
        durationMs: timing.durationMs(apiRequestStartedAt),
        hasBody: Boolean(response.body),
        statusCode: response.status,
      });

      if (!response.ok || !response.body) throw new Error("Failed to send");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";
      let firstTextReceived = false;
      let doneReceived = false;
      const streamStartedAt = timing.now();
      timing.mark("stream_read_started");

      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        for (const line of text.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.error) {
              toast({ title: "AI Error", description: data.error, variant: "destructive" });
            }
            if (data.content) {
              if (!firstTextReceived) {
                firstTextReceived = true;
                timing.mark("first_text_received", {
                  durationMs: timing.durationMs(apiRequestStartedAt),
                });
              }
              fullContent += data.content;
              setStreamedMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last?.role === "assistant") updated[updated.length - 1] = { ...last, content: fullContent };
                return updated;
              });
            }
            if (data.done) {
              doneReceived = true;
              timing.mark("stream_done_event_received", {
                durationMs: timing.durationMs(streamStartedAt),
              });
              timing.mark("stream_processing_completed", {
                durationMs: timing.durationMs(streamStartedAt),
                doneReceived: true,
                firstTextReceived,
              });
              setStreamedMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last?.role === "assistant") updated[updated.length - 1] = { ...last, streaming: false };
                return updated;
              });
              const refreshStartedAt = timing.now();
              timing.mark("ui_refresh_started");
              await queryClient.refetchQueries({ queryKey: getGetOpenaiConversationQueryKey(id) });
              timing.mark("ui_refresh_completed", {
                durationMs: timing.durationMs(refreshStartedAt),
              });
              setStreamedMessages([]);
              break outer;
            }
          } catch {}
        }
      }
      if (!doneReceived) {
        timing.mark("stream_ended_without_done", {
          durationMs: timing.durationMs(streamStartedAt),
          firstTextReceived,
        });
      }
    } catch {
      if (controller.signal.aborted) {
        timing.mark("send_aborted");
        setStreamedMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last?.role === "assistant") updated[updated.length - 1] = { ...last, streaming: false };
          return updated;
        });
      } else {
        timing.mark("send_failed");
        toast({ title: "Error", description: "Failed to send message.", variant: "destructive" });
        setStreamedMessages((prev) => prev.slice(0, -2));
      }
    } finally {
      timing.mark("send_flow_finished", {
        aborted: controller.signal.aborted,
      });
      setIsSending(false);
      setCanStopGeneration(false);
      if (sendAbortRef.current === controller) sendAbortRef.current = null;
      // If streaming never completed (network/server error), remove any dangling streaming messages
      setStreamedMessages((prev) => {
        if (prev.some((m) => m.streaming)) return prev.slice(0, -2);
        return prev;
      });
    }
  }

  useEffect(() => {
    const pendingPrompt = consumePendingChatPrompt(id);
    if (pendingPrompt) void sendMessage(pendingPrompt);
  }, [id]);

  function stopGeneration() {
    sendAbortRef.current?.abort();
  }

  async function toggleRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];

      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };

      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const arrayBuffer = await blob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, bytes.byteLength)));
        }
        const base64 = btoa(binary);

        setIsSending(true);
        setStreamedMessages((prev) => [...prev, { role: "assistant", content: "", streaming: true, isVoice: true }]);

        try {
          const token = await getToken();
          const url = getSendOpenaiVoiceMessageUrl(id);
          const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ audio: base64 }),
          });

          if (!response.ok || !response.body) throw new Error("Voice failed");

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let userTranscript = "";
          let assistantContent = "";
          const audioChunks: Uint8Array[] = [];

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const text = decoder.decode(value);
            for (const line of text.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              try {
                const data = JSON.parse(line.slice(6));
                if (data.type === "user_transcript") userTranscript += data.data ?? "";
                if (data.type === "transcript") {
                  assistantContent += data.data ?? "";
                  setStreamedMessages((prev) => {
                    const updated = [...prev];
                    const last = updated[updated.length - 1];
                    if (last?.role === "assistant") updated[updated.length - 1] = { ...last, content: assistantContent };
                    return updated;
                  });
                }
                if (data.type === "audio" && data.data) {
                  const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
                  audioChunks.push(bytes);
                }
                if (data.done) {
                  setStreamedMessages((prev) => {
                    const updated = [...prev];
                    const last = updated[updated.length - 1];
                    if (last?.role === "assistant") updated[updated.length - 1] = { ...last, streaming: false };
                    return updated;
                  });
                  if (audioChunks.length > 0) {
                    const total = audioChunks.reduce((s, c) => s + c.length, 0);
                    const merged = new Uint8Array(total);
                    let off = 0;
                    for (const chunk of audioChunks) { merged.set(chunk, off); off += chunk.length; }
                    const aBlob = new Blob([merged], { type: "audio/mpeg" });
                    const aUrl = URL.createObjectURL(aBlob);
                    new Audio(aUrl).play().catch(() => {});
                  }
                  queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(id) });
                }
              } catch {}
            }
          }

          if (userTranscript) {
            setStreamedMessages((prev) => {
              const msgs = [...prev];
              const ai = msgs.findIndex((m) => m.role === "assistant" && m.streaming === false);
              if (ai > 0) msgs.splice(ai, 0, { role: "user", content: userTranscript });
              return msgs;
            });
          }
        } catch {
          toast({ title: "Voice Error", description: "Voice processing failed.", variant: "destructive" });
          setStreamedMessages((prev) => prev.slice(0, -1));
        } finally {
          setIsSending(false);
          setStreamedMessages([]);
        }
      };

      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
    } catch {
      toast({ title: "Microphone Error", description: "Could not access microphone.", variant: "destructive" });
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  }

  async function copyMessage(content: string, key: string) {
    await navigator.clipboard.writeText(content);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const title = conversation?.title ?? `Conversation #${id}`;

  return (
    <div className="h-[calc(100dvh-4rem)] md:h-full flex flex-col bg-background">
      <header className="flex items-center gap-3 px-4 sm:px-7 py-3 border-b border-border/70 bg-card/80 backdrop-blur-xl min-w-0">
        <div className="min-w-0 flex-1">
          <h1 className="max-w-[min(64vw,36rem)] truncate text-sm font-semibold text-foreground">{title}</h1>
        </div>
        <button type="button" onClick={() => setVoiceMode((v) => !v)} className={cn("flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors border", voiceMode ? "bg-primary/10 border-primary/40 text-primary" : "border-border text-muted-foreground hover:text-foreground")} aria-pressed={voiceMode}>
          <Volume2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Voice mode</span>
        </button>
        <ConversationActionsMenu
          conversationId={id}
          title={title}
          pinned={pinnedIds.has(id)}
          onTogglePin={() => togglePin(id)}
          onDeleted={() => setLocation("/chat")}
        />
      </header>

      <div ref={messagesContainerRef} onScroll={handleMessagesScroll} className="relative flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8" aria-live="polite">
        <div className="max-w-3xl mx-auto space-y-6">
          {isLoading ? (
            <div className="space-y-4 max-w-xl">
              <div className="h-5 w-24 rounded bg-muted animate-pulse" />
              <div className="h-16 w-3/4 rounded-2xl bg-muted animate-pulse" />
              <div className="h-12 w-1/2 ml-auto rounded-2xl bg-muted animate-pulse" />
            </div>
          ) : allMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[55vh] text-center">
              <div className="w-20 h-20 rounded-3xl bg-primary/10 border border-primary/25 flex items-center justify-center mb-6">
                <Sparkles className="w-8 h-8 text-primary" />
              </div>
              <p className="text-xl font-semibold text-foreground mb-2">Hey {firstName}</p>
              <p className="text-muted-foreground text-sm">What would make today feel a little lighter?</p>
              <p className="text-muted-foreground/60 text-xs mt-2">Write a message or switch to voice mode.</p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {allMessages.map((msg, i) => {
                const key = (msg as { id?: string }).id ?? `streamed-${i}`;
                const isUser = msg.role === "user";
                const isStreaming = (msg as StreamedMessage).streaming;
                const previous = allMessages[i - 1];
                const showAssistantMeta = !isUser && (!previous || previous.role !== "assistant");
                return (
                  <motion.div key={key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className={cn("flex", isUser ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[88%] sm:max-w-[76%] relative group", isUser ? "ml-10 sm:ml-16" : "mr-10 sm:mr-16")}>
                      {(isUser || showAssistantMeta) && (
                        <div className={cn("flex items-center gap-2 mb-1.5", isUser && "justify-end")}>
                          {!isUser && <div className="w-5 h-5 rounded-md flex items-center justify-center bg-primary/10 border border-primary/25"><Sparkles className="w-2.5 h-2.5 text-primary" /></div>}
                          <span className="text-[10px] text-muted-foreground">{isUser ? firstName : "Omni"}</span>
                          {!isUser && (msg as StreamedMessage).isVoice && <span className="text-[10px] text-primary/70 flex items-center gap-1"><Volume2 className="w-2.5 h-2.5" /> Voice</span>}
                        </div>
                      )}
                      <div className={cn("omni-message px-4 py-3.5 rounded-2xl text-sm leading-relaxed", isUser ? "omni-message-user rounded-tr-md" : "rounded-tl-md")}>
                        {msg.content ? <MessageBody content={msg.content} /> : isStreaming ? <div className="flex gap-1.5 py-1"><span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" /></div> : null}
                      </div>
                      {!isStreaming && msg.content && (
                        <button type="button" onClick={() => copyMessage(msg.content, key)} className="absolute -bottom-6 right-0 text-muted-foreground/50 hover:text-primary transition-colors p-1" aria-label="Copy message">
                          {copiedId === key ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
        {showJumpToLatest && <button type="button" onClick={jumpToLatest} className="absolute bottom-4 right-4 rounded-full border border-primary/40 bg-card px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary/10" aria-label="Jump to latest message">Jump to latest</button>}
      </div>

      {isRecording && (
        <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none bg-background/75 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 pointer-events-auto">
            <div className="w-24 h-24 rounded-3xl flex items-center justify-center bg-destructive/10 border border-destructive/40 animate-omni-pulse"><Mic className="w-10 h-10 text-destructive" /></div>
            <div className="flex items-center gap-1.5 h-6">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="w-1 rounded-full bg-destructive wave-bar" style={{ height: "100%", "--dur": `${0.5 + i * 0.08}s` } as React.CSSProperties} />)}</div>
            <p className="text-sm font-semibold text-destructive">Listening</p>
            <button type="button" onClick={() => toggleRecording()} className="px-5 py-2 rounded-xl border border-destructive/40 text-destructive text-sm hover:bg-destructive/10 transition-colors">Tap to stop</button>
          </div>
        </div>
      )}

      <div className="omni-composer relative px-4 sm:px-8 py-4 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto">
          {voiceMode ? (
            <div className="flex flex-col items-center gap-3 py-1">
              <p className="text-xs text-muted-foreground">{isRecording ? "Listening · tap to stop" : isSending ? "Omni is thinking" : "Tap the mic to speak"}</p>
              <button type="button" onClick={toggleRecording} disabled={isSending} className={cn("w-14 h-14 rounded-2xl flex items-center justify-center transition-colors border disabled:opacity-50", isRecording ? "bg-destructive/15 border-destructive/50 text-destructive" : "bg-primary text-primary-foreground border-primary hover:bg-primary/90")}>
                {isSending ? <Loader2 className="w-5 h-5 animate-spin" /> : isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <button type="button" onClick={() => setVoiceMode(false)} className="text-xs text-muted-foreground hover:text-foreground transition-colors">Switch to text</button>
            </div>
          ) : (
            <>
              <div className="flex items-end gap-2">
                <Textarea aria-label="Message Omni" ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} placeholder={`Ask Omni anything, ${firstName}…`} disabled={isRecording} rows={1} className="resize-none min-h-[48px] max-h-[200px] bg-background border-border rounded-2xl focus:border-primary/60 text-sm placeholder:text-muted-foreground/50" style={{ fieldSizing: "content" } as React.CSSProperties} />
                <button type="button" onClick={toggleRecording} disabled={isSending} className={cn("w-12 h-12 rounded-2xl flex items-center justify-center border transition-colors disabled:opacity-50 shrink-0", isRecording ? "bg-destructive/15 border-destructive/50 text-destructive" : "border-border text-muted-foreground hover:border-primary/50 hover:text-primary")} aria-label={isRecording ? "Stop recording" : "Start recording"}>{isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
                {canStopGeneration ? (
                  <button type="button" onClick={stopGeneration} className="w-12 h-12 rounded-2xl flex items-center justify-center border border-border bg-card text-foreground transition-colors hover:border-destructive/50 hover:text-destructive shrink-0" aria-label="Stop generating" title="Stop generating">
                    <Square className="w-4 h-4 fill-current" />
                  </button>
                ) : (
                  <button type="button" onClick={() => sendMessage()} disabled={!input.trim() || isSending || isRecording} className="w-12 h-12 rounded-2xl flex items-center justify-center transition-colors disabled:opacity-30 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90" aria-label="Send message">{isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}</button>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground/50 mt-2 text-center">Enter to send · Shift+Enter for a new line</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
