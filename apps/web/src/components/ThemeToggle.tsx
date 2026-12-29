import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";

type ExplicitScheme = "light" | "dark";

const STORAGE_KEY = "color-scheme";
const THEME_COLORS: Record<ExplicitScheme, string> = {
  light: "#fafafa",
  dark: "#0a0a0a",
};

function parseScheme(value: string | null): ExplicitScheme | null {
  return value === "light" || value === "dark" ? value : null;
}

function getSystemScheme(): ExplicitScheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getActiveOverride(): ExplicitScheme | null {
  const metaContent =
    document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
      ?.content ?? null;
  const fromMeta = parseScheme(metaContent);
  if (fromMeta) return fromMeta;

  try {
    return parseScheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function applySchemeMeta(scheme: ExplicitScheme | null): void {
  const colorSchemeMeta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (colorSchemeMeta) {
    colorSchemeMeta.content = scheme ?? "light dark";
  }

  const themeColorMetas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (scheme) {
    const color = THEME_COLORS[scheme];
    themeColorMetas.forEach((meta) => {
      meta.content = color;
    });
  } else {
    themeColorMetas.forEach((meta) => {
      if (meta.media.includes("dark")) {
        meta.content = THEME_COLORS.dark;
      } else if (meta.media.includes("light")) {
        meta.content = THEME_COLORS.light;
      }
    });
  }
}

export function ThemeToggle() {
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      applySchemeMeta(parseScheme(event.newValue));
    };

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => {
      // Never remove a stored or in-session override here; only refresh browser chrome when following system.
      if (!getActiveOverride()) {
        applySchemeMeta(null);
      }
    };

    window.addEventListener("storage", handleStorage);
    mediaQuery.addEventListener("change", handleSystemChange);
    return () => {
      window.removeEventListener("storage", handleStorage);
      mediaQuery.removeEventListener("change", handleSystemChange);
    };
  }, []);

  const handleToggle = () => {
    const systemScheme = getSystemScheme();
    const currentRendered = getActiveOverride() ?? systemScheme;
    const target: ExplicitScheme = currentRendered === "dark" ? "light" : "dark";
    const nextStored: ExplicitScheme | null =
      target === systemScheme ? null : target;

    try {
      if (nextStored) {
        localStorage.setItem(STORAGE_KEY, nextStored);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Keep applying the theme for the current session even if storage is unavailable.
    }

    applySchemeMeta(nextStored);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-line-control bg-surface-muted text-ink-muted transition-colors hover:border-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="theme-toggle-to-light items-center justify-center">
        <Sun className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Switch to light theme</span>
      </span>
      <span className="theme-toggle-to-dark items-center justify-center">
        <Moon className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Switch to dark theme</span>
      </span>
    </button>
  );
}
