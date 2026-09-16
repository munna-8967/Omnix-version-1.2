import { useState, useEffect } from "react";
import { Link } from "wouter";
import { Sparkles, Mic, Zap, Brain, Shield, ArrowRight, ArrowUpRight } from "lucide-react";

const capabilities = [
  "Hey Omni, set a reminder for 8pm",
  "Hey Omni, open YouTube",
  "Hey Omni, switch to Gaming Mode",
  "Hey Omni, turn on flashlight",
  "Hey Omni, find a recipe for pasta",
  "Hey Omni, enable focus mode",
  "Hey Omni, what's my schedule?",
];

const features = [
  { icon: Mic, title: "Voice when it helps", desc: "Talk naturally when your hands are busy or a thought is moving faster than your fingers." },
  { icon: Zap, title: "Useful actions", desc: "Open apps, set reminders, and move from intention to action without the ceremony." },
  { icon: Brain, title: "A growing context", desc: "Keep the preferences and details that make future conversations feel more like yours." },
  { icon: Shield, title: "Quietly private", desc: "Your personal space should stay personal. OMNIX is designed around that expectation." },
];

export default function LandingPage() {
  const [capIdx, setCapIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setCapIdx(i => i + 1), 2800);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="min-h-[100dvh] bg-background bg-grid text-foreground overflow-auto relative">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 right-0 w-[520px] h-[520px] rounded-full bg-primary/5 blur-3xl" />
      </div>

      <header className="relative z-10 flex items-center justify-between px-5 sm:px-8 py-5 max-w-7xl mx-auto">
        <Link href="/" className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-primary/10 border border-primary/35">
            <Sparkles className="w-4 h-4 text-primary" />
          </div>
          <span className="text-lg font-bold text-primary tracking-[0.18em]">OMNIX</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/sign-in" className="text-sm text-muted-foreground hover:text-foreground transition-colors px-3 sm:px-4 py-2 rounded-lg">
            Sign In
          </Link>
          <Link href="/sign-up" className="text-sm font-semibold px-4 sm:px-5 py-2.5 rounded-xl transition-colors bg-primary text-primary-foreground hover:bg-primary/90">
            Get Started
          </Link>
        </div>
      </header>

      <main>
        <section className="relative z-10 text-center px-5 sm:px-8 pt-14 pb-20 max-w-5xl mx-auto">
          <div className="relative w-28 h-28 mx-auto mb-10">
            <div className="absolute inset-0 rounded-full bg-primary/10 border border-primary/30 animate-omni-pulse" />
            <div className="absolute inset-3 rounded-full border border-primary/25" />
            <div className="absolute inset-6 rounded-full border border-accent/25" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles className="w-10 h-10 text-primary" />
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-primary/25 bg-primary/5 text-primary text-xs font-medium mb-8">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            A quieter kind of intelligence
          </div>

          <h1 className="text-5xl md:text-7xl font-black mb-6 leading-[1.04] tracking-tight">
            <span className="text-primary">Meet OMNIX</span>
            <br />
            <span className="text-foreground/90 text-3xl md:text-5xl font-semibold">A personal space for thinking clearly</span>
          </h1>

          <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
            A calm companion for the things you carry: conversations, ideas, routines, and the small details that make a day yours.
          </p>

          <div className="mb-10 h-12 flex items-center justify-center">
            <div className="flex items-center gap-3 px-5 py-3 rounded-2xl border border-primary/20 bg-primary/5">
              <div className="w-2 h-2 rounded-full bg-primary" />
              <span className="text-sm text-primary font-mono truncate max-w-[min(72vw,28rem)]">{capabilities[capIdx % capabilities.length]}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
            <Link href="/sign-up" className="flex items-center gap-2 text-base font-bold px-7 sm:px-8 py-4 rounded-2xl transition-colors bg-primary text-primary-foreground hover:bg-primary/90">
              <Mic className="w-5 h-5" />
              Start with Hey Omni
            </Link>
            <Link href="/sign-in" className="flex items-center gap-2 text-base px-7 sm:px-8 py-4 rounded-2xl border border-border hover:border-primary/40 transition-colors text-muted-foreground hover:text-foreground">
              Sign In <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        <section className="relative z-10 px-5 sm:px-8 pb-20 max-w-5xl mx-auto">
          <p className="text-center text-xs text-muted-foreground tracking-[0.22em] uppercase mb-10">Made for everyday attention</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {features.map((f) => (
              <div key={f.title} className="omni-card rounded-2xl p-6">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-4 bg-primary/10 border border-primary/20">
                  <f.icon className="w-5 h-5 text-primary" />
                </div>
                <h3 className="font-bold text-sm mb-2">{f.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="relative z-10 px-5 sm:px-8 pb-20 text-center max-w-xl mx-auto">
          <div className="omni-card rounded-3xl p-8 sm:p-10">
            <h2 className="text-3xl font-black mb-3 text-primary">A little more room to think.</h2>
            <p className="text-muted-foreground mb-8 text-sm">Open OMNIX and make the next thought easier.</p>
            <Link href="/sign-up" className="flex items-center gap-2 mx-auto w-fit text-sm font-bold px-8 py-4 rounded-2xl transition-colors bg-primary text-primary-foreground hover:bg-primary/90">
              Create Free Account <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 text-center pb-8">
        <p className="text-xs text-muted-foreground">© 2025 OMNIX · Personal AI</p>
      </footer>
    </div>
  );
}