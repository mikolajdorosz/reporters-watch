import { describe, expect, it } from "vitest";
import { resolveShortcut, type ShortcutEvent } from "./editorShortcuts";

const ev = (
  key: string,
  extra: Partial<ShortcutEvent> = {},
): ShortcutEvent => ({
  key,
  code: "",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe("resolveShortcut", () => {
  it("maps transport keys", () => {
    expect(resolveShortcut(ev(" "))).toBe("play");
    expect(resolveShortcut(ev("ArrowLeft"))).toBe("seekBack");
    expect(resolveShortcut(ev("ArrowRight", { shiftKey: true }))).toBe(
      "seekForward",
    );
    expect(resolveShortcut(ev("ArrowUp"))).toBe("volumeUp");
    expect(resolveShortcut(ev("J"))).toBe("jumpBack");
    expect(resolveShortcut(ev("Home"))).toBe("toStart");
  });
  it("maps history and save with Ctrl or Cmd", () => {
    expect(resolveShortcut(ev("z", { ctrlKey: true }))).toBe("undo");
    expect(resolveShortcut(ev("Z", { ctrlKey: true, shiftKey: true }))).toBe(
      "redo",
    );
    expect(resolveShortcut(ev("y", { metaKey: true }))).toBe("redo");
    expect(resolveShortcut(ev("s", { ctrlKey: true }))).toBe("save");
  });
  it("does not hijack browser shortcuts", () => {
    expect(resolveShortcut(ev("r", { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(ev("-", { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(ev("w", { ctrlKey: true }))).toBeNull();
  });
  it("maps mask and range shortcuts", () => {
    expect(resolveShortcut(ev("ArrowUp", { altKey: true }))).toBe("nudgeUp");
    expect(resolveShortcut(ev("k", { altKey: true, code: "KeyK" }))).toBe(
      "keyframe",
    );
    expect(resolveShortcut(ev(","))).toBe("shiftEarlier");
    expect(resolveShortcut(ev("]"))).toBe("nextMask");
    expect(resolveShortcut(ev("i"))).toBe("rangeIn");
    expect(resolveShortcut(ev("Escape", { shiftKey: true }))).toBe(
      "rangeClear",
    );
    expect(resolveShortcut(ev("Escape"))).toBe("cancel");
    expect(resolveShortcut(ev("Delete"))).toBe("remove");
    expect(resolveShortcut(ev("+"))).toBe("zoomIn");
    expect(resolveShortcut(ev("?", { shiftKey: true }))).toBe("help");
  });
  it("ignores unknown keys", () => {
    expect(resolveShortcut(ev("q"))).toBeNull();
  });
});
