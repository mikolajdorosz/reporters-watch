import { useCallback, useEffect, useState } from "react";

export type EditorLayout = {
  inspector: boolean;
  dock: boolean;
  diagnostics: boolean;
  side: "left" | "right";
  /** null = domyślna wartość z CSS (zależna od wysokości/szerokości okna) */
  inspectorWidth: number | null;
  dockHeight: number | null;
};

export const defaultLayout: EditorLayout = {
  inspector: true,
  dock: true,
  diagnostics: true,
  side: "right",
  inspectorWidth: null,
  dockHeight: null,
};

export const presets: { id: string; label: string; layout: EditorLayout }[] = [
  { id: "edit", label: "Montaż", layout: defaultLayout },
  {
    id: "focus",
    label: "Skupienie na obrazie",
    layout: {
      ...defaultLayout,
      inspector: false,
      dock: false,
      diagnostics: false,
    },
  },
  {
    id: "compact",
    label: "Kompaktowy",
    layout: {
      ...defaultLayout,
      diagnostics: false,
      inspectorWidth: 260,
      dockHeight: 150,
    },
  },
  {
    id: "masks",
    label: "Korekta masek",
    layout: { ...defaultLayout, inspectorWidth: 420, dockHeight: 180 },
  },
];

const KEY = "rw-editor-layout";
const bool = (value: unknown, fallback: boolean) =>
  typeof value === "boolean" ? value : fallback;
const size = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;

export function parseLayout(raw: string | null): EditorLayout {
  if (!raw) return defaultLayout;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return {
      inspector: bool(value.inspector, true),
      dock: bool(value.dock, true),
      diagnostics: bool(value.diagnostics, true),
      side: value.side === "left" ? "left" : "right",
      inspectorWidth: size(value.inspectorWidth),
      dockHeight: size(value.dockHeight),
    };
  } catch {
    return defaultLayout;
  }
}

export function useEditorLayout() {
  const [layout, setLayout] = useState<EditorLayout>(() => {
    try {
      return parseLayout(window.localStorage.getItem(KEY));
    } catch {
      return defaultLayout;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(layout));
    } catch {
      /* pamięć przeglądarki bywa niedostępna — układ działa bez zapisu */
    }
  }, [layout]);
  const patch = useCallback(
    (change: Partial<EditorLayout>) =>
      setLayout((current) => ({ ...current, ...change })),
    [],
  );
  return { layout, patch, set: setLayout };
}

export const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));
