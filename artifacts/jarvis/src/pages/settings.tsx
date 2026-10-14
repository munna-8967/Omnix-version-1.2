import { useState, useEffect } from "react";
import { Loader2, Save, Zap } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useGetSettings, useUpdateSettings } from "@workspace/api-client-react";
import { useUser } from "@clerk/react";
import { useToast } from "@/hooks/use-toast";

const voices = [
  { value: "alloy",   label: "Alloy",   desc: "Balanced, neutral" },
  { value: "echo",    label: "Echo",    desc: "Deep, resonant"    },
  { value: "fable",   label: "Fable",   desc: "Warm, storytelling" },
  { value: "onyx",    label: "Onyx",    desc: "Authoritative"     },
  { value: "nova",    label: "Nova",    desc: "Energetic, modern"  },
  { value: "shimmer", label: "Shimmer", desc: "Soft, clear"       },
];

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

  return (
    <div className="mx-auto h-full w-full max-w-3xl overflow-x-hidden overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-5 sm:mb-6">
        <h2 className="text-xl font-bold gradient-text">Settings</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Configure voice responses and style</p>
      </div>

      <div className="mx-auto w-full min-w-0 max-w-2xl">
        <div className="omni-card w-full min-w-0 space-y-5 rounded-2xl p-4 sm:p-6">
            {/* ── VOICE ── */}
            <>
                <h3 className="mb-4 text-sm font-bold text-foreground/80">Voice</h3>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border/40 p-3 sm:p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground/90">Voice Responses</p>
                    <p className="text-xs text-muted-foreground">Omni speaks back to you</p>
                  </div>
                  <Switch
                    checked={form.voiceEnabled}
                    onCheckedChange={(v) => setForm(f => ({ ...f, voiceEnabled: v }))}
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground block mb-3">Voice Style</label>
                  <div className="grid min-w-0 grid-cols-2 gap-2">
                    {voices.map(({ value, label, desc }) => (
                      <button
                        key={value}
                        onClick={() => setForm(f => ({ ...f, voiceGender: value }))}
                        className="flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left transition-all sm:gap-2.5 sm:p-3"
                        style={{
                          background:  form.voiceGender === value ? "rgba(124,58,237,0.12)" : "transparent",
                          borderColor: form.voiceGender === value ? "rgba(124,58,237,0.45)" : "rgba(255,255,255,0.08)",
                        }}
                      >
                        <div
                          className="w-3.5 h-3.5 rounded-full border shrink-0 flex items-center justify-center"
                          style={{ borderColor: form.voiceGender === value ? "#7c3aed" : "rgba(255,255,255,0.3)" }}
                        >
                          {form.voiceGender === value && <div className="w-2 h-2 rounded-full bg-primary" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground/90 sm:text-sm">{label}</p>
                          <p className="break-words text-[10px] text-muted-foreground">{desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
            </>

            <button
              onClick={handleSave}
              disabled={isPending}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition-all hover:scale-[1.02] disabled:opacity-50 sm:w-auto"
              style={{
                background:  "linear-gradient(135deg, #7c3aed, #2563eb)",
                color:       "#fff",
                boxShadow:   "0 0 16px rgba(124,58,237,0.35)",
              }}
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save
            </button>
          </div>
        </div>
    </div>
  );
}
