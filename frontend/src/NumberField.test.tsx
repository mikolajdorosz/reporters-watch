import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import { NumberField } from "./NumberField";

function Host({ min }: { min?: number }) {
  const [value, setValue] = useState(1);
  return (
    <NumberField
      label="Czas"
      value={value}
      step={0.01}
      min={min}
      onCommit={(next) => setValue(Math.max(min ?? -Infinity, next))}
    />
  );
}

it("accepts typed values with decimals, clears and clamps", () => {
  render(<Host min={0} />);
  const input = screen.getByLabelText("Czas") as HTMLInputElement;
  input.focus();
  fireEvent.change(input, { target: { value: "1.25" } });
  expect(input.value).toBe("1.25");
  fireEvent.change(input, { target: { value: "" } });
  expect(input.value).toBe("");
  fireEvent.change(input, { target: { value: "-3" } });
  fireEvent.blur(input);
  expect(input).toHaveValue(0);
});

it("moves by ten steps with Shift+Arrow", () => {
  render(<Host />);
  const input = screen.getByLabelText("Czas");
  input.focus();
  fireEvent.keyDown(input, { key: "ArrowUp", shiftKey: true });
  expect(input).toHaveValue(1.1);
  fireEvent.keyDown(input, { key: "ArrowDown", shiftKey: true });
  expect(input).toHaveValue(1);
});
