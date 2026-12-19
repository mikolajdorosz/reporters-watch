import { useEffect, useRef, useState, type ReactNode } from "react";
import * as api from "./api";
import ImportForm from "./ImportForm";
import MaterialDetail from "./MaterialDetail";
import OperationalStatistics from "./OperationalStatistics";
import RetentionSettings from "./RetentionSettings";
import {
  displayDate,
  isProcessing,
  materialName,
  materialPath,
  statusLabels,
} from "./materials";
import { featureNames } from "./features";

type Access = { session: api.AuthSession; onUnauthorized: () => void };
type Resource<T> = { data?: T; error?: string; reload: () => void };

function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  onUnauthorized: () => void,
): Resource<T> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ data });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure instanceof api.ApiError && failure.status === 401)
          onUnauthorized();
        else
          setState({
            error:
              failure instanceof Error
                ? failure.message
                : "Nie można pobrać danych.",
          });
      });
    return () => controller.abort();
  }, [load, onUnauthorized, attempt]);
  return {
    ...state,
    reload: () => {
      setState({});
      setAttempt((value) => value + 1);
    },
  };
}

function ResourceState({
  error,
  reload,
}: {
  error?: string;
  reload: () => void;
}) {
  return error ? (
    <div className="empty" role="alert">
      <strong>Nie udało się pobrać danych</strong>
      <p>{error}</p>
      <button onClick={reload}>Spróbuj ponownie</button>
    </div>
  ) : (
    <p className="empty loading" role="status">
      Wczytywanie danych…
    </p>
  );
}

function PageHead({
  title,
  lede,
  children,
}: {
  title: string;
  lede?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {lede && <p>{lede}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

const FILTERS = [
  { id: "all", label: "Wszystkie" },
  { id: "active", label: "W toku" },
  { id: "review", label: "Do przeglądu" },
  { id: "done", label: "Zatwierdzone" },
  { id: "issues", label: "Problemy" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

function matchesFilter(job: api.Job, filter: FilterId) {
  switch (filter) {
    case "active":
      return isProcessing(job);
    case "review":
      return job.status === "IN_REVIEW";
    case "done":
      return job.status === "APPROVED" || job.status === "EXPORTED";
    case "issues":
      return ["FAILED", "SAFE_BLOCKED", "EXPIRED"].includes(job.status);
    default:
      return true;
  }
}

function remaining(job: api.Job, now: number) {
  const start = Date.parse(job.created_at);
  const end = Date.parse(job.expires_at);
  if (!(end > start)) return 0;
  return Math.min(1, Math.max(0, (end - now) / (end - start)));
}

function MaterialsList({ session, onUnauthorized }: Access) {
  const list = useResource(api.getJobs, onUnauthorized);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [now] = useState(Date.now);
  const canImport = session.user.role !== "ORIGINAL_RECOVERY";
  const items = (list.data?.items ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const needle = query.trim().toLowerCase();
  const visible = items.filter(
    (job) =>
      matchesFilter(job, filter) &&
      (!needle || materialName(job).toLowerCase().includes(needle)),
  );
  return (
    <>
      <PageHead
        title="Moje materiały"
        lede={
          session.user.role === "EDITOR"
            ? "Materiały zaimportowane przez Ciebie."
            : "Materiały dostępne dla Twojej roli."
        }
      >
        {canImport && (
          <a className="workspace-action" href="/import" data-route>
            Nowe zadanie
          </a>
        )}
      </PageHead>
      {!list.data ? (
        <ResourceState {...list} />
      ) : !items.length ? (
        <section className="empty-state">
          <div className="frame-marks" aria-hidden="true" />
          <h2>Tu pojawią się Twoje materiały</h2>
          <p>
            {canImport
              ? "Rozpocznij od zaimportowania pliku."
              : "Brak materiałów dostępnych do odzyskania."}
          </p>
        </section>
      ) : (
        <section className="ledger" aria-label="Lista materiałów">
          <div className="ledger-tools">
            <div className="segmented" role="group" aria-label="Filtr statusu">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                >
                  {label}
                  <span className="count">
                    {items.filter((job) => matchesFilter(job, id)).length}
                  </span>
                </button>
              ))}
            </div>
            <label className="search">
              <span className="sr-only">Szukaj materiałów</span>
              <input
                type="search"
                placeholder="Szukaj po nazwie…"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            </label>
          </div>
          <div className="ledger-head" aria-hidden="true">
            <span>Materiał</span>
            <span>Status</span>
            <span>Dodano</span>
            <span>Retencja</span>
          </div>
          <ul className="material-list">
            {visible.map((job) => {
              const left = remaining(job, now);
              return (
                <li key={job.id} className="ledger-row">
                  <span className="file-glyph" aria-hidden="true">
                    {job.metadata.audio_codec && !job.metadata.video_codec
                      ? "AUD"
                      : "VID"}
                  </span>
                  <div className="material-name">
                    <a data-route href={materialPath(job.id)}>
                      {materialName(job)}
                    </a>
                    <small>
                      {job.selected_features
                        .map((feature) => featureNames[feature])
                        .join(" · ")}
                    </small>
                  </div>
                  <div className="ledger-cell">
                    <span className="material-status" data-status={job.status}>
                      {statusLabels[job.status]}
                    </span>
                    <small>Wersja {job.version}</small>
                  </div>
                  <div className="ledger-cell">
                    <small className="ledger-label">Dodano</small>
                    <time dateTime={job.created_at}>
                      {displayDate(job.created_at)}
                    </time>
                  </div>
                  <div className="ledger-cell">
                    <small className="ledger-label">Retencja do</small>
                    <time dateTime={job.expires_at}>
                      {displayDate(job.expires_at)}
                    </time>
                    <span
                      className="retention-bar"
                      data-low={left < 0.2}
                      aria-hidden="true"
                    >
                      <i style={{ width: `${Math.round(left * 100)}%` }} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {!visible.length && (
            <p className="ledger-none" role="status">
              Brak materiałów spełniających kryteria.
            </p>
          )}
        </section>
      )}
    </>
  );
}

function ImportView({
  session,
  onUnauthorized,
  onCreated,
}: Access & { onCreated: (job: api.Job) => void }) {
  const profiles = useResource(api.getProfiles, onUnauthorized);
  return (
    <>
      <PageHead
        title="Nowe zadanie"
        lede="Wybierz materiał i zakres anonimizacji."
      />
      {profiles.data ? (
        <ImportForm
          session={session}
          profiles={profiles.data.items}
          onUnauthorized={onUnauthorized}
          onCreated={onCreated}
        />
      ) : (
        <ResourceState {...profiles} />
      )}
    </>
  );
}

function StatisticsView({ onUnauthorized }: Access) {
  const list = useResource(api.getJobs, onUnauthorized);
  const totals: Record<string, number> = {};
  for (const job of list.data?.items ?? []) {
    if (job.status === "EXPIRED") continue;
    for (const [key, value] of Object.entries(job.statistics ?? {})) {
      if (typeof value === "number") totals[key] = (totals[key] ?? 0) + value;
    }
  }
  return (
    <>
      <PageHead
        title="Statystyki"
        lede="Podsumowanie dostępnych materiałów przed wygaśnięciem."
      />
      {list.data ? (
        <div className="stats-page">
          <p className="stats-lead">
            Materiały w widoku:{" "}
            <strong className="mono">
              {list.data.items.filter((job) => job.status !== "EXPIRED").length}
            </strong>
          </p>
          <OperationalStatistics statistics={totals} />
        </div>
      ) : (
        <ResourceState {...list} />
      )}
    </>
  );
}

export default function Dashboard({
  session,
  onUnauthorized,
  path,
  navigate,
}: Access & { path: string; navigate: (path: string) => void }) {
  const [seed, setSeed] = useState<api.Job | null>(null);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    view.current?.querySelector("h1")?.focus();
  }, [path]);
  const access = { session, onUnauthorized };
  const id = /^\/materials\/([A-Za-z0-9_-]+)\/?$/.exec(path)?.[1];
  const edit = session.user.role !== "ORIGINAL_RECOVERY";
  let content;
  if (id)
    content = (
      <MaterialDetail
        key={id}
        {...access}
        id={id}
        initial={seed?.id === id ? seed : null}
      />
    );
  else if (path === "/import" && edit)
    content = (
      <ImportView
        {...access}
        onCreated={(job) => {
          setSeed(job);
          navigate(materialPath(job.id));
        }}
      />
    );
  else if (path === "/statistics" && edit)
    content = <StatisticsView {...access} />;
  else if (path === "/settings" && session.user.role === "ADMIN")
    content = (
      <>
        <PageHead
          title="Ustawienia"
          lede="Polityka obowiązująca przy kolejnych importach."
        />
        <RetentionSettings {...access} />
      </>
    );
  else if (path === "/" || path === "/materials")
    content = <MaterialsList {...access} />;
  else
    content = (
      <>
        <PageHead
          title="Widok niedostępny"
          lede="Sprawdź adres i uprawnienia konta."
        />
        <a className="workspace-action" href="/materials" data-route>
          Wróć do materiałów
        </a>
      </>
    );
  return (
    <div ref={view} className="workspace">
      {content}
    </div>
  );
}
