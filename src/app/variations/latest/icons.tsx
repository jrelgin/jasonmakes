import type { LatestKind } from "#lib/data/home";

/**
 * Inked line marks for the three kinds of post: a logbook for writing, a
 * compass rose for case studies, a fish for hobby projects (the catch).
 * Stroked in currentColor so they follow the theme.
 */
type MarkProps = {
  kind: LatestKind;
  className?: string;
};

export function KindMark({ kind, className }: MarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {kind === "article" ? <Logbook /> : null}
      {kind === "case-study" ? <Compass /> : null}
      {kind === "hobby" ? <Fish /> : null}
    </svg>
  );
}

function Logbook() {
  return (
    <>
      <path d="M12 6.4C9.8 5 6.9 4.6 3.6 5v13.2c3.3-.4 6.2 0 8.4 1.4 2.2-1.4 5.1-1.8 8.4-1.4V5c-3.3-.4-6.2 0-8.4 1.4Z" />
      <path d="M12 6.4v13.2" />
      <path d="M6 9.3c1.3-.1 2.6.1 3.7.5M6 12.2c1.3-.1 2.6.1 3.7.5M6 15.1c1.3-.1 2.6.1 3.7.5" />
      <path d="M17 4.9v4.6l-1.2-1-1.2 1V5.3" />
    </>
  );
}

function Compass() {
  return (
    <>
      <circle cx="12" cy="12" r="6.4" />
      <path d="M12 2.4 13.4 10.6 21.6 12 13.4 13.4 12 21.6 10.6 13.4 2.4 12 10.6 10.6Z" />
      <path d="M12 2.4v19.2M2.4 12h19.2" strokeWidth={0.6} />
      <path
        d="m16.6 7.4-3.4 4.6M7.4 16.6l3.4-4.6M7.4 7.4l4.6 3.4M16.6 16.6 12 13.2"
        strokeWidth={0.9}
      />
    </>
  );
}

function Fish() {
  return (
    <>
      <path d="M2.2 12c2.8-5 10-6.4 15.2-.1-5.2 6.3-12.4 5-15.2.1Z" />
      <path d="M17.4 11.9c1.3-1.9 2.8-3.4 4.4-4.2-.7 2.8-.7 5.6 0 8.4-1.6-.8-3.1-2.3-4.4-4.2Z" />
      <path d="M8.9 8.7c1 2.2 1 4.4 0 6.6" />
      <path
        d="M11.8 9.2c-.4 1.5-.4 3.1 0 4.7M14.5 10c-.3 1.2-.3 2.4 0 3.7"
        strokeWidth={0.8}
      />
      <circle cx="5.7" cy="11.2" r=".55" fill="currentColor" stroke="none" />
    </>
  );
}
