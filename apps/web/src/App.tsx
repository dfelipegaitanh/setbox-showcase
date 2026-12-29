import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bot,
  Calendar,
  Kanban,
  LogOut,
  ShoppingCart,
  Sparkles,
  Sun,
} from "lucide-react";
import { useState } from "react";
import { Footer } from "./components/Footer";
import { SetboxLogo } from "./components/SetboxLogo";
import { ThemeToggle } from "./components/ThemeToggle";
import { AuthView } from "./features/auth/AuthView";
import { WORKSPACE_KIND_LABELS } from "./features/workspaces/api";
import { WorkspaceSwitcher } from "./features/workspaces/components/WorkspaceSwitcher";
import {
  clearStoredActiveWorkspace,
  useActiveWorkspace,
} from "./features/workspaces/hooks";
import { authClient } from "./lib/auth-client";
import { fetchHealth } from "./lib/health";

const MVP_MODULES = [
  {
    id: "my-day",
    icon: Sun,
    title: "My Day",
    description:
      "Clear daily planning that brings tasks and calendar events together.",
  },
  {
    id: "moment",
    icon: Sparkles,
    title: "Unlimited Moment",
    description:
      "Daily guided review to decide what to do today, snooze, or dismiss.",
  },
  {
    id: "grocery",
    icon: ShoppingCart,
    title: "Smart Grocery",
    description:
      "Aisle-sorted shopping lists kept separate from your work tasks.",
  },
  {
    id: "views",
    icon: Kanban,
    title: "List, Kanban & Calendar",
    description: "Three flexible views over multi-tenant workspace tasks.",
  },
  {
    id: "calendar",
    icon: Calendar,
    title: "Google Calendar",
    description: "OAuth 2.0 calendar sync with portable, idempotent reminders.",
  },
  {
    id: "mcp",
    icon: Bot,
    title: "Built-in MCP Server",
    description: "Streamable HTTP /mcp endpoint secured with OAuth 2.0.",
  },
];

export default function App() {
  const session = authClient.useSession();
  const queryClient = useQueryClient();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
  });

  const isHealthy = health.data?.ok === true;
  const userId = session.data?.user.id ?? null;

  const {
    workspaces,
    activeWorkspace,
    verifiedWorkspace,
    setActiveWorkspaceId,
    isLoading: workspacesLoading,
    isError: workspacesError,
    refetch: refetchWorkspaces,
  } = useActiveWorkspace(userId);

  const handleAuthenticated = async () => {
    setSignOutError(null);
    await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setSignOutError(null);
    setIsSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setSignOutError(result.error.message ?? "Unable to sign out.");
        return;
      }
      clearStoredActiveWorkspace();
      queryClient.clear();
    } catch (err) {
      setSignOutError(
        err instanceof Error
          ? err.message
          : "Unable to sign out. Please try again.",
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  if (session.isPending) {
    return (
      <main className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6">
        <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col items-center justify-center gap-4">
          <div className="flex w-full items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-accent">
                <SetboxLogo className="h-6 w-6" />
              </div>
              <span className="text-lg font-semibold tracking-tight">Setbox</span>
            </div>
            <ThemeToggle />
          </div>
          <p className="text-sm text-ink-muted" role="status">
            Checking session...
          </p>
        </div>
      </main>
    );
  }

  if (!session.data) {
    return (
      <AuthView
        apiHealthy={isHealthy}
        apiPending={health.isPending}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const userLabel = session.data.user.name || session.data.user.email;

  return (
    <main className="min-h-screen bg-canvas px-4 pt-6 pb-6 text-ink sm:px-6 sm:pt-10">
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-4xl flex-col justify-between gap-8">
        <div className="space-y-6">
          <header className="flex flex-col gap-4 border-b border-line pb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-accent">
                  <SetboxLogo className="h-7 w-7" />
                </div>
                <div>
                  <h1 className="text-xl font-semibold tracking-tight">Setbox</h1>
                  <p className="text-xs text-ink-muted sm:text-sm">
                    Multi-tenant from day one · Zero ads · Single Docker container
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    health.isPending
                      ? "border-line-strong bg-surface-muted text-ink-muted"
                      : isHealthy
                        ? "border-ok-border bg-ok-bg text-ok-ink"
                        : "border-err-border bg-err-bg text-err-ink"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      health.isPending
                        ? "bg-ink-subtle"
                        : isHealthy
                          ? "bg-ok-dot"
                          : "bg-err-dot"
                    }`}
                  />
                  {health.isPending
                    ? "Checking API..."
                    : health.data?.ok
                      ? `API online · DB ${health.data.db}`
                      : "API / DB offline"}
                </span>

                <ThemeToggle />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <WorkspaceSwitcher
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspace?.id ?? null}
                isLoading={workspacesLoading}
                isError={workspacesError}
                onChange={setActiveWorkspaceId}
                onRetry={refetchWorkspaces}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="max-w-[14rem] truncate text-xs font-medium text-ink-muted">
                  {userLabel}
                </span>
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={handleSignOut}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line-control bg-surface-muted px-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
                </button>
              </div>
            </div>
          </header>

          {signOutError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-err-border bg-err-bg px-3 py-2.5 text-sm text-err-ink"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{signOutError}</span>
            </div>
          )}

          <section
            aria-label="Active workspace status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-xs"
          >
            {verifiedWorkspace ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">
                  {verifiedWorkspace.name}
                </span>
                <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 text-ink-muted">
                  {WORKSPACE_KIND_LABELS[verifiedWorkspace.kind]}
                </span>
                <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 capitalize text-ink-muted">
                  {verifiedWorkspace.role}
                </span>
              </div>
            ) : workspacesLoading ? (
              <span className="text-ink-muted">
                Verifying active workspace...
              </span>
            ) : workspacesError ? (
              <div className="flex items-center gap-2 text-err-ink">
                <AlertCircle
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Could not verify active workspace.</span>
                <button
                  type="button"
                  onClick={() => {
                    void refetchWorkspaces();
                  }}
                  className="cursor-pointer underline hover:opacity-80"
                >
                  Retry
                </button>
              </div>
            ) : (
              <span className="text-ink-muted">No active workspace found.</span>
            )}
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MVP_MODULES.map(({ id, icon: Icon, title, description }) => (
              <article
                id={id}
                key={title}
                className="scroll-mt-8 space-y-2 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong"
              >
                <div className="flex items-center gap-2 text-accent">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-ink">{title}</h2>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {description}
                </p>
              </article>
            ))}
          </section>
        </div>

        <Footer apiHealthy={isHealthy} apiPending={health.isPending} />
      </div>
    </main>
  );
}
