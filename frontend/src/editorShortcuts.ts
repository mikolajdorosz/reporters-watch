export type ShortcutAction =
  | "play"
  | "pause"
  | "seekBack"
  | "seekForward"
  | "jumpBack"
  | "jumpForward"
  | "toStart"
  | "toEnd"
  | "volumeUp"
  | "volumeDown"
  | "mute"
  | "fullscreen"
  | "toolSelect"
  | "toolDraw"
  | "remove"
  | "undo"
  | "redo"
  | "save"
  | "nudgeLeft"
  | "nudgeRight"
  | "nudgeUp"
  | "nudgeDown"
  | "shiftEarlier"
  | "shiftLater"
  | "prevMask"
  | "nextMask"
  | "addMask"
  | "keyframe"
  | "rangeToggle"
  | "rangeIn"
  | "rangeOut"
  | "rangeClear"
  | "zoomIn"
  | "zoomOut"
  | "zoomFit"
  | "toggleDock"
  | "toggleInspector"
  | "help"
  | "cancel";

export type ShortcutEvent = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
>;

/** Czas jednej klatki przy krokowaniu strzałkami (25 kl./s). */
export const FRAME_MS = 40;
export const JUMP_MS = 5000;
export const SECOND_MS = 1000;
export const SHIFT_MASK_MS = 100;

const arrows = {
  ArrowLeft: "nudgeLeft",
  ArrowRight: "nudgeRight",
  ArrowUp: "nudgeUp",
  ArrowDown: "nudgeDown",
} as const;

/** Czysta funkcja: zdarzenie klawiatury → akcja edytora (albo null). */
export function resolveShortcut(event: ShortcutEvent): ShortcutAction | null {
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (command) {
    if (event.altKey) return null;
    if (key === "z") return event.shiftKey ? "redo" : "undo";
    if (key === "y") return "redo";
    if (key === "s") return "save";
    return null;
  }
  if (event.altKey) {
    if (event.code === "KeyK") return "keyframe";
    return key in arrows ? arrows[key as keyof typeof arrows] : null;
  }
  switch (key) {
    case " ":
      return "play";
    case "k":
      return "pause";
    case "j":
      return "jumpBack";
    case "l":
      return "jumpForward";
    case "ArrowLeft":
      return "seekBack";
    case "ArrowRight":
      return "seekForward";
    case "ArrowUp":
      return "volumeUp";
    case "ArrowDown":
      return "volumeDown";
    case "Home":
      return "toStart";
    case "End":
      return "toEnd";
    case "m":
      return "mute";
    case "f":
      return "fullscreen";
    case "v":
      return "toolSelect";
    case "b":
      return "toolDraw";
    case "n":
      return "addMask";
    case "Delete":
    case "Backspace":
      return "remove";
    case ",":
    case "<":
      return "shiftEarlier";
    case ".":
    case ">":
      return "shiftLater";
    case "[":
      return "prevMask";
    case "]":
      return "nextMask";
    case "r":
      return "rangeToggle";
    case "i":
      return "rangeIn";
    case "o":
      return "rangeOut";
    case "+":
    case "=":
      return "zoomIn";
    case "-":
    case "_":
      return "zoomOut";
    case "0":
      return "zoomFit";
    case "t":
      return "toggleDock";
    case "p":
      return "toggleInspector";
    case "?":
      return "help";
    case "Escape":
      return event.shiftKey ? "rangeClear" : "cancel";
    default:
      return null;
  }
}

export type ShortcutGroup = {
  title: string;
  items: { keys: string[]; label: string }[];
};

export const shortcutGroups: ShortcutGroup[] = [
  {
    title: "Odtwarzanie",
    items: [
      { keys: ["Spacja"], label: "Odtwarzaj / pauza" },
      { keys: ["K"], label: "Pauza" },
      { keys: ["←", "→"], label: "Klatka wstecz / naprzód (±40 ms)" },
      { keys: ["Shift", "←/→"], label: "Sekunda wstecz / naprzód" },
      { keys: ["J", "L"], label: "5 s wstecz / naprzód" },
      { keys: ["Home", "End"], label: "Początek / koniec materiału" },
      { keys: ["↑", "↓"], label: "Głośność + / −" },
      { keys: ["M"], label: "Wycisz / przywróć dźwięk" },
      { keys: ["F"], label: "Pełny ekran monitora" },
    ],
  },
  {
    title: "Narzędzia i edycja",
    items: [
      { keys: ["V"], label: "Zaznacz" },
      { keys: ["B"], label: "Rysuj maskę" },
      { keys: ["N"], label: "Dodaj lokalną maskę" },
      { keys: ["Delete"], label: "Usuń zaznaczoną maskę" },
      { keys: ["Ctrl", "Z"], label: "Cofnij" },
      { keys: ["Ctrl", "Shift", "Z"], label: "Ponów (także Ctrl+Y)" },
      { keys: ["Ctrl", "S"], label: "Zapisz wszystkie korekty" },
      { keys: ["Esc"], label: "Anuluj rysowanie" },
    ],
  },
  {
    title: "Maski",
    items: [
      { keys: ["[", "]"], label: "Poprzednia / następna maska" },
      {
        keys: ["Alt", "strzałki"],
        label: "Przesuń maskę w obrazie (Shift ×10)",
      },
      { keys: [",", "."], label: "Przesuń maskę w czasie (Shift ±1 s)" },
      { keys: ["Alt", "K"], label: "Dodaj klatkę kluczową" },
    ],
  },
  {
    title: "Oś czasu i zakres",
    items: [
      { keys: ["+", "−"], label: "Przybliż / oddal oś czasu" },
      { keys: ["0"], label: "Dopasuj całą oś czasu" },
      { keys: ["R"], label: "Tryb wyboru zakresu" },
      {
        keys: ["I", "O"],
        label: "Początek / koniec zakresu w bieżącym czasie",
      },
      { keys: ["Shift", "Esc"], label: "Wyczyść zakres" },
    ],
  },
  {
    title: "Widok",
    items: [
      { keys: ["T"], label: "Pokaż / ukryj oś czasu" },
      { keys: ["P"], label: "Pokaż / ukryj panel masek" },
      { keys: ["?"], label: "Lista skrótów" },
    ],
  },
];
