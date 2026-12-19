export default function OperationalStatistics({
  statistics,
}: {
  statistics?: Record<string, unknown>;
}) {
  if (!statistics) return <p>Statystyki będą dostępne po przetwarzaniu.</p>;
  const labels = [
    ["face_count", "Zdarzenia twarzy"],
    ["plate_count", "Zdarzenia tablic"],
    ["text_count", "Zdarzenia tekstu"],
    ["audio_pii_count", "Redakcje mowy"],
    ["voice_count", "Transformacje głosu"],
  ] as const;
  const numbers = labels.map(([key]) =>
    typeof statistics[key] === "number" ? (statistics[key] as number) : 0,
  );
  const peak = Math.max(1, ...numbers);
  return (
    <section className="operational-stats" aria-labelledby="stats-heading">
      <h3 id="stats-heading">Statystyki operacyjne</h3>
      <p>
        Rzeczywiste liczby zdarzeń, nie unikalnych osób ani pomiar
        recall/skuteczności.
      </p>
      <dl>
        {labels.map(([key, label], index) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {typeof statistics[key] === "number"
                ? String(statistics[key])
                : "brak danych"}
            </dd>
            <span className="stat-bar" aria-hidden="true">
              <i style={{ width: `${(100 * numbers[index]) / peak}%` }} />
            </span>
          </div>
        ))}
        <div>
          <dt>Czas przetwarzania</dt>
          <dd>
            {typeof statistics.processing_ms === "number"
              ? `${(statistics.processing_ms / 1000).toFixed(2)} s`
              : "brak pomiaru"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
