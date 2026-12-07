import { useState, type FormEvent } from "react";
import { z } from "zod";
import { loginRequestSchema } from "../../shared/auth";
import { useAuth } from "../auth/useAuth";
import { Alert, Button, PasswordField, TextField } from "../components/ui";
import { ApiError } from "../lib/api";

type FieldErrors = { username?: string[] | undefined; password?: string[] | undefined };

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);

    const parsed = loginRequestSchema.safeParse({ username, password });
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error).fieldErrors;
      setFieldErrors({ username: flat.username, password: flat.password });
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      await login(parsed.data);
      // GuestOnly redirects once the auth state becomes "authenticated".
    } catch (err) {
      setPassword("");
      setFormError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--ui-page)] px-4 py-12">
      <div className="w-full max-w-sm">
        <div>
          <p className="mb-8 text-center text-[15px] font-semibold text-[var(--ui-ink)]">
            Sri Vishnu Communications
            <span className="block text-xs font-normal text-[var(--ui-ink-3)]">Store admin</span>
          </p>
          <h1 className="text-center text-[28px] font-semibold tracking-tight text-[var(--ui-ink)]">Sign in</h1>
          <p className="mt-1 text-center text-sm text-[var(--ui-ink-3)]">Use the owner username and password.</p>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="mt-6 space-y-5 rounded-2xl border border-[var(--ui-panel-border)] bg-white p-6"
          >
            {formError && <Alert tone="error">{formError}</Alert>}
            <TextField
              label="Username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              errors={fieldErrors.username}
            />
            <PasswordField
              label="Password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              errors={fieldErrors.password}
            />
            <Button type="submit" loading={submitting} className="w-full">
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--ui-ink-3)]">
            Forgot your password? Ask whoever set up this website to reset it.
          </p>
        </div>
      </div>
    </main>
  );
}
