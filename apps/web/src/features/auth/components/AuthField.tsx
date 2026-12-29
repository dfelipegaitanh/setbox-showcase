import { AlertCircle } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";

interface AuthFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "aria-invalid" | "aria-describedby"> {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  isInvalid: boolean;
  validationClassName?: string;
  trailingAction?: ReactNode;
}

export function AuthField({
  id,
  label,
  hint,
  error,
  isInvalid,
  validationClassName = "",
  trailingAction,
  className = "",
  ...inputProps
}: AuthFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = `${id}-error`;
  const describedBy = [hintId, isInvalid && error ? errorId : undefined]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
      <div className="relative">
        <input
          id={id}
          aria-invalid={isInvalid ? "true" : "false"}
          aria-describedby={describedBy || undefined}
          className={`setbox-input w-full rounded-lg border border-line-control bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-subtle ${trailingAction ? "pr-10" : ""} ${validationClassName} ${className}`}
          {...inputProps}
        />
        {trailingAction}
      </div>
      {isInvalid && error && (
        <p
          id={errorId}
          className="flex items-start gap-1.5 text-xs text-err-ink"
        >
          <AlertCircle
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
