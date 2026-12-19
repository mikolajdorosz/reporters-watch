import { useState, type ReactNode } from "react";

/**
 * Pole liczbowe z lokalnym szkicem: podczas pisania użytkownik widzi dokładnie
 * to, co wpisał (np. „0,”, „1.25”, puste pole), nawet jeśli pośrednia wartość
 * zostanie przycięta w stanie edytora. Po opuszczeniu pola (lub Enter / Esc)
 * wraca wartość kanoniczna. Shift + ↑/↓ zmienia wartość o 10 kroków.
 */
export function NumberField({
  label,
  value,
  step,
  min,
  onCommit,
}: {
  label: ReactNode;
  value: number;
  step: number;
  min?: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  const round = (number: number) => Number(number.toFixed(decimals));
  return (
    <label>
      {label}
      <input
        type="number"
        step={step}
        min={min}
        value={focused && draft !== null ? draft : value}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setDraft(null);
        }}
        onChange={(event) => {
          const text = event.currentTarget.value;
          setDraft(text);
          const parsed = Number(text.replace(",", "."));
          if (text.trim() !== "" && Number.isFinite(parsed)) onCommit(parsed);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape") {
            if (event.key === "Escape") event.stopPropagation();
            setDraft(null);
            return;
          }
          if (
            event.shiftKey &&
            (event.key === "ArrowUp" || event.key === "ArrowDown")
          ) {
            event.preventDefault();
            const next = round(
              value + (event.key === "ArrowUp" ? 10 : -10) * step,
            );
            setDraft(String(next));
            onCommit(next);
          }
        }}
      />
    </label>
  );
}
