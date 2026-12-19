import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Popover, Resizer } from "./editorLayout";
import { clamp, defaultLayout, parseLayout } from "./editorLayoutState";

describe("editor layout", () => {
  it("parses stored layout defensively", () => {
    expect(parseLayout(null)).toEqual(defaultLayout);
    expect(parseLayout("{broken")).toEqual(defaultLayout);
    expect(
      parseLayout(
        JSON.stringify({ inspector: false, side: "left", dockHeight: 210.4 }),
      ),
    ).toMatchObject({ inspector: false, side: "left", dockHeight: 210 });
    expect(parseLayout('{"dockHeight":-5,"inspector":"x"}')).toMatchObject({
      dockHeight: null,
      inspector: true,
    });
  });
  it("clamps sizes", () => {
    expect(clamp(5, 10, 20)).toBe(10);
    expect(clamp(50, 10, 20)).toBe(20);
    expect(clamp(50, 30, 20)).toBe(30);
  });
  it("resizes by keyboard and resets on double click", () => {
    const onResize = vi.fn();
    const onReset = vi.fn();
    render(
      <Resizer
        axis="y"
        sign={-1}
        label="Wysokość osi czasu"
        measure={() => 200}
        min={100}
        max={() => 400}
        onResize={onResize}
        onReset={onReset}
      />,
    );
    const handle = screen.getByRole("separator", {
      name: "Wysokość osi czasu",
    });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onResize).toHaveBeenLastCalledWith(216);
    fireEvent.keyDown(handle, { key: "ArrowDown", shiftKey: true });
    expect(onResize).toHaveBeenLastCalledWith(136);
    fireEvent.doubleClick(handle);
    expect(onReset).toHaveBeenCalled();
  });
  it("shrinks one section while growing the other when dragged", () => {
    const onResize = vi.fn();
    render(
      <Resizer
        axis="y"
        sign={-1}
        label="uchwyt"
        measure={() => 200}
        min={100}
        max={() => 400}
        onResize={onResize}
        onReset={() => {}}
      />,
    );
    const handle = screen.getByRole("separator");
    fireEvent.pointerDown(handle, { clientY: 500, button: 0 });
    fireEvent.pointerMove(handle, { clientY: 450 });
    expect(onResize).toHaveBeenLastCalledWith(250);
    fireEvent.pointerMove(handle, { clientY: 100 });
    expect(onResize).toHaveBeenLastCalledWith(400);
  });
  it("popover opens and closes with Escape", () => {
    render(
      <Popover label="Widok" icon={null}>
        <p>Zawartość</p>
      </Popover>,
    );
    expect(screen.queryByText("Zawartość")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Widok" }));
    expect(screen.getByText("Zawartość")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Zawartość")).toBeNull();
  });
});
