import { useState, useEffect, type ReactNode } from "react";
import {
  Loader2, Save, ArrowLeft, ChevronRight, User, Mail, Hash, Phone, FileText, Target, LogOut, Bell,
  Volume2, Calendar, MapPin, CreditCard, Type, Palette, Info, MessageSquare, Flag, Sparkles, Zap, Star,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useGetSettings, useUpdateSettings } from "@workspace/api-client-react";
import { useUser } from "@clerk/react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const voices = [
  { value: "alloy",   label: "Alloy",   desc: "Balanced, neutral" },
  { value: "echo",    label: "Echo",    desc: "Deep, resonant"    },
  { value: "fable",   label: "Fable",   desc: "Warm, storytelling" },
  { value: "onyx",    label: "Onyx",    desc: "Authoritative"     },
  { value: "nova",    label: "Nova",    desc: "Energetic, modern"  },
  { value: "shimmer", label: "Shimmer", desc: "Soft, clear"       },
];

type Icon = typeof User;
type PanelId = "voice" | "subscription" | "font" | "style" | "theme" | "help" | "feedback" | "report" | "about";
type Field = "name" | "email" | "age" | "phone" | "about" | "goals";

const profileRows: { id: Field; icon: Icon; title: string; multiline?: boolean }[] = [
  { id: "name", icon: User, title: "Name" },
  { id: "email", icon: Mail, title: "Email" },
  { id: "age", icon: Hash, title: "Age" },
  { id: "phone", icon: Phone, title: "Phone Number" },
  { id: "about", icon: FileText, title: "About You", multiline: true },
  { id: "goals", icon: Target, title: "Your Goals & Passions", multiline: true },
];

const permissionGroups: { title: string; icon: Icon; items: [string, string, string][] }[] = [
  { title: "Notifications", icon: Bell, items: [
    ["push", "Push Notifications", "Alerts from OMNIX on this device"],
    ["reminder", "Reminder Notifications", "Nudges for things you ask OMNIX to remember"],
    ["sound", "Sound & Vibration", "Play a sound or vibrate for alerts"] ] },
  { title: "Calendar", icon: Calendar, items: [
    ["calAccess", "Calendar Access", "Let OMNIX read your calendar"],
    ["calReminders", "Upcoming Event Reminders", "Remind you before events start"],
    ["calNotify", "Event Notifications", "Notify you about changes to events"] ] },
  { title: "Location", icon: MapPin, items: [
    ["locAccess", "Location Access", "Let OMNIX use your location"],
    ["locPrecise", "Precise Location", "Off means approximate location only"],
    ["locSuggest", "Location-Based Suggestions", "Suggestions based on where you are"] ] },
];

const rows: { id: PanelId; icon: Icon; title: string; sub: string }[] = [
  { id: "voice", icon: Volume2, title: "Voice", sub: "Voice responses and style" },
  { id: "subscription", icon: CreditCard, title: "Subscription", sub: "Plan and billing" },
  { id: "font", icon: Type, title: "Font", sub: "Family and size" },
  { id: "style", icon: Sparkles, title: "OMNIX Style", sub: "How OMNIX talks to you" },
  { id: "theme", icon: Palette, title: "Theme", sub: "Light, dark or system" },
  { id: "help", icon: Info, title: "Help", sub: "Guides and support" },
  { id: "feedback", icon: MessageSquare, title: "Feedback", sub: "Share your thoughts" },
  { id: "report", icon: Flag, title: "Report", sub: "Report a problem" },
  { id: "about", icon: Zap, title: "About OMNIX", sub: "What OMNIX is" },
];

const voiceStyles = ["Warm & Friendly", "Calm & Gentle", "Deep & Professional", "Energetic & Expressive", "Futuristic AI"];
const omnixStyles = ["Friendly Companion", "Professional Assistant", "Minimal & Calm", "Futuristic AI"];
const fonts: Record<string, string> = { Default: "inherit", Serif: "Georgia, serif", Monospace: "ui-monospace, monospace" };
const sizes: Record<string, number> = { Small: 13, Medium: 15, Large: 18 };
const themes: Record<string, [string, string]> = { Light: ["#ffffff", "#111827"], Dark: ["#0b0b14", "#f3f4f6"], "System Default": ["#1f2937", "#f9fafb"] };
const helpItems: [string, string][] = [
  ["Frequently Asked Questions", "Placeholder: answers to common questions will appear here."],
  ["Getting Started", "Placeholder: a short walkthrough of chatting, memory and notes will appear here."],
  ["Troubleshooting", "Placeholder: fixes for common problems will appear here."],
  ["Contact Support", "Placeholder: support contact details are not connected yet."],
];

function Row({ icon: I, title, sub, onClick, right }: { icon: Icon; title: string; sub?: string; onClick?: () => void; right?: ReactNode }) {
  const body = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10"><I className="h-4 w-4 text-primary" /></span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-medium text-foreground/90">{title}</span>
        {sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}
      </span>
      {right ?? <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const cls = "flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border/50 bg-card/60 px-3 py-2.5 transition-colors";
  return onClick
    ? <button type="button" onClick={onClick} className={cn(cls, "hover:border-primary/40 hover:bg-primary/5")}>{body}</button>
    : <div className={cls}>{body}</div>;
}

function Choice({ on, label, desc, onClick }: { on: boolean; label: string; desc?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={cn("flex min-w-0 items-center gap-2.5 rounded-xl border p-3 text-left transition-all", on ? "border-primary/50 bg-primary/10" : "border-border/50 hover:border-primary/30")}>
      <span className={cn("flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border", on ? "border-primary" : "border-muted-foreground/40")}>{on && <span className="h-2 w-2 rounded-full bg-primary" />}</span>
      <span className="min-w-0"><span className="block text-sm text-foreground/90">{label}</span>{desc && <span className="block text-[11px] text-muted-foreground">{desc}</span>}</span>
    </button>
  );
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-in slide-in-from-right duration-200" role="dialog" aria-label={title}>
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border/70 px-4">
        <button type="button" onClick={onClose} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-white/[0.05] hover:text-foreground"><ArrowLeft className="h-5 w-5" /></button>
        <h2 className="text-base font-semibold">{title}</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-5"><div className="mx-auto max-w-2xl space-y-4">{children}</div></div>
    </div>
  );
}

// Demo form used by Feedback and Report: validates locally and never sends anything.
function DemoForm({ cats, rating, label, extra, note }: { cats: string[]; rating?: boolean; label: string; extra?: string; note: string }) {
  const [cat, setCat] = useState(cats[0]);
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [more, setMore] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  if (done) return (
    <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
      <p className="font-medium">Thanks, that's all set.</p>
      <p className="text-muted-foreground">This is a demo: nothing was sent or saved anywhere.</p>
      <Button variant="outline" onClick={() => { setDone(false); setText(""); setMore(""); setStars(0); }}>Start another</Button>
    </div>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (text.trim().length < 10) return setError("Please write at least 10 characters."); setError(""); setDone(true); }}>
      <p className="text-xs text-muted-foreground">{note}</p>
      <div className="grid grid-cols-2 gap-2">{cats.map((c) => <Choice key={c} on={cat === c} label={c} onClick={() => setCat(c)} />)}</div>
      {rating && (
        <div className="flex items-center gap-1" aria-label="Optional rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" onClick={() => setStars(stars === n ? 0 : n)} aria-label={`${n} star${n > 1 ? "s" : ""}`} className="p-1"><Star className={cn("h-6 w-6", n <= stars ? "fill-primary text-primary" : "text-muted-foreground/50")} /></button>
          ))}
          <span className="ml-2 text-xs text-muted-foreground">Optional</span>
        </div>
      )}
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={label} aria-label={label} />
      {extra && <Textarea value={more} onChange={(e) => setMore(e.target.value)} rows={3} placeholder={extra} aria-label={extra} />}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      <Button type="submit">Submit</Button>
    </form>
  );
}

export default function SettingsPage() {
  const { user } = useUser();
  const { toast } = useToast();
  const { data: settings } = useGetSettings();
  const { mutateAsync: updateSettings, isPending } = useUpdateSettings();

  const [form, setForm] = useState({
    assistantName: "Omni",
    personality: "omni",
    customPersonality: "",
    voiceEnabled: true,
    voiceGender: "alloy",
    theme: "violet",
    userName: "",
  });

  useEffect(() => {
    if (settings) {
      setForm({
        assistantName: settings.assistantName,
        personality: (["jarvis", "friday", "friday_v2"] as string[]).includes(settings.personality as string) ? "omni" : settings.personality,
        customPersonality: settings.customPersonality ?? "",
        voiceEnabled: settings.voiceEnabled,
        voiceGender: settings.voiceGender,
        theme: settings.theme ?? "violet",
        userName: settings.userName ?? (user?.firstName ?? ""),
      });
    }
  }, [settings, user]);

  async function handleSave() {
    await updateSettings({
      data: {
        assistantName: form.assistantName || "Omni",
        personality: form.personality as "omni" | "custom",
        customPersonality: form.customPersonality || null,
        voiceEnabled: form.voiceEnabled,
        voiceGender: form.voiceGender as "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer",
        theme: form.theme as "violet" | "blue" | "gold" | "red" | "green",
        wakeWord: "Hey Omni",
        wakeWordEnabled: true,
        greetingStyle: "friendly",
        userName: form.userName,
      },
    });
    toast({ title: "Saved." });
  }

  // ── Local-only UI state (nothing below is saved to a server) ──
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [profile, setProfile] = useState<Record<Field, string>>({ name: "", email: "", age: "", phone: "", about: "", goals: "" });
  const [editing, setEditing] = useState<Field | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [perm, setPerm] = useState<Record<string, boolean>>({});
  const [voiceStyle, setVoiceStyle] = useState(voiceStyles[0]);
  const [voicePick, setVoicePick] = useState(voiceStyles[0]);
  const [omnixStyle, setOmnixStyle] = useState(omnixStyles[0]);
  const [font, setFont] = useState("Default");
  const [size, setSize] = useState("Medium");
  const [theme, setTheme] = useState("System Default");
  const [helpOpen, setHelpOpen] = useState<number | null>(null);

  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const display = profile.name || form.userName || user?.fullName || user?.firstName || "OMNIX User";
  const value = (f: Field) => (f === "name" ? display : f === "email" ? email || "Not available" : profile[f] || "Not set");

  function openEditor(f: Field) {
    setEditing(f);
    setDraft(f === "name" ? display : profile[f]);
    setError("");
  }

  function saveEditor() {
    const v = draft.trim();
    if (editing === "name" && !v) return setError("Name can't be empty.");
    if (editing === "age" && v && !(/^\d{1,3}$/.test(v) && +v >= 1 && +v <= 120)) return setError("Enter an age between 1 and 120.");
    if (editing === "phone" && v && !/^[+()\d\s-]{7,20}$/.test(v)) return setError("Enter a valid phone number.");
    setProfile((p) => ({ ...p, [editing!]: v }));
    setEditing(null);
    toast({ title: "Updated on this screen only", description: "Not saved to your account." });
  }

  const editRow = profileRows.find((r) => r.id === editing);
  const close = () => setPanel(null);

  return (
    <div className="mx-auto h-full w-full max-w-3xl overflow-x-hidden overflow-y-auto px-4 py-5 animate-in slide-in-from-left fade-in duration-300 sm:px-6 sm:py-6">
      <button type="button" onClick={() => window.history.back()} aria-label="Go back" className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground"><ArrowLeft className="h-5 w-5" /></button>

      <header className="mb-6 flex flex-col items-center text-center">
        {user?.imageUrl
          ? <img src={user.imageUrl} alt="" className="h-20 w-20 rounded-full border border-primary/30 object-cover" />
          : <span className="flex h-20 w-20 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-2xl font-semibold text-primary">{display.charAt(0).toUpperCase()}</span>}
        <h1 className="mt-3 text-xl font-bold gradient-text">{display}</h1>
        <p className="text-sm text-muted-foreground">Personalize your OMNIX experience.</p>
      </header>

      <div className="mx-auto w-full min-w-0 max-w-2xl space-y-7">
        <section aria-label="Profile" className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Profile</h2>
          {profileRows.map((r) => <Row key={r.id} icon={r.icon} title={r.title} sub={value(r.id)} onClick={() => openEditor(r.id)} />)}
          <Row icon={LogOut} title="Logout" sub="Sign out of OMNIX" onClick={() => setLogoutOpen(true)} />
        </section>

        <section aria-label="Permissions" className="space-y-4">
          <div className="px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Permissions</h2>
            <p className="mt-1 text-xs text-muted-foreground">Preview only: these switches are not connected to your device yet and don't request any real permission.</p>
          </div>
          {permissionGroups.map((g) => (
            <div key={g.title} className="space-y-2">
              <p className="flex items-center gap-2 px-1 text-sm font-medium text-foreground/90"><g.icon className="h-4 w-4 text-primary" />{g.title}</p>
              {g.items.map(([key, title, desc]) => (
                <Row key={key} icon={g.icon} title={title} sub={`${desc} · ${perm[key] ? "On (placeholder)" : "Off"}`}
                  right={<Switch checked={!!perm[key]} onCheckedChange={(v) => setPerm((p) => ({ ...p, [key]: v }))} aria-label={title} />} />
              ))}
            </div>
          ))}
        </section>

        <section aria-label="More settings" className="space-y-2">
          {rows.map((r) => <Row key={r.id} icon={r.icon} title={r.title} sub={r.sub} onClick={() => setPanel(r.id)} />)}
        </section>
      </div>

      {panel === "voice" && (
        <Panel title="Voice" onClose={close}>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/40 p-3 sm:p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground/90">Voice Responses</p>
              <p className="text-xs text-muted-foreground">Omni speaks back to you</p>
            </div>
            <Switch checked={form.voiceEnabled} onCheckedChange={(v) => setForm(f => ({ ...f, voiceEnabled: v }))} />
          </div>
          <div>
            <label className="mb-3 block text-xs text-muted-foreground">Voice Style</label>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              {voices.map(({ value, label, desc }) => <Choice key={value} on={form.voiceGender === value} label={label} desc={desc} onClick={() => setForm(f => ({ ...f, voiceGender: value }))} />)}
            </div>
          </div>
          <button
            onClick={handleSave}
            disabled={isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-all hover:scale-[1.02] disabled:opacity-50 sm:w-auto"
            style={{ background: "linear-gradient(135deg, #7c3aed, #2563eb)", color: "#fff", boxShadow: "0 0 16px rgba(124,58,237,0.35)" }}
          >
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save
          </button>
          <div className="space-y-2 border-t border-border/60 pt-4">
            <p className="text-sm font-medium">Voice personality <span className="text-xs font-normal text-muted-foreground">(placeholder, not connected)</span></p>
            {voiceStyles.map((s) => <Choice key={s} on={voicePick === s} label={s} onClick={() => setVoicePick(s)} />)}
            <Button variant="outline" disabled>Preview (not available yet)</Button>
            <div className="flex gap-2">
              <Button onClick={() => { setVoiceStyle(voicePick); toast({ title: `Selected "${voicePick}" on this screen only` }); }} disabled={voicePick === voiceStyle}>Apply</Button>
              <Button variant="ghost" onClick={() => { setVoicePick(voiceStyle); close(); }}>Cancel</Button>
            </div>
          </div>
        </Panel>
      )}

      {panel === "subscription" && (
        <Panel title="Subscription" onClose={close}>
          <p className="text-xs text-muted-foreground">Placeholder screen: no real plan, pricing or payment information is connected.</p>
          {[["Current Plan", "Not available yet"], ["Available Plans", "Plans and pricing aren't available yet"], ["Plan Benefits", "Benefits will be listed here once plans exist"]].map(([t, d]) => (
            <div key={t} className="rounded-2xl border border-border/50 bg-card/60 p-4"><p className="text-sm font-medium">{t}</p><p className="text-xs text-muted-foreground">{d}</p></div>
          ))}
          <Button disabled>Manage Subscription (not available)</Button>
        </Panel>
      )}

      {panel === "font" && (
        <Panel title="Font" onClose={close}>
          <p className="text-sm font-medium">Font Family</p>
          <div className="grid grid-cols-3 gap-2">{Object.keys(fonts).map((f) => <Choice key={f} on={font === f} label={f} onClick={() => setFont(f)} />)}</div>
          <p className="text-sm font-medium">Font Size</p>
          <div className="grid grid-cols-3 gap-2">{Object.keys(sizes).map((s) => <Choice key={s} on={size === s} label={s} onClick={() => setSize(s)} />)}</div>
          <div className="rounded-2xl border border-border/50 bg-card/60 p-4" style={{ fontFamily: fonts[font], fontSize: sizes[size] }}>
            <p className="mb-1 text-[11px] uppercase tracking-wider text-muted-foreground" style={{ fontFamily: "inherit" }}>Live preview (this panel only)</p>
            The quick brown fox jumps over the lazy dog. Hello, I'm OMNIX.
          </div>
          <Button variant="outline" onClick={() => { setFont("Default"); setSize("Medium"); }}>Reset to Default</Button>
        </Panel>
      )}

      {panel === "style" && (
        <Panel title="OMNIX Style" onClose={close}>
          <p className="text-xs text-muted-foreground">Selected: <span className="text-foreground">{omnixStyle}</span> (placeholder, kept on this screen only)</p>
          {omnixStyles.map((s) => <Choice key={s} on={omnixStyle === s} label={s} onClick={() => setOmnixStyle(s)} />)}
        </Panel>
      )}

      {panel === "theme" && (
        <Panel title="Theme" onClose={close}>
          <p className="text-xs text-muted-foreground">Preview only: this does not change the theme of the rest of the app.</p>
          {Object.keys(themes).map((t) => <Choice key={t} on={theme === t} label={t} onClick={() => setTheme(t)} />)}
          <div className="rounded-2xl border border-border/50 p-5" style={{ background: themes[theme][0], color: themes[theme][1] }}>
            <p className="font-semibold">{theme} preview</p>
            <p className="text-sm opacity-80">This is how text would look with this theme.</p>
          </div>
        </Panel>
      )}

      {panel === "help" && (
        <Panel title="Help" onClose={close}>
          {helpItems.map(([t, d], i) => (
            <div key={t}>
              <Row icon={Info} title={t} onClick={() => setHelpOpen(helpOpen === i ? null : i)} />
              {helpOpen === i && <p className="mt-2 rounded-xl border border-border/50 bg-card/60 p-3 text-sm text-muted-foreground">{d}</p>}
            </div>
          ))}
        </Panel>
      )}

      {panel === "feedback" && (
        <Panel title="Feedback" onClose={close}>
          <DemoForm cats={["Suggestion", "Bug Report", "General Feedback"]} rating label="Your message" note="Demo only: feedback is validated here but not sent anywhere." />
        </Panel>
      )}

      {panel === "report" && (
        <Panel title="Report" onClose={close}>
          <DemoForm cats={["Bug", "Incorrect Response", "Safety Concern", "Other"]} label="Description" extra="Steps to reproduce (optional)" note="Demo only: nothing is sent, and no conversations or personal information are attached." />
        </Panel>
      )}

      {panel === "about" && (
        <Panel title="About OMNIX" onClose={close}>
          <p className="text-2xl font-bold tracking-[0.2em] gradient-text">OMNIX</p>
          <p className="text-sm leading-relaxed text-foreground/90">OMNIX is your personal AI companion, designed to bring conversation, creativity, and everyday assistance together in one place. More than a chatbot, OMNIX aims to help you organize your thoughts, explore ideas, manage your daily activities, and work toward your goals through a personalized experience. With a focus on simplicity, adaptability, and meaningful interaction, OMNIX is built to become a helpful companion that grows with your needs. Your journey, your preferences, your OMNIX.</p>
          <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} OMNIX. All rights reserved.</p>
        </Panel>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === "email" ? "Email" : `Edit ${editRow?.title}`}</DialogTitle>
          <DialogDescription>{editing === "email" ? "Your email comes from your sign-in account. Editing it here isn't connected yet." : "Changes stay on this screen and aren't saved to your account."}</DialogDescription>
          </DialogHeader>
          {editing === "email" ? <p className="text-sm">{email || "Not available"}</p> : editRow?.multiline
            ? <Textarea autoFocus rows={5} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={editRow.title} />
            : <Input autoFocus value={draft} inputMode={editing === "age" ? "numeric" : editing === "phone" ? "tel" : "text"} onChange={(e) => setDraft(e.target.value)} aria-label={editRow?.title} />}
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>{editing === "email" ? "Close" : "Cancel"}</Button>
            {editing !== "email" && <Button onClick={saveEditor}>Save</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Log out of OMNIX?</AlertDialogTitle>
            <AlertDialogDescription>Placeholder: sign-out isn't connected on this screen yet, so confirming won't sign you out.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => toast({ title: "Logout isn't connected yet", description: "You're still signed in." })}>Log out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
