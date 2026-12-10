import { getSiteSettings } from "#lib/data/settings";

// Literal class names so Tailwind picks them up.
const WIDTHS = {
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl",
} as const;

export type FooterWidth = keyof typeof WIDTHS;

/**
 * SiteFooter — the inner pages' footer. The two distant swells that used to sit
 * fixed behind every page now live here, so the waves close out the page
 * instead of hovering under the content. Copyright on the left, social links on
 * the right (stacked on mobile).
 */
export default async function SiteFooter({
  width = "4xl",
}: {
  /** Match the page's content column so the copyright lines up with it. */
  width?: FooterWidth;
}) {
  const settings = await getSiteSettings();

  return (
    <footer className="site-footer">
      <svg
        className="site-footer__swell"
        viewBox="0 70 1440 250"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 130 C 240 70 480 70 720 130 S 1200 190 1440 130 L1440 320 L0 320 Z"
          fill="var(--u-swell-1)"
        />
        <path
          d="M0 190 C 300 130 560 230 820 190 S 1240 130 1440 190 L1440 320 L0 320 Z"
          fill="var(--u-swell-2)"
        />
      </svg>

      <div
        className={`site-footer__inner container mx-auto flex ${WIDTHS[width]} flex-col gap-3 px-4 font-mono text-xs uppercase tracking-wider md:flex-row md:items-center md:justify-between`}
      >
        <p className="text-[var(--u-ink-muted)]">
          © {new Date().getFullYear()} {settings.authorName}
        </p>

        {settings.socialLinks.length > 0 && (
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {settings.socialLinks.map((item) => (
              <li key={item.label}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--u-ink-muted)] transition-colors hover:text-[var(--u-accent)]"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </footer>
  );
}
