"use client";

import { FormEvent, useState } from "react";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: formData.get("password") }),
    });
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;

    if (response.ok) {
      window.location.assign("/");
      return;
    }

    setError(payload?.error ?? "Не вдалося виконати вхід.");
    setIsSubmitting(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-4">
      <form
        className="w-full max-w-sm rounded-xl border border-black/10 bg-white p-6 shadow-[0_16px_48px_rgba(15,23,42,0.12)]"
        onSubmit={handleSubmit}
      >
        <h1 className="text-xl font-bold text-[var(--ink)]">Вхід</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Введіть пароль.</p>
        <label className="mt-5 block text-sm font-semibold text-[var(--ink)]" htmlFor="password">
          Пароль
        </label>
        <input
          autoComplete="current-password"
          className="mt-1 w-full rounded-md border border-black/15 px-3 py-2 text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
          id="password"
          name="password"
          required
          type="password"
        />
        {error ? <p className="mt-3 text-sm text-red-700" role="alert">{error}</p> : null}
        <button
          className="mt-5 w-full rounded-md bg-[var(--accent)] px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isSubmitting}
          type="submit"
        >
          {isSubmitting ? "Вхід…" : "Увійти"}
        </button>
      </form>
    </main>
  );
}
