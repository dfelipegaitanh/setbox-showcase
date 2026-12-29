import { Footer } from "../../components/Footer";
import { SetboxLogo } from "../../components/SetboxLogo";
import { ThemeToggle } from "../../components/ThemeToggle";
import { AuthForm } from "./components/AuthForm";

interface AuthViewProps {
  apiHealthy: boolean;
  apiPending: boolean;
  onAuthenticated: () => void | Promise<void>;
}

export function AuthView({
  apiHealthy,
  apiPending,
  onAuthenticated,
}: AuthViewProps) {
  return (
    <main className="min-h-screen bg-canvas px-4 pt-6 pb-6 text-ink sm:px-6 sm:pt-10">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-4xl flex-col justify-between gap-10">
        <div className="mx-auto w-full max-w-md space-y-6">
          <header className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-accent">
                <SetboxLogo className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-semibold tracking-tight">Setbox</h1>
                <p className="text-xs text-ink-muted">
                  Calm, private productivity
                </p>
              </div>
            </div>

            <ThemeToggle />
          </header>

          <section
            aria-label="Sign in or create an account"
            className="rounded-xl border border-line bg-surface p-5 sm:p-6"
          >
            <AuthForm onAuthenticated={onAuthenticated} />
          </section>
        </div>

        <Footer apiHealthy={apiHealthy} apiPending={apiPending} />
      </div>
    </main>
  );
}
