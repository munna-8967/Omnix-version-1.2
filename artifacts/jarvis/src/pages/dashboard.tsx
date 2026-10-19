
export default function DashboardPage() {
  const { user } = useUser();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [transcript, setTranscript] = useState("");
  const [textInput, setTextInput] = useState("");
  const [isStartingChat, setIsStartingChat] = useState(false);

  const recRef = useRef<{ stop: () => void } | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const { mutateAsync: createConversation } =
    useCreateOpenaiConversation();

  const queryClient = useQueryClient();

  const startConversation = useCallback(async (text: string) => {
    const initialMessage = text.trim();

    if (!initialMessage || isStartingChat) return;

    const timing = createChatTimingUi();
    timing.mark("home_chat_submitted");
    setIsStartingChat(true);

    const firstLine = initialMessage
      .split(/\r?\n/, 1)[0]
      .replace(/\s+/g, " ")
      .trim();

    const title =
      firstLine.length > 64
        ? `${firstLine.slice(0, 63).trimEnd()}…`
        : firstLine;

    try {
      const createStartedAt = timing.now();

      const conversation = await createConversation({
        data: { title: title || "New conversation" },
      });

      timing.mark("conversation_created", {
        durationMs: timing.durationMs(createStartedAt),
      });

      const refreshStartedAt = timing.now();

      await queryClient.invalidateQueries({
        queryKey: getListOpenaiConversationsQueryKey(),
      });

      timing.mark("conversation_list_refresh_completed", {
        durationMs: timing.durationMs(refreshStartedAt),
      });

      const saved = savePendingChatPrompt(
        conversation.id,
        initialMessage,
      );

      timing.mark("pending_prompt_handoff", { saved });

      if (!saved) {
        toast({
          title: "Conversation created",
          description:
            "Your browser could not pass the message to chat. Please send it again there.",
          variant: "destructive",
        });
      }

      setTextInput("");
      timing.mark("chat_navigation_started");
      navigate(`/chat/${conversation.id}`);
    } catch {
      timing.mark("home_chat_start_failed");
      setOrbState("idle");

      toast({
        title: "Error",
        description: "Could not start a conversation.",
        variant: "destructive",
      });
    } finally {
      timing.mark("home_chat_start_finished");
      setIsStartingChat(false);
    }
  }, [createConversation, isStartingChat, navigate, queryClient, toast]);

  const processCommand = useCallback(async (text: string) => {
    if (!text.trim()) {
      setOrbState("idle");
      return;
    }

    for (const cmd of WEB_COMMANDS) {
      if (cmd.match.test(text)) {
        setOrbState("executing");
        toast({ title: `Opening ${cmd.label}…` });

        window.open(cmd.url, "_blank", "noopener");

        setTimeout(() => {
          setOrbState("idle");
          setTranscript("");
        }, 1500);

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
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      start(): void;
      stop(): void;
      onresult: ((e: {
        resultIndex: number;
        results: {
          isFinal: boolean;
          0: { transcript: string };
        }[];
      }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
    };

    const Win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };

    const SpeechRec =
      Win.SpeechRecognition || Win.webkitSpeechRecognition;

    if (!SpeechRec) {
      composerRef.current?.focus();

      toast({
        title: "Speech input isn't available",
        description: "Type your message in the composer below.",
      });

      return;
    }

    setOrbState("listening");
    setTranscript("");

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    recRef.current = rec;

    rec.onresult = (e) => {
      let interim = "";

      for (let i = e.resultIndex; i < e.results.length; i++) {
        interim += e.results[i][0].transcript;
      }

      setTranscript(interim);

      if (e.results[e.results.length - 1].isFinal) {
        recRef.current = null;
        setOrbState("thinking");
        setTimeout(() => processCommand(interim), 400);
      }
    };

    rec.onerror = () => {
      setOrbState("idle");
      setTranscript("");
      recRef.current = null;
    };

    rec.onend = () => {};
    rec.start();
  }, [orbState, transcript, processCommand, toast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        e.code === "Space" &&
        e.target === document.body &&
        orbState === "idle"
      ) {
        e.preventDefault();
        handleOrbTap();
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

          <h1 className="text-2xl font-semibold tracking-[0.24em] text-foreground sm:text-3xl">
            OMNIX
          </h1>
        </div>

        <p className="mb-5 text-sm tracking-wide text-muted-foreground">
          Think clearly. Move forward.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void processCommand(textInput);
        }}
        className="shrink-0 border-t border-border/70 bg-background/90 px-3 pt-3 backdrop-blur-xl sm:px-6"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)",
        }}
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
              placeholder="Message Omni…"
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
              {isStartingChat ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <ArrowUp className="h-5 w-5" />
              )}
            </button>
          </div>

          <p className="mt-2 text-center text-[10px] text-muted-foreground/50">
            Enter to send · Shift+Enter for a new line
          </p>
        </div>
      </form>
    </div>
  );
}
