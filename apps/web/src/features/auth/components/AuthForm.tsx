import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { authClient } from "../../../lib/auth-client";
import { useAuthProviders } from "../hooks";
import {
  type AuthFieldErrors,
  type AuthFieldKey,
  type AuthMode,
  type AuthTouchedState,
  getAuthFieldError,
  INITIAL_TOUCHED_STATE,
  supportsUserInvalidSelector,
} from "../validation";
import { AuthField } from "./AuthField";

interface AuthFormProps {
  onAuthenticated: () => void | Promise<void>;
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const providersQuery = useAuthProviders();
  const showGoogle = providersQuery.data?.providers.google === true;
  const hasUserInvalid = useMemo(() => supportsUserInvalidSelector(), []);

  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [touched, setTouched] = useState<AuthTouchedState>(INITIAL_TOUCHED_STATE);
  const [submitted, setSubmitted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const isBusy = isSubmitting || isGoogleSubmitting;
  const isSignUp = mode === "sign-up";

  const handleModeChange = (nextMode: AuthMode) => {
    if (nextMode === mode || isBusy) return;
    setMode(nextMode);
    setTouched(INITIAL_TOUCHED_STATE);
    setSubmitted(false);
    setFieldErrors({});
    setFormError(null);
    setShowPassword(false);
  };

  const validateSingleField = (
    field: AuthFieldKey,
    value: string,
    input?: HTMLInputElement | null,
  ) => {
    const error = getAuthFieldError(field, value, mode, input);
    setFieldErrors((prev) => ({ ...prev, [field]: error }));
    return error;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) return;

    setSubmitted(true);
    setFormError(null);

    const form = event.currentTarget;
    const nameInput = form.elements.namedItem("name") as HTMLInputElement | null;
    const emailInput = form.elements.namedItem("email") as HTMLInputElement | null;
    const passwordInput = form.elements.namedItem(
      isSignUp ? "new-password" : "current-password",
    ) as HTMLInputElement | null;

    const nextErrors: AuthFieldErrors = {
      name: getAuthFieldError("name", name, mode, nameInput),
      email: getAuthFieldError("email", email, mode, emailInput),
      password: getAuthFieldError("password", password, mode, passwordInput),
    };

    setTouched({ name: true, email: true, password: true });
    setFieldErrors(nextErrors);

    if (nextErrors.name) {
      nameInput?.focus();
      return;
    }
    if (nextErrors.email) {
      emailInput?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordInput?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim();
      const result = isSignUp
        ? await authClient.signUp.email({
            name: name.trim(),
            email: normalizedEmail,
            password,
          })
        : await authClient.signIn.email({
            email: normalizedEmail,
            password,
          });

      if (result.error) {
        setFormError(
          result.error.message ??
            (isSignUp
              ? "Unable to create your account."
              : "Invalid email or password."),
        );
        return;
      }

      await onAuthenticated();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isBusy) return;
    setFormError(null);
    setIsGoogleSubmitting(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: window.location.origin,
      });
      if (result.error) {
        setFormError(result.error.message ?? "Unable to sign in with Google.");
        setIsGoogleSubmitting(false);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Unable to start Google sign-in. Please try again.",
      );
      setIsGoogleSubmitting(false);
    }
  };

  const nameInvalid = (touched.name || submitted) && Boolean(fieldErrors.name);
  const emailInvalid =
    (touched.email || submitted) && Boolean(fieldErrors.email);
  const passwordInvalid =
    (touched.password || submitted) && Boolean(fieldErrors.password);

  const fallbackClass = (isInvalid: boolean, isTouched: boolean) => {
    if (hasUserInvalid || !isTouched) return "";
    return isInvalid ? "user-invalid-fallback" : "user-valid-fallback";
  };

  return (
    <div className="space-y-5">
      <div
        role="group"
        aria-label="Authentication mode"
        className="grid grid-cols-2 rounded-lg border border-line bg-surface-muted p-1"
      >
        {(["sign-in", "sign-up"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={mode === option}
            disabled={isBusy}
            onClick={() => handleModeChange(option)}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
              mode === option
                ? "border border-line bg-surface text-ink"
                : "border border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {option === "sign-in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-err-border bg-err-bg px-3 py-2.5 text-sm text-err-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <form key={mode} onSubmit={handleSubmit} noValidate className="space-y-4">
        {isSignUp && (
          <AuthField
            id="auth-name"
            name="name"
            label="Full name"
            type="text"
            autoComplete="name"
            required
            enterKeyHint="next"
            value={name}
            error={fieldErrors.name}
            isInvalid={nameInvalid}
            validationClassName={fallbackClass(
              nameInvalid,
              touched.name || submitted,
            )}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setName(value);
              if (touched.name || submitted) {
                validateSingleField("name", value, event.currentTarget);
              }
            }}
            onBlur={(event) => {
              setTouched((prev) => ({ ...prev, name: true }));
              validateSingleField(
                "name",
                event.currentTarget.value,
                event.currentTarget,
              );
            }}
          />
        )}

        <AuthField
          id="auth-email"
          name="email"
          label="Email"
          hint="Format: you@example.com"
          type="email"
          autoComplete="username"
          spellCheck={false}
          required
          enterKeyHint="next"
          value={email}
          error={fieldErrors.email}
          isInvalid={emailInvalid}
          validationClassName={fallbackClass(
            emailInvalid,
            touched.email || submitted,
          )}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setEmail(value);
            if (touched.email || submitted) {
              validateSingleField("email", value, event.currentTarget);
            }
          }}
          onBlur={(event) => {
            setTouched((prev) => ({ ...prev, email: true }));
            validateSingleField(
              "email",
              event.currentTarget.value,
              event.currentTarget,
            );
          }}
        />

        <AuthField
          id="auth-password"
          name={isSignUp ? "new-password" : "current-password"}
          label="Password"
          hint={isSignUp ? "At least 8 characters" : undefined}
          type={showPassword ? "text" : "password"}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          required
          minLength={isSignUp ? 8 : undefined}
          enterKeyHint="done"
          value={password}
          error={fieldErrors.password}
          isInvalid={passwordInvalid}
          validationClassName={fallbackClass(
            passwordInvalid,
            touched.password || submitted,
          )}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setPassword(value);
            if (touched.password || submitted) {
              validateSingleField("password", value, event.currentTarget);
            }
          }}
          onBlur={(event) => {
            setTouched((prev) => ({ ...prev, password: true }));
            validateSingleField(
              "password",
              event.currentTarget.value,
              event.currentTarget,
            );
          }}
          trailingAction={
            <button
              type="button"
              aria-pressed={showPassword}
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 inline-flex w-10 cursor-pointer items-center justify-center rounded-r-lg text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          }
        />

        <button
          type="submit"
          disabled={isBusy}
          className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-transparent bg-accent px-4 py-2.5 text-sm font-semibold text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isSubmitting
            ? isSignUp
              ? "Creating account..."
              : "Signing in..."
            : isSignUp
              ? "Create account"
              : "Sign in"}
        </button>
      </form>

      {showGoogle && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-xs text-ink-subtle">
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
            <span>or</span>
            <span className="h-px flex-1 bg-line" aria-hidden="true" />
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleGoogleSignIn}
            className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-line-control bg-surface-muted px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {isGoogleSubmitting
              ? "Redirecting to Google..."
              : "Continue with Google"}
          </button>
        </div>
      )}
    </div>
  );
}
