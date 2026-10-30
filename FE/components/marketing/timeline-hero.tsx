/**
 * The landing page's hero picture: a month of client jobs drawn as an editing timeline. Each track is one video job and
 * its clips are the stages the app moves a task through — brief, edit, client review, approved, invoiced — so the whole
 * product reads in one glance. A "today" playhead sweeps in once on load (not at all under reduced motion).
 *
 * Pure markup + CSS (no client JS): positions are percentages of the month, so it scales with the panel; below ~720 px
 * the panel scrolls sideways inside itself rather than squeezing the clips unreadable.
 */

type Stage = "brief" | "edit" | "review" | "approved" | "paid" | "planned"

interface Clip {
  stage: Stage
  label: string
  /** Day of the month the clip starts on, 0-based (0 = Oct 1). */
  from: number
  /** Day it ends on (exclusive). */
  to: number
}

interface Track {
  client: string
  job: string
  clips: Clip[]
}

const DAYS = 31
const TODAY = 22

// Past the playhead every clip is "planned": the deadlines already on the calendar.
const TRACKS: Track[] = [
  {
    client: "Sora Coffee",
    job: "Spring promo · 30s",
    clips: [
      { stage: "brief", label: "Brief", from: 0, to: 2 },
      { stage: "edit", label: "Edit · Minh", from: 2, to: 8 },
      { stage: "review", label: "Review v1", from: 8, to: 11 },
      { stage: "edit", label: "Edit v2", from: 11, to: 13 },
      { stage: "review", label: "Review v2", from: 13, to: 16 },
      { stage: "approved", label: "Approved", from: 16, to: 19 },
      { stage: "paid", label: "Invoiced", from: 19, to: 22 },
    ],
  },
  {
    client: "Kite Labs",
    job: "Product explainer",
    clips: [
      { stage: "brief", label: "Brief", from: 3, to: 6 },
      { stage: "edit", label: "Edit · Thao", from: 6, to: 16 },
      { stage: "review", label: "Review v1 · 4 comments", from: 16, to: 22 },
      { stage: "planned", label: "Edit v2", from: 22, to: 26 },
      { stage: "planned", label: "Review v2", from: 26, to: 29 },
    ],
  },
  {
    client: "Mai & Duc",
    job: "Wedding highlight reel",
    clips: [
      { stage: "brief", label: "Brief", from: 5, to: 7 },
      { stage: "edit", label: "Edit · Long", from: 7, to: 13 },
      { stage: "review", label: "Review", from: 13, to: 16 },
      { stage: "approved", label: "Approved", from: 16, to: 19 },
      { stage: "paid", label: "Paid", from: 19, to: 22 },
    ],
  },
  {
    client: "Halo Fitness",
    job: "Reels pack · 6 videos",
    clips: [
      { stage: "brief", label: "Brief", from: 12, to: 14 },
      { stage: "edit", label: "Edit · Minh, Long", from: 14, to: 24 },
      { stage: "planned", label: "Client review", from: 24, to: 28 },
    ],
  },
  {
    client: "Editors' pay",
    job: "Minh, Thao, Long",
    clips: [
      { stage: "paid", label: "Oct 1–15 · locked and paid", from: 0, to: 15 },
      { stage: "planned", label: "Oct 16–31 · adding up", from: 15, to: 31 },
    ],
  },
]

// Weekly marks, minus the one the "Today" cap would sit on.
const RULER_DAYS = [1, 8, 15, 22, 29].filter((d) => Math.abs(d - 1 - TODAY) > 3)

const pct = (day: number) => `${(day / DAYS) * 100}%`

export default function TimelineHero() {
  return (
    <figure
      className="tl-panel"
      aria-label="A month of client video jobs on a timeline: each moves from brief to edit, client review, approval and invoice."
    >
      <style>{`
        .tl-panel {
          --tl-track-head: 172px;
          margin: 0;
          border: 1px solid var(--border);
          border-radius: 14px;
          background: var(--card);
          overflow-x: auto;
          overscroll-behavior-x: contain;
        }
        .tl-inner { min-width: 720px; padding: 14px 18px 18px 0; }
        .tl-row { display: grid; grid-template-columns: var(--tl-track-head) 1fr; align-items: center; }
        /* The job names stay put while a narrow screen scrolls the month sideways. */
        .tl-head {
          padding: 0 16px 0 18px; position: sticky; left: 0; z-index: 3; align-self: stretch;
          display: flex; flex-direction: column; justify-content: center; background: var(--card);
        }
        @media (max-width: 640px) {
          .tl-panel { --tl-track-head: 128px; }
          .tl-head { padding: 0 10px 0 14px; }
        }
        .tl-lane { position: relative; height: 40px; }
        .tl-ruler .tl-lane { height: 26px; border-bottom: 1px solid var(--border); }
        .tl-tick {
          position: absolute; bottom: 0; transform: translateX(-50%);
          font-family: var(--font-jetbrains-mono), ui-monospace, monospace;
          font-size: 11px; color: var(--muted-foreground); padding-bottom: 6px; white-space: nowrap;
        }
        .tl-tick::after {
          content: ""; position: absolute; left: 50%; bottom: -1px; width: 1px; height: 5px; background: var(--border);
        }
        .tl-track { padding-top: 10px; }
        .tl-client { font-size: 13px; font-weight: 600; color: var(--foreground); line-height: 1.2; }
        .tl-job { font-size: 12px; color: var(--muted-foreground); line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tl-clip {
          position: absolute; top: 4px; bottom: 4px; border-radius: 6px; padding: 0 8px;
          display: flex; align-items: center; overflow: hidden;
          font-size: 11.5px; font-weight: 500; white-space: nowrap; letter-spacing: -0.005em;
          box-shadow: inset 0 0 0 1px rgba(0,0,0,0.06);
        }
        .tl-brief    { background: var(--accent); color: var(--foreground); }
        .tl-edit     { background: #30302e; color: #f2f0ea; }
        .tl-review   {
          background: repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--foreground) 7%, transparent) 6px 7px), var(--card);
          color: var(--foreground); box-shadow: inset 0 0 0 1.5px var(--foreground);
        }
        .tl-approved { background: var(--primary); color: var(--primary-foreground); font-weight: 650; }
        .tl-paid     { background: #3f6212; color: #f2f1eb; }
        .tl-planned  { background: transparent; color: var(--muted-foreground); box-shadow: none; border: 1.5px dashed color-mix(in oklab, var(--foreground) 30%, transparent); }
        /* Editing is the strongest clip in both themes: ink on paper, paper on black. */
        :root.dark .tl-edit { background: #dcdad2; color: #191a17; }
        .tl-overlay { position: absolute; top: 0; bottom: 0; left: var(--tl-track-head); right: 0; pointer-events: none; }
        .tl-gridline { position: absolute; top: 0; bottom: 0; width: 1px; background: color-mix(in oklab, var(--border) 60%, transparent); }
        .tl-body { position: relative; }
        .tl-playhead {
          position: absolute; top: -26px; bottom: 0; width: 2px; margin-left: -1px;
          background: var(--primary); box-shadow: 0 0 0 1px color-mix(in oklab, var(--primary-foreground) 25%, transparent);
          left: ${pct(TODAY)};
          animation: tl-sweep 1.6s cubic-bezier(.2,.7,.2,1) .25s both;
          z-index: 2;
        }
        .tl-playhead-cap {
          position: absolute; top: 0; left: 50%; transform: translateX(-50%);
          background: var(--primary); color: var(--primary-foreground);
          font-size: 11px; font-weight: 700; padding: 3px 7px; border-radius: 5px; white-space: nowrap;
        }
        @keyframes tl-sweep { from { left: 0%; } to { left: ${pct(TODAY)}; } }
        .tl-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 12px 18px 0; font-size: 12px; color: var(--muted-foreground); }
        .tl-legend span { display: inline-flex; align-items: center; gap: 6px; }
        .tl-legend i { display: inline-block; width: 14px; height: 10px; border-radius: 3px; }
        @media (prefers-reduced-motion: reduce) { .tl-playhead { animation: none; } }
      `}</style>

      <div className="tl-inner" aria-hidden>
        <div className="tl-row tl-ruler">
          <div className="tl-head tl-job">October</div>
          <div className="tl-lane">
            {RULER_DAYS.map((d) => (
              <span key={d} className="tl-tick" style={{ left: pct(d - 1) }}>
                Oct {String(d).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>

        <div className="tl-body">
          <div className="tl-overlay">
            {RULER_DAYS.map((d) => (
              <span key={d} className="tl-gridline" style={{ left: pct(d - 1) }} />
            ))}
            <span className="tl-playhead">
              <span className="tl-playhead-cap">Today</span>
            </span>
          </div>

          {TRACKS.map((track) => (
            <div key={track.client} className="tl-row tl-track">
              <div className="tl-head">
                <div className="tl-client">{track.client}</div>
                <div className="tl-job">{track.job}</div>
              </div>
              <div className="tl-lane">
                {track.clips.map((clip) => (
                  <span
                    key={`${clip.stage}-${clip.from}`}
                    className={`tl-clip tl-${clip.stage}`}
                    style={{ left: pct(clip.from), width: `calc(${pct(clip.to - clip.from)} - 2px)` }}
                  >
                    {clip.label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="tl-legend">
          <span><i className="tl-brief" />Brief</span>
          <span><i className="tl-edit" />Editing</span>
          <span><i className="tl-review" />Client review</span>
          <span><i className="tl-approved" />Approved</span>
          <span><i className="tl-paid" />Invoiced / paid</span>
          <span><i className="tl-planned" />Scheduled</span>
        </div>
      </div>
    </figure>
  )
}
