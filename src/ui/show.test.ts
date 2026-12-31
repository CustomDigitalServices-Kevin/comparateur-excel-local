import { expect, it, test } from "vitest";
import { looksLike, reveal, show } from "./show";

const nbsp = /[\u00a0\u202f]/g;

it.each([
  [{ t: "n", v: 1234.5 }, "1 234,5", "1,234.5"],
  [{ t: "n", v: 0.125, z: "0.0%" }, "12,5 %", "12.5%"],
  [{ t: "n", v: 46016, z: "m/d/yy" }, "25/12/2025", "12/25/2025"],
  [{ t: "n", v: 46016.75, z: "m/d/yy h:mm" }, "25/12/2025 18:00", "12/25/2025 18:00"],
  // A date format can hide a time: it is shown, or two values would look equal.
  [{ t: "n", v: 46016.75, z: "m/d/yy" }, "25/12/2025 18:00", "12/25/2025 18:00"],
  [{ t: "n", v: 60, z: "m/d/yy" }, "60", "60"],
  [{ t: "n", v: 1.5, z: "[h]:mm:ss" }, "36:00", "36:00"],
  [{ t: "n", v: 0.000011574, z: "h:mm:ss" }, "00:00:01", "00:00:01"],
  [{ t: "n", v: 127, z: "00000" }, "00127", "00127"],
  [{ t: "n", v: -12.9, z: '#,##0.00 "$"' }, "-12,9 $", "-$12.9"],
  [{ t: "n", v: 12, z: '0" kg"' }, "12 kg", "12 kg"],
  [{ t: "b", v: true }, "VRAI", "TRUE"],
  [{ t: "b", v: false }, "FAUX", "FALSE"],
  [{ t: "e", v: "#N/A" }, "#N/A", "#N/A"],
  [null, "", ""],
] as const)("shows %j", (cell, fr, en) => {
  expect(show(cell, "fr").replace(nbsp, " ")).toBe(fr);
  expect(show(cell, "en").replace(nbsp, " ")).toBe(en);
});

test("reveals what nobody can see", () => {
  expect(reveal(" a b")).toBe("␣a␣b");
  expect(reveal("a\u00a0b\u200b")).toBe("a[U+00A0]b[U+200B]");
  expect(looksLike("a\u00a0b", "a b\ufeff")).toBe(true);
  expect(looksLike("a b", "a c")).toBe(false);
});
