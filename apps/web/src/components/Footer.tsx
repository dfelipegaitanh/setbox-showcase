import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { SetboxLogo } from "./SetboxLogo";

interface FooterProps {
  apiHealthy?: boolean;
  apiPending?: boolean;
}

const PRODUCT_LINKS = [
  { label: "My Day", href: "#my-day" },
  { label: "Moment", href: "#moment" },
  { label: "Smart Grocery", href: "#grocery" },
  { label: "Boards & Calendar", href: "#views" },
];

const WORKSPACE_LINKS = [
  { label: "Google Calendar", href: "#calendar" },
  { label: "Connect with AI (MCP)", href: "#mcp" },
  { label: "Multi-tenant security", href: "#security" },
];

export function Footer({
  apiHealthy = false,
  apiPending = false,
}: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-line pt-10 pb-8 text-sm text-ink-muted">
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-12">
        <div className="space-y-4 sm:col-span-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-accent">
              <SetboxLogo className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold tracking-tight text-ink">
                Setbox
              </p>
              <p className="text-xs text-ink-subtle">
                Daily focus, home &amp; light teams
              </p>
            </div>
          </div>

          <p className="max-w-xs text-xs leading-relaxed text-ink-muted">
            Organize your tasks, groceries, and schedule in a private, fast,
            completely ad-free workspace.
          </p>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-muted px-2.5 py-1 text-[11px] text-ink-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Isolated workspaces · Zero trackers</span>
          </div>
        </div>

        <div className="space-y-3 sm:col-span-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Product
          </h3>
          <ul className="space-y-2 text-xs">
            {PRODUCT_LINKS.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  className="text-ink-muted transition-colors hover:text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3 sm:col-span-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Ecosystem
          </h3>
          <ul className="space-y-2 text-xs">
            {WORKSPACE_LINKS.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  className="text-ink-muted transition-colors hover:text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a
                href="/api/health"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-ink-muted transition-colors hover:text-ink"
              >
                <span>Service status</span>
                <ArrowUpRight className="h-3 w-3 text-ink-subtle" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-xs text-ink-subtle">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>© {year} Setbox</span>
          <span className="hidden text-line-strong sm:inline">·</span>
          <span>v0.1.0</span>
        </div>

        <div className="inline-flex items-center gap-2 text-ink-muted">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              apiPending
                ? "bg-ink-subtle"
                : apiHealthy
                  ? "bg-ok-dot"
                  : "bg-err-dot"
            }`}
          />
          <span>
            {apiPending
              ? "Checking service"
              : apiHealthy
                ? "All systems operational"
                : "Service offline"}
          </span>
        </div>
      </div>
    </footer>
  );
}
