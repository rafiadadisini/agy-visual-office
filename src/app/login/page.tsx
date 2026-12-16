"use client";

import type { FormEvent, ReactNode } from "react";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LocaleToggle } from "@/components/LocaleToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { DASHBOARD_ICONS } from "@/lib/icons";

interface AuthSessionPayload {
  authEnabled?: boolean;
  authenticated?: boolean;
}

interface AuthLoginErrorPayload {
  error?: string;
  errorCode?: string;
  message?: string;
}

type AuthErrorKey =
  | "usernameRequired"
  | "passwordRequired"
  | "errorAuthNotConfigured"
  | "errorRateLimit"
  | "errorMissingCredentials"
  | "errorInvalidCredentials"
  | "errorSessionTokenFailed"
  | "errorGeneric"
  | "errorNetwork";

const LOGIN_ERROR_CODE_MAP: Record<string, AuthErrorKey> = {
  AUTH_NOT_CONFIGURED: "errorAuthNotConfigured",
  RATE_LIMITED: "errorRateLimit",
  MISSING_CREDENTIALS: "errorMissingCredentials",
  INVALID_CREDENTIALS: "errorInvalidCredentials",
  SESSION_TOKEN_FAILED: "errorSessionTokenFailed",
};

/**
 * Memetakan errorCode atau status HTTP respons login ke kunci kamus i18n t.auth yang sesuai.
 */
function resolveLoginErrorKey(errorCode: string | undefined, status: number): AuthErrorKey {
  if (errorCode && Object.prototype.hasOwnProperty.call(LOGIN_ERROR_CODE_MAP, errorCode)) {
    return LOGIN_ERROR_CODE_MAP[errorCode];
  }
  if (status === 429) return "errorRateLimit";
  if (status === 401) return "errorInvalidCredentials";
  if (status === 400) return "errorMissingCredentials";
  return "errorGeneric";
}

type LoginErrorState = { kind: "i18n"; key: AuthErrorKey } | null;

const SAFE_ORIGIN = "http://localhost";
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

/**
 * Memvalidasi parameter redirect internal agar tetap berada pada origin lokal, bebas karakter kontrol, dan bukan rute login.
 */
function resolveSafeRedirectPath(rawNext: string | null): string {
  const trimmed = rawNext?.trim() ?? "";
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_PATTERN.test(trimmed)
  ) {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, SAFE_ORIGIN);
    const isInvalidDestination =
      parsed.origin !== SAFE_ORIGIN ||
      parsed.pathname === "/login" ||
      parsed.pathname.startsWith("/login/");

    return isInvalidDestination
      ? "/"
      : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

/**
 * Merender form autentikasi dashboard beserta pengecekan sesi awal dan penanganan error login.
 */
function LoginFormPanel(): ReactNode {
  const { t } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNextPath = resolveSafeRedirectPath(searchParams.get("next"));

  const headingId = useId();
  const usernameId = useId();
  const passwordId = useId();
  const errorId = useId();

  const usernameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<LoginErrorState>(null);

  const errorMessage = errorState ? t.auth[errorState.key] : null;

  // Memeriksa status sesi aktif saat halaman dimuat agar pengguna terautentikasi atau mode tanpa auth langsung masuk ke dashboard.
  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    const verifyExistingSession = async (): Promise<void> => {
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok && isActive) {
          const payload = (await response.json()) as AuthSessionPayload;
          if (payload.authEnabled === false || payload.authenticated === true) {
            router.replace(safeNextPath);
            return;
          }
        }
      } catch {
        // Menampilkan form login apabila pemeriksaan sesi gagal atau dibatalkan.
      }
      if (isActive) {
        setIsCheckingSession(false);
      }
    };

    void verifyExistingSession();

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [router, safeNextPath]);

  /**
   * Mengirim kredensial username dan password ke endpoint login dan mengarahkan ke rute tujuan saat berhasil.
   */
  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setErrorState({ kind: "i18n", key: "usernameRequired" });
      usernameRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorState({ kind: "i18n", key: "passwordRequired" });
      passwordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    setErrorState(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ username: trimmedUsername, password }),
      });

      if (response.ok) {
        router.replace(safeNextPath);
        router.refresh();
        return;
      }

      let errorCode: string | undefined;
      try {
        const payload = (await response.json()) as AuthLoginErrorPayload;
        errorCode = typeof payload.errorCode === "string" ? payload.errorCode.trim() : undefined;
      } catch {
        errorCode = undefined;
      }

      setErrorState({
        kind: "i18n",
        key: resolveLoginErrorKey(errorCode, response.status),
      });
    } catch {
      setErrorState({ kind: "i18n", key: "errorNetwork" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isCheckingSession) {
    return (
      <section
        aria-live="polite"
        className="flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-dark_teal-900 bg-mint_cream-900/95 p-6 text-center shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95 sm:p-8"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-dark_teal-500 text-mint_cream-900 dark:bg-strong_cyan-500 dark:text-dark_teal-100">
          <FontAwesomeIcon icon={DASHBOARD_ICONS.scene3d} className="h-5 w-5" />
        </span>
        <p className="text-sm font-medium text-dark_teal-300 dark:text-mint_cream-700">
          {t.auth.checkingSession}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      className="w-full max-w-md rounded-2xl border border-dark_teal-900 bg-mint_cream-900/95 p-6 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95 sm:p-8"
    >
      <div className="mb-6 flex items-center gap-3 border-b border-dark_teal-900 pb-4 dark:border-dark_teal-400">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-dark_teal-500 text-mint_cream-900 dark:bg-strong_cyan-500 dark:text-dark_teal-100">
          <FontAwesomeIcon icon={DASHBOARD_ICONS.lock} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1
            id={headingId}
            className="text-lg font-semibold tracking-tight text-dark_teal-100 dark:text-mint_cream-500"
          >
            {t.common.appName}
          </h1>
          <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">{t.auth.subtitle}</p>
        </div>
      </div>

      <form
        method="POST"
        action="/api/auth/login"
        onSubmit={(event) => void handleSubmit(event)}
        aria-labelledby={headingId}
        className="flex flex-col gap-5"
      >
        {errorMessage && (
          <div
            id={errorId}
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-2.5 rounded-xl border border-grapefruit_pink-500/60 bg-grapefruit_pink-900/70 px-3.5 py-3 text-xs leading-relaxed text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/40 dark:text-grapefruit_pink-500 sm:text-sm"
          >
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.errorTriangle}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={usernameId}
            className="text-sm font-medium text-dark_teal-100 dark:text-mint_cream-500"
          >
            {t.auth.usernameLabel} <span aria-hidden="true">*</span>
          </label>
          <input
            ref={usernameRef}
            id={usernameId}
            name="username"
            type="text"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            required
            aria-invalid={errorMessage ? "true" : undefined}
            aria-describedby={errorMessage ? errorId : undefined}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (errorState) {
                setErrorState(null);
              }
            }}
            placeholder={t.auth.usernamePlaceholder}
            className="min-h-[3rem] w-full rounded-xl border border-dark_teal-700/60 bg-mint_cream-800 px-3.5 py-2.5 text-base text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={passwordId}
            className="text-sm font-medium text-dark_teal-100 dark:text-mint_cream-500"
          >
            {t.auth.passwordLabel} <span aria-hidden="true">*</span>
          </label>
          <div className="relative flex items-center">
            <input
              ref={passwordRef}
              id={passwordId}
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              aria-invalid={errorMessage ? "true" : undefined}
              aria-describedby={errorMessage ? errorId : undefined}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errorState) {
                  setErrorState(null);
                }
              }}
              placeholder={t.auth.passwordPlaceholder}
              className="min-h-[3rem] w-full rounded-xl border border-dark_teal-700/60 bg-mint_cream-800 py-2.5 pl-3.5 pr-12 text-base text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700"
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              aria-pressed={showPassword}
              aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
              title={showPassword ? t.auth.hidePassword : t.auth.showPassword}
              className="absolute right-1 inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400 dark:hover:text-mint_cream-500"
            >
              <FontAwesomeIcon
                icon={showPassword ? DASHBOARD_ICONS.eyeSlash : DASHBOARD_ICONS.eyeOpen}
                className="h-4 w-4"
              />
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-[3rem] w-full items-center justify-center gap-2 rounded-xl bg-dark_teal-500 px-4 py-2.5 text-sm font-semibold text-mint_cream-900 transition-colors duration-150 hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-strong_cyan-500 dark:text-dark_teal-100 dark:hover:bg-strong_cyan-600"
        >
          <span>{isSubmitting ? t.auth.submitLoading : t.auth.submitIdle}</span>
        </button>
      </form>
    </section>
  );
}

/**
 * Merender halaman autentikasi /login lengkap dengan dukungan tema terang/gelap, bahasa EN/ID, dan Suspense boundary.
 */
export default function LoginPage(): ReactNode {
  const { t } = useLocale();

  return (
    <div className="relative flex min-h-dvh w-full flex-col bg-mint_cream-500 text-dark_teal-100 dark:bg-dark_teal-100 dark:text-mint_cream-500">
      <header className="flex items-center justify-end gap-2 px-4 py-4 sm:px-6">
        <LocaleToggle />
        <ThemeToggle />
      </header>

      <main
        aria-label={t.auth.pageAriaLabel}
        className="flex flex-1 items-center justify-center px-4 pb-12 sm:px-6"
      >
        <Suspense
          fallback={
            <div className="w-full max-w-md rounded-2xl border border-dark_teal-900 bg-mint_cream-900/95 p-6 text-center text-sm text-dark_teal-400 shadow-lg dark:border-dark_teal-400 dark:bg-dark_teal-200/95 dark:text-dark_teal-800">
              {t.auth.loadingForm}
            </div>
          }
        >
          <LoginFormPanel />
        </Suspense>
      </main>
    </div>
  );
}
