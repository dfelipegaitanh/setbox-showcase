import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signInEmailMock, signUpEmailMock, signInSocialMock, fetchAuthProvidersMock } =
  vi.hoisted(() => ({
    signInEmailMock: vi.fn(),
    signUpEmailMock: vi.fn(),
    signInSocialMock: vi.fn(),
    fetchAuthProvidersMock: vi.fn(),
  }));

vi.mock("../../../../src/lib/auth-client", () => ({
  authClient: {
    signIn: {
      email: signInEmailMock,
      social: signInSocialMock,
    },
    signUp: {
      email: signUpEmailMock,
    },
  },
}));

vi.mock("../../../../src/features/auth/api", () => ({
  fetchAuthProviders: fetchAuthProvidersMock,
}));

import { AuthForm } from "../../../../src/features/auth/components/AuthForm";

function renderAuthForm(onAuthenticated = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    onAuthenticated,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthForm onAuthenticated={onAuthenticated} />
      </QueryClientProvider>,
    ),
  };
}

describe("AuthForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchAuthProvidersMock.mockResolvedValue({
      ok: true,
      providers: { emailAndPassword: true, google: false },
    });
  });

  it("hides the Google button when Google OAuth is disabled", async () => {
    renderAuthForm();
    await waitFor(() => expect(fetchAuthProvidersMock).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByRole("button", { name: /continue with google/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the Google button when enabled and triggers social sign-in", async () => {
    fetchAuthProvidersMock.mockResolvedValue({
      ok: true,
      providers: { emailAndPassword: true, google: true },
    });
    signInSocialMock.mockResolvedValue({ error: null });
    const user = userEvent.setup();

    renderAuthForm();
    const googleBtn = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    await user.click(googleBtn);

    expect(signInSocialMock).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: window.location.origin,
    });
  });

  it("toggles password visibility, clears errors when switching modes, and submits sign-up", async () => {
    signUpEmailMock.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    const { onAuthenticated } = renderAuthForm();

    // Submit empty sign-in form -> shows field error and blocks request.
    const signInSubmitBtn = screen
      .getAllByRole("button", { name: "Sign in" })
      .find((btn) => btn.getAttribute("type") === "submit");
    expect(signInSubmitBtn).toBeDefined();
    await user.click(signInSubmitBtn!);
    expect(screen.getByText(/enter your email address/i)).toBeInTheDocument();
    expect(signInEmailMock).not.toHaveBeenCalled();

    // Switching to Create account clears previous validation errors.
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.queryByText(/enter your email address/i)).not.toBeInTheDocument();

    // Password toggle flips input type and aria-pressed.
    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");
    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Fill and submit valid sign-up form.
    await user.type(screen.getByLabelText("Full name"), "Alice Test");
    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(passwordInput, "Password123!");
    const submitBtn = screen
      .getAllByRole("button", { name: "Create account" })
      .find((btn) => btn.getAttribute("type") === "submit");
    expect(submitBtn).toBeDefined();
    await user.click(submitBtn!);

    await waitFor(() =>
      expect(signUpEmailMock).toHaveBeenCalledWith({
        name: "Alice Test",
        email: "alice@example.com",
        password: "Password123!",
      }),
    );
    expect(onAuthenticated).toHaveBeenCalledTimes(1);
  });

  it("manages aria-invalid, aria-describedby, focus on error, short sign-in password, and server alerts", async () => {
    signInEmailMock.mockResolvedValue({
      error: { message: "Invalid email or password." },
    });
    const user = userEvent.setup();
    const { onAuthenticated } = renderAuthForm();

    const emailInput = screen.getByLabelText("Email");
    const passwordInput = screen.getByLabelText("Password");

    // Starts clean before interaction.
    expect(emailInput).toHaveAttribute("aria-invalid", "false");
    expect(emailInput).toHaveAttribute("aria-describedby", "auth-email-hint");
    expect(passwordInput).toHaveAttribute("aria-invalid", "false");

    const signInSubmitBtn = () =>
      screen
        .getAllByRole("button", { name: "Sign in" })
        .find((btn) => btn.getAttribute("type") === "submit")!;

    // Invalid email on submit flips aria-invalid, links error in aria-describedby, and focuses email.
    await user.click(signInSubmitBtn());
    expect(emailInput).toHaveAttribute("aria-invalid", "true");
    expect(emailInput).toHaveAttribute(
      "aria-describedby",
      "auth-email-hint auth-email-error",
    );
    expect(emailInput).toHaveFocus();

    // Sign-in allows short legacy password client-side and surfaces server error in role="alert".
    await user.type(emailInput, "alice@example.com");
    await user.type(passwordInput, "123");
    await user.click(signInSubmitBtn());

    await waitFor(() =>
      expect(signInEmailMock).toHaveBeenCalledWith({
        email: "alice@example.com",
        password: "123",
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password.",
    );
    expect(onAuthenticated).not.toHaveBeenCalled();

    // Switching to sign-up enforces >= 8 chars on password (clear carried value first).
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await user.type(screen.getByLabelText("Full name"), "Alice Test");
    const signUpEmail = screen.getByLabelText("Email");
    const signUpPassword = screen.getByLabelText("Password");
    await user.clear(signUpEmail);
    await user.type(signUpEmail, "alice@example.com");
    await user.clear(signUpPassword);
    await user.type(signUpPassword, "123");
    const createSubmitBtn = screen
      .getAllByRole("button", { name: "Create account" })
      .find((btn) => btn.getAttribute("type") === "submit")!;
    await user.click(createSubmitBtn);

    expect(
      screen.getByText("Error: Password must be at least 8 characters."),
    ).toBeInTheDocument();
    expect(signUpPassword).toHaveAttribute("aria-invalid", "true");
    expect(signUpPassword).toHaveAttribute(
      "aria-describedby",
      "auth-password-hint auth-password-error",
    );
    expect(signUpEmailMock).not.toHaveBeenCalled();
  });
});
