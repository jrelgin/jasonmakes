import Link from "next/link";

type BackLinkProps = {
  href: string;
  label: string;
};

/**
 * BackLink — the shared "← Section" breadcrumb that sits at the top of every
 * detail page header. Navigation, not a label: it has its own style.
 */
export default function BackLink({ href, label }: BackLinkProps) {
  return (
    <Link
      href={href}
      className="u-backlink inline-flex items-center gap-2 transition-opacity hover:opacity-70"
    >
      <span aria-hidden="true">←</span> {label}
    </Link>
  );
}
