import { expect, it, test } from "vitest";
import { type Canonical, defaultOptions, type Options, readers } from "./canonical";
import type { Cell } from "./model";

const cell = (value: string | number | boolean | null): Cell => {
  if (typeof value === "string") return { t: "s", v: value };
  if (typeof value === "number") return { t: "n", v: value };
  return value === null ? null : { t: "b", v: value };
};

/** Canonical values of the first cell on each side, read with the rest of both columns. */
function read(
  old: (string | number | boolean | null)[],
  next: (string | number | boolean | null)[],
  changes: Partial<Options> = {},
): [Canonical, Canonical] {
  const [a, b] = [old.map(cell), next.map(cell)];
  const [pair] = readers([{ old: a, new: b }], { ...defaultOptions, ...changes });
  if (!pair) throw new Error("Missing readers");
  return [pair[0](a[0] ?? null), pair[1](b[0] ?? null)];
}
const same = (...args: Parameters<typeof read>) => {
  const [a, b] = read(...args);
  return a === b;
};

test("a number equals the same number stored as text, in any clear notation", () => {
  for (const text of [
    "1234.5",
    "1234,5",
    "1 234,50",
    "1\u202f234,5",
    "1.234,50",
    "1,234.50",
    " 1234.5 ",
  ]) {
    expect(same([1234.5], [text]), text).toBe(true);
  }
  expect(same([1234.5], ["1234.6"])).toBe(false);
  expect(same([1234.5], ["1234,5"], { readText: false })).toBe(false);
  expect(same([-3], ["-3"])).toBe(true);
});

it.each([
  ["a code that lost its zeros", 127, "00127"],
  ["a phone number", 33639980001, "+33639980001"],
  ["a unit", 12, "12 kg"],
  ["a number beyond 15 digits", 1234567890123456, "1234567890123456"],
  ["a boolean", true, "TRUE"],
])("keeps %s apart", (_, value, text) => {
  expect(same([value], [text])).toBe(false);
});

test("reads 1,234 only when the column proves its notation", () => {
  // Nothing tells whether 1,234 is 1.234 or 1234: it stays a text.
  expect(read([1234], ["1,234"])).toEqual([1234, "1,234"]);
  expect(read([1234], ["1,234", "0.5"])).toEqual([1234, 1234]);
  expect(read([1.234], ["1,234", "0,5"])).toEqual([1.234, 1.234]);
  // The other side gives the notation of a side without proof.
  expect(read(["1,234", "0,5"], ["1,234"])).toEqual([1.234, 1.234]);
  // Each side has its own notation.
  expect(read(["1,234", "0,5"], ["1.234", "0.5"])).toEqual([1.234, 1.234]);
  // A side that contradicts itself proves nothing, and equal texts stay equal.
  expect(read(["1,234", "0,5", "0.5"], ["1,234", "0,5"])).toEqual(["1,234", "1,234"]);
});

test("a column without proof follows the other columns of its file", () => {
  const text = (...list: string[]) => list.map(cell);
  const read = (old: Cell[][], next: Cell[][]) => {
    const pairs = old.map((cells, index) => ({ old: cells, new: next[index] ?? [] }));
    const [first] = readers(pairs, defaultOptions);
    return [first?.[0](old[0]?.[0] ?? null), first?.[1](next[0]?.[0] ?? null)];
  };
  const typed = [cell(2500)];
  expect(read([text("2,500"), text("0.45")], [typed, typed])).toEqual([2500, 2500]);
  expect(read([text("2,500"), text("0,45")], [typed, typed])).toEqual([2.5, 2500]);
  // A file that uses both notations proves nothing.
  expect(read([text("2,500"), text("0,45", "0.45")], [typed, typed])).toEqual(["2,500", 2500]);
});

test("a side reads its own file before the other side", () => {
  const read = (old: string[][], next: string[][]) => {
    const pairs = old.map((list, index) => ({
      old: list.map(cell),
      new: (next[index] ?? []).map(cell),
    }));
    const [first] = readers(pairs, defaultOptions);
    return [first?.[0](cell(old[0]?.[0] ?? null)), first?.[1](cell(next[0]?.[0] ?? null))];
  };
  // The old file writes 12,50, so its 1,234 is 1.234 even when the new column writes 2.5.
  expect(read([["1,234"], ["12,50"]], [["1234", "2.5"], ["12.50"]])).toEqual([1.234, 1234]);
  expect(read([["1,234"], ["12,50"]], [["1.234", "2.5"], ["12.50"]])).toEqual([1.234, 1.234]);
  const [day, month] = read(
    [["02/01/2026"], ["25/12/2025"]],
    [["02/01/2026", "01/25/2026"], ["12/25/2025"]],
  );
  // January 2 against February 1.
  expect([day, month]).toEqual([46024, 46054]);
});

test("compares dates by value, as numbers, ISO texts or local texts", () => {
  // December 25, 2025 is 39448 + 6568 days after January 1, 2008.
  expect(read([46016], ["2025-12-25"])).toEqual([46016, 46016]);
  expect(same([46016], ["25/12/2025"])).toBe(true);
  expect(same([46016], ["12/25/2025"])).toBe(true);
  expect(same([46016.75], ["25.12.2025 18:00"])).toBe(true);
  expect(same([46016.75], ["2025-12-25T18:00:00.000"])).toBe(true);
  expect(same(["2025-12-25 10:00:00.900"], ["2025-12-25 10:00:00.100"])).toBe(false);
  expect(same(["2025-12-25 10:00:00.5"], ["2025-12-25 10:00:00.500"])).toBe(true);
  // January 2 or February 1: only another date of the column can tell. January 2, 2026 is 46024.
  expect(read([46024], ["02/01/2026"])).toEqual([46024, "02/01/2026"]);
  expect(read([46024], ["02/01/2026", "25/12/2025"])).toEqual([46024, 46024]);
  expect(read([46024], ["01/02/2026", "12/25/2025"])).toEqual([46024, 46024]);
  // January 1 reads the same way in both orders.
  expect(read([46023], ["01/01/2026"])).toEqual([46023, 46023]);
});

it.each(["2025-02-30", "31/04/2025", "2025-13-01", "2025-12-25 24:00", "1899-12-31"])(
  "leaves the impossible date %s as text",
  (text) => {
    expect(read([text], [text])).toEqual([text, text]);
  },
);

test("ignores the noise of binary fractions but no real digit", () => {
  expect(same([0.1 + 0.2], [0.3])).toBe(true);
  expect(same([0.12345678901234], [0.12345678901235])).toBe(false);
  expect(same([-0], [0])).toBe(true);
});

test("applies the case and space options, and only them", () => {
  expect(same(["Vis"], ["VIS"])).toBe(false);
  expect(same(["Vis"], ["VIS"], { ignoreCase: true })).toBe(true);
  expect(same(["Vis"], [" Vis\u00a0"])).toBe(true);
  expect(same(["Vis"], ["Vis "], { trim: false })).toBe(false);
  expect(same(["Vis  A"], ["Vis A"])).toBe(false);
  expect(read(["  "], [null])).toEqual([null, null]);
});

test("does not see a change in the way an accent or a line break is stored", () => {
  expect(same(["e\u0301t\u00e9"], ["\u00e9t\u00e9"])).toBe(true);
  expect(same(["a\r\nb"], ["a\nb"])).toBe(true);
});
