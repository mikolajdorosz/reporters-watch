import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { clamp } from "./editorLayoutState";

/**
 * Uchwyt zmiany rozmiaru między dwiema sekcjami. Przeciągnięcie, strzałki
 * (Shift = większy krok) lub dwuklik (przywrócenie domyślnego rozmiaru).
 * `axis` — kierunek ruchu uchwytu; `sign` — czy ruch w dodatnim kierunku
 * powiększa (1) czy zmniejsza (-1) sterowaną sekcję.
 */
export function Resizer({
  axis,
  sign,
  label,
  measure,
  min,
  max,
  onResize,
  onReset,
}: {
  axis: "x" | "y";
  sign: 1 | -1;
  label: string;
  measure: () => number;
  min: number;
  max: () => number;
  onResize: (value: number) => void;
  onReset: () => void;
}) {
  const start = useRef<{ pointer: number; value: number } | null>(null);
  const [active, setActive] = useState(false);
  const apply = (value: number) => onResize(clamp(value, min, max()));
  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    start.current = {
      pointer: axis === "x" ? event.clientX : event.clientY,
      value: measure(),
    };
    setActive(true);
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const delta =
      (axis === "x" ? event.clientX : event.clientY) - start.current.pointer;
    apply(start.current.value + sign * delta);
  }
  function up() {
    start.current = null;
    setActive(false);
  }
  function key(event: ReactKeyboardEvent<HTMLDivElement>) {
    const grow = axis === "x" ? "ArrowRight" : "ArrowDown";
    const shrink = axis === "x" ? "ArrowLeft" : "ArrowUp";
    if (event.key !== grow && event.key !== shrink && event.key !== "Enter")
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Enter") return onReset();
    const step = event.shiftKey ? 64 : 16;
    apply(measure() + sign * (event.key === grow ? step : -step));
  }
  return (
    <div
      className="editor-resizer"
      data-axis={axis}
      data-active={active}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      title={`${label} · przeciągnij, strzałki lub dwuklik`}
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
      onDoubleClick={onReset}
    />
  );
}

/** Przycisk z wysuwanym panelem; zamyka się klawiszem Esc i kliknięciem poza. */
export function Popover({
  label,
  icon,
  text,
  className,
  children,
  align = "right",
}: {
  label: string;
  icon: ReactNode;
  text?: string;
  className?: string;
  children: ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Esc zamyka okno modalne w panelu, a nie sam panel.
      if (root.current?.querySelector("dialog[open]")) return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <div className="editor-popover" ref={root}>
      <button
        type="button"
        className={`editor-tool editor-iconbtn ${className ?? ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {icon}
        {text && <span className="lbl">{text}</span>}
      </button>
      {open && (
        <div className="editor-popover-panel" data-align={align}>
          {children}
        </div>
      )}
    </div>
  );
}
