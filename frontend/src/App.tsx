import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import * as api from "./api";
import Dashboard from "./Dashboard";
import { ThemeToggle } from "./ThemeToggle";

function Login({
  onLogin,
  initialError,
}: {
  onLogin: (session: api.AuthSession) => void;
  initialError: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [testMode, setTestMode] = useState(false);
  const [loginName, setLoginName] = useState("");
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    api
      .getTestMode(controller.signal)
      .then(({ enabled }) => {
        if (!controller.signal.aborted) setTestMode(enabled === true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const session = await api.login({
        login: String(values.get("login")),
        password: String(values.get("password")),
        totp:
          testMode && loginName === "test"
            ? undefined
            : String(values.get("totp")),
      });
      form.reset();
      onLogin(session);
    } catch (failure) {
      form.querySelector<HTMLInputElement>("[name=totp]")!.value = "";
      setError(
        failure instanceof Error
          ? failure.message
          : "Logowanie nie powiodło się.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="login">
      <div className="login-hero" aria-hidden="true">
        <div className="login-bars">
          <i />
          <i />
          <i />
          <i />
        </div>
        <p className="login-statement">
          Tożsamość
          <br />
          zostaje
          <br />
          <mark>zaczerniona.</mark>
        </p>
        <p className="login-note">
          Ochrona tożsamości wymaga kontroli redaktora.
        </p>
      </div>
      <div className="login-panel">
        <div className="login-card">
          <span className="tag">Beta v0.1 · dostęp chroniony MFA</span>
          <h1>Przestrzeń bezpiecznej redakcji</h1>
          <p className="login-intro">
            Lokalne narzędzia do ochrony tożsamości w materiałach reporterskich.
          </p>
          <h2>Zaloguj się do redakcji</h2>
          <p>
            Użyj lokalnego konta i aktualnego kodu z aplikacji TOTP. Sesja
            powstaje dopiero po sprawdzeniu obu składników.
          </p>
          <form onSubmit={submit} aria-busy={busy}>
            <label>
              Login
              <input
                name="login"
                onChange={(event) => setLoginName(event.currentTarget.value)}
                autoComplete="username"
                required
                maxLength={100}
                disabled={busy}
              />
            </label>
            <label>
              Hasło
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={1024}
                disabled={busy}
              />
            </label>
            <label>
              Kod TOTP
              <input
                name="totp"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required={!testMode || loginName !== "test"}
                disabled={busy}
              />
            </label>
            {testMode && (
              <p role="status">
                Izolowany tryb testowy. Konto test może logować się bez TOTP.
              </p>
            )}
            {error && (
              <div
                role="alert"
                tabIndex={-1}
                ref={alert}
                className="form-error"
              >
                {error}
              </div>
            )}
            <button disabled={busy}>
              {busy ? "Weryfikowanie…" : "Zaloguj się"}
            </button>
            {busy && (
              <span role="status">Trwa weryfikacja dwóch składników.</span>
            )}
          </form>
          <small>
            Prototyp akademicki. Korzystaj wyłącznie z syntetycznych nagrań.
            Brak automatycznej biometrii.
          </small>
        </div>
      </div>
    </section>
  );
}
const NAV_ICONS: Record<string, ReactNode> = {
  "/import": (
    <>
      <path d="M4 15v4h16v-4" />
      <path d="M12 4v11M7.5 9.5 12 5l4.5 4.5" />
    </>
  ),
  "/materials": (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="M3.5 9.5h17M8 5v4.5M13 5v4.5M18 5v4.5" />
    </>
  ),
  "/statistics": (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-7M12 20V6M17 20v-10" />
    </>
  ),
  "/settings": (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
};

function crumb(path: string) {
  if (path === "/import") return "Nowe zadanie";
  if (path === "/statistics") return "Statystyki";
  if (path === "/settings") return "Ustawienia";
  if (path.startsWith("/materials/")) return "Materiały / Podgląd";
  return "Materiały";
}

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const navigate = useCallback((next: string) => {
    if (window.location.pathname === next) return;
    window.history.pushState(null, "", next);
    setPath(next);
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const restore = () => setPath(window.location.pathname);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  function followLink(event: MouseEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as Element).closest<HTMLAnchorElement>(
      "a[data-route]",
    );
    if (!link || link.origin !== window.location.origin) return;
    event.preventDefault();
    navigate(link.pathname);
  }
  const [session, setSession] = useState<api.AuthSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const clearSession = useCallback(() => {
    setSession(null);
    setError("Sesja wygasła. Zaloguj się ponownie.");
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api
      .getSession(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setSession(value);
      })
      .catch((failure) => {
        if (
          !controller.signal.aborted &&
          (!(failure instanceof api.ApiError) || failure.status !== 401)
        )
          setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, []);
  async function signOut() {
    if (!session) return;
    try {
      await api.logout(session.csrf_token);
      setSession(null);
      setError("");
    } catch (failure) {
      if (failure instanceof api.ApiError && failure.status === 401)
        clearSession();
      else
        setError(
          failure instanceof Error
            ? failure.message
            : "Wylogowanie nie powiodło się.",
        );
    }
  }
  return (
    <div className="app" onClick={followLink}>
      <a className="skip-link" href="#main">
        Przejdź do treści
      </a>
      <aside className="rail">
        <a
          className="brand"
          href="/materials"
          data-route
          aria-label="ReportersWatch — początek"
        >
          <span className="brand-mark" aria-hidden="true">
            <i />
          </span>
        </a>
        {session && (
          <nav aria-label="Nawigacja główna">
            {[
              ...(session.user.role !== "ORIGINAL_RECOVERY"
                ? [{ url: "/import", label: "Nowe zadanie" }]
                : []),
              { url: "/materials", label: "Moje materiały" },
              ...(session.user.role !== "ORIGINAL_RECOVERY"
                ? [{ url: "/statistics", label: "Statystyki" }]
                : []),
              ...(session.user.role === "ADMIN"
                ? [{ url: "/settings", label: "Ustawienia" }]
                : []),
            ].map(({ url, label }) => {
              const active =
                path === url ||
                (url === "/materials" &&
                  (path === "/" || path.startsWith("/materials/")));
              return (
                <a
                  key={url}
                  data-route
                  data-label={label}
                  href={url}
                  className={`nav-item ${active ? "active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <svg
                    className="nav-icon"
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                    strokeLinejoin="miter"
                  >
                    {NAV_ICONS[url]}
                  </svg>
                  <span className="sr-only">{label}</span>
                </a>
              );
            })}
          </nav>
        )}
        <div
          className="rail-status"
          data-label="Środowisko lokalne · tylko dane syntetyczne · BETA v0.1"
          tabIndex={0}
        >
          <span className="local-dot" aria-hidden="true" />
          <span className="sr-only">
            Środowisko lokalne. Tylko dane syntetyczne. BETA v0.1.
          </span>
        </div>
      </aside>
      <div className="content">
        <header className="topbar">
          <div className="crumbs">
            <span className="crumb-root">ReportersWatch</span>
            <span aria-hidden="true">/</span>
            <span>{session ? crumb(path) : "Dostęp"}</span>
          </div>
          <div className="session-controls">
            {session?.synthetic_clip_review && (
              <span className="demo-badge">
                UAT · TYLKO MATERIAŁY SYNTETYCZNE
              </span>
            )}
            <span className="demo-badge">PROTOTYP</span>
            <ThemeToggle />
            {session && (
              <span className="who">
                {session.user.login}
                <span className="who-role">{session.user.role}</span>
              </span>
            )}
            {session && <button onClick={signOut}>Wyloguj</button>}
          </div>
        </header>
        <main id="main">
          {checking ? (
            <div role="status" className="empty">
              Sprawdzanie sesji…
            </div>
          ) : session ? (
            <>
              {error && (
                <div role="alert" className="form-error">
                  {error}
                </div>
              )}
              <Dashboard
                session={session}
                onUnauthorized={clearSession}
                path={path}
                navigate={navigate}
              />
            </>
          ) : (
            <Login
              onLogin={(value) => {
                setError("");
                setSession(value);
              }}
              initialError={error}
            />
          )}
        </main>
      </div>
    </div>
  );
}
