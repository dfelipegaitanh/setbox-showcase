import { WORKSPACE_KIND_LABELS, type WorkspaceSummary } from "../api";

interface WorkspaceSwitcherProps {
  workspaces: WorkspaceSummary[];
  activeWorkspaceId: string | null;
  isLoading: boolean;
  isError: boolean;
  onChange: (workspaceId: string) => void;
  onRetry: () => void | Promise<unknown>;
}

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspaceId,
  isLoading,
  isError,
  onChange,
  onRetry,
}: WorkspaceSwitcherProps) {
  if (isLoading && workspaces.length === 0) {
    return (
      <span className="inline-flex h-8 items-center rounded-lg border border-line bg-surface-muted px-3 text-xs text-ink-muted">
        Loading workspaces...
      </span>
    );
  }

  if (isError && workspaces.length === 0) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-err-border bg-err-bg px-2.5 py-1 text-xs text-err-ink">
        <span>Workspaces unavailable</span>
        <button
          type="button"
          onClick={() => {
            void onRetry();
          }}
          className="cursor-pointer rounded border border-err-border bg-surface px-2 py-0.5 font-medium text-err-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center">
      <label htmlFor="workspace-switcher" className="sr-only">
        Active workspace
      </label>
      <select
        id="workspace-switcher"
        value={activeWorkspaceId ?? ""}
        disabled={workspaces.length === 0}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="h-8 max-w-[13rem] cursor-pointer rounded-lg border border-line-control bg-surface-muted px-2.5 text-xs font-medium text-ink transition-colors hover:border-ink-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {workspaces.map((workspace) => (
          <option key={workspace.id} value={workspace.id}>
            {workspace.name} ({WORKSPACE_KIND_LABELS[workspace.kind]})
          </option>
        ))}
      </select>
    </div>
  );
}
