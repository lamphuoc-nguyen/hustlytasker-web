/**
 * VX-D30 — the Discussions empty state: two bubbles with nothing said in them yet.
 *
 * <p>Drawn from the theme's own tokens rather than the fixed hex values the supplied Flowbite
 * illustrations use (see empty-recent-tasks-illustration.tsx). It therefore sits correctly on the card
 * in either theme and follows a palette change instead of having to be redrawn — which is the whole
 * reason the selected-conversation row went wrong in the first place.
 */
export function EmptyDiscussionsIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 130"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* The ground it rests on, so the bubbles don't float in nothing. */}
      <ellipse cx="86" cy="120" rx="52" ry="6" className="fill-muted-foreground/10" />

      {/* The other side of the conversation, tucked behind. */}
      <path
        d="M108 14 H148 A12 12 0 0 1 160 26 V42 A12 12 0 0 1 148 54 H108 A12 12 0 0 1 96 42 V26 A12 12 0 0 1 108 14 Z"
        className="fill-primary/10 stroke-primary/25"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Yours, in front, with its tail. */}
      <path
        d="M36 40 H112 A14 14 0 0 1 126 54 V84 A14 14 0 0 1 112 98 H62 L38 114 L46 98 H36 A14 14 0 0 1 22 84 V54 A14 14 0 0 1 36 40 Z"
        className="fill-muted stroke-border"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Not words — just the space where they would go. */}
      <circle cx="62" cy="69" r="4" className="fill-muted-foreground/40" />
      <circle cx="74" cy="69" r="4" className="fill-muted-foreground/40" />
      <circle cx="86" cy="69" r="4" className="fill-muted-foreground/40" />
    </svg>
  )
}
