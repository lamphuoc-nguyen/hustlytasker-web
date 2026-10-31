"use client"

/**
 * The first-login welcome for the move to hustlytasker.com: two short screens over the dashboard, then the pointer to What's
 * New (whats-new-panel.tsx) takes over. The look lives in globals.css (`.welcome-*`): an edit timeline in neon lime. The popup
 * carries `dark`, so it is a dark room in both themes and every colour stays a token.
 */
import { useRef, useState, type CSSProperties } from "react"
import { ArrowRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { PRODUCT_NAME, ProductLogo } from "@/components/brand/product-logo"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

/** Two video tracks: each clip is [start, length] in % of the timeline. */
const TRACKS = [
  [[0, 17], [20, 11], [34, 25], [62, 13], [78, 22]],
  [[5, 21], [29, 9], [41, 18], [62, 26], [91, 9]],
]
/** The audio track below them, one bar height (%) per step. */
const WAVE = Array.from({ length: 72 }, (_, i) => Math.round(24 + 76 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37))))

function Clip({ left, width, height }: { left: number; width: number; height?: number }) {
  return <i className="welcome-clip" style={{ left: `${left}%`, width: `${width}%`, height: height && `${height}%` }} />
}

function Tracks() {
  return (
    <div className="welcome-tracks">
      {TRACKS.map((clips, track) => (
        <div key={track} className="welcome-track">
          {clips.map(([left, width]) => (
            <Clip key={left} left={left} width={width} />
          ))}
        </div>
      ))}
      <div className="welcome-track welcome-wave">
        {WAVE.map((height, i) => (
          <Clip key={i} left={(i / WAVE.length) * 100} width={0.7} height={height} />
        ))}
      </div>
    </div>
  )
}

/** The first screen loops the playhead; the last runs it once from day one to today and leaves everything lit. */
function Timeline({ finale }: { finale: boolean }) {
  return (
    <div className="welcome-rise flex flex-col gap-1.5" style={{ "--rise-at": "0.25s" } as CSSProperties} aria-hidden="true">
      <div className="welcome-timeline" data-finale={finale || undefined}>
        <Tracks />
        <div className="welcome-window">
          <div className="welcome-lit">
            <Tracks />
          </div>
        </div>
        <i className="welcome-playhead" />
      </div>
      {finale && (
        <div className="flex justify-between font-mono text-xs text-muted-foreground">
          <span>Day one</span>
          <span className="welcome-today">Today</span>
        </div>
      )}
    </div>
  )
}

export default function WelcomeDialog({ open, onFinish }: { open: boolean; onFinish: () => void }) {
  const [step, setStep] = useState<"welcome" | "thanks">("welcome")
  const nextRef = useRef<HTMLButtonElement>(null)
  const thanks = step === "thanks"

  return (
    // Everyone reads it once, on their first visit: the only way out is through it, so there's no Skip, and with `open` held
    // here neither Esc nor a click beside it closes it.
    <Dialog open={open} disablePointerDismissal>
      <DialogContent
        showClose={false}
        initialFocus={nextRef}
        className="dark welcome-banner flex max-h-[calc(100dvh-2rem)] min-h-[min(calc(100dvh-2rem),clamp(26rem,60vh,40rem))] w-[min(calc(100vw-2rem),clamp(40rem,60vw,64rem))] max-w-none flex-col overflow-hidden rounded-2xl border-0 p-0 duration-300"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6 sm:p-8">
          <ProductLogo height={28} decorative className="welcome-logo" />

          {/* Keyed by step, so each screen plays its entrance. */}
          <div key={step} className="flex flex-1 flex-col justify-center gap-5">
            <div className="flex flex-col gap-2.5">
              {thanks ? (
                <>
                  <DialogTitle className="welcome-title welcome-neon font-heading font-bold">Thank you.</DialogTitle>
                  <DialogDescription className="welcome-rise max-w-[34rem] text-base text-foreground">
                    To everyone who&apos;s been with us from day one to today: this new version exists because of you.
                  </DialogDescription>
                  <p className="welcome-rise text-sm font-medium text-muted-foreground" style={{ "--rise-at": "0.15s" } as CSSProperties}>
                    The {PRODUCT_NAME} team
                  </p>
                </>
              ) : (
                <>
                  <DialogTitle className="welcome-title font-heading font-bold text-foreground">
                    Welcome to the new <span className="welcome-neon block">{PRODUCT_NAME}</span>
                  </DialogTitle>
                  <DialogDescription className="welcome-rise max-w-[34rem] text-base text-foreground">
                    New address, new look, same team.
                  </DialogDescription>
                </>
              )}
            </div>
            <Timeline finale={thanks} />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-1" role="img" aria-label={thanks ? "Step 2 of 2" : "Step 1 of 2"}>
              <span className={cn("h-1 w-6 rounded-full transition-colors", thanks ? "bg-border" : "bg-primary")} />
              <span className={cn("h-1 w-6 rounded-full transition-colors", thanks ? "bg-primary" : "bg-border")} />
            </div>
            <Button ref={nextRef} size="lg" className="new-task-cta gap-1.5" onClick={thanks ? onFinish : () => setStep("thanks")}>
              {thanks ? "Let's go" : "Next"}
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
