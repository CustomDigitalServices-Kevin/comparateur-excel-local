import { expect, it, test } from "vitest";
import { type Canonical, defaultOptions, type Options, readersOf } from "./canonical";
import { toSerial } from "./formats";
import type { Cell } from "./model";

type Value = string | number | boolean | null | Date;

/** A Date stands for a cell with a date format. */
const cell = (value: Value): Cell => {
  if (value instanceof Date) return { t: "n", v: toSerial(value.getTime()), z: "dd/mm/yyyy" };
  if (typeof value === "string") return { t: "s", v: value };
  if (typeof value === "number") return { t: "n", v: value };
  return value === null ? null : { t: "b", v: value };
};
const day = (text: string) => new Date(text + (text.includes("T") ? "Z" : "T00:00Z"));

/** Canonical values of the first cell on each side, read with the rest of both columns. */
function read(old: Value[], next: Value[], changes: Partial<Options> = {}): [Canonical, Canonical] {
  const [a, b] = [old.map(cell), next.map(cell)];
  const pair = readersOf({ old: a, new: b }, { ...defaultOptions, ...changes });
  return [pair.read[0](a[0] ?? null), pair.read[1](b[0] ?? null)];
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

test("reads 1,234 only when its own column proves its notation", () => {
  // Nothing tells whether 1,234 is 1.234 or 1234: it stays a text.
  expect(read([1234], ["1,234"])).toEqual([1234, "1,234"]);
  expect(read([1234], ["1,234", "0.5"])).toEqual([1234, 1234]);
  expect(read([1.234], ["1,234", "0,5"])).toEqual([1.234, 1.234]);
  // Each side has its own notation.
  expect(read(["1,234", "0,5"], ["1.234", "0.5"])).toEqual([1.234, 1.234]);
  // One side cannot lend its proof to the other: both keep their doubtful texts.
  expect(read(["1,5", "0,25"], ["1,500"])).toEqual([1.5, "1,500"]);
  expect(read(["1,234", "0,5"], ["1,234"])).toEqual(["1,234", "1,234"]);
  // A side that contradicts itself proves nothing, and equal texts stay equal.
  expect(read(["1,234", "0,5", "0.5"], ["1,234", "0,5"])).toEqual(["1,234", "1,234"]);
});

test("reads the doubtful texts as the user says, never against a proof", () => {
  expect(read([1234], ["1,234"], { decimal: "point" })).toEqual([1234, 1234]);
  expect(read([1.234], ["1,234"], { decimal: "comma" })).toEqual([1.234, 1.234]);
  expect(read(["1,234", "0,5"], ["1,234"], { decimal: "point" })).toEqual([1.234, 1234]);
  expect(same([day("2026-01-02")], ["02/01/2026"], { order: "DMY" })).toBe(true);
  expect(same([day("2026-02-01")], ["02/01/2026"], { order: "MDY" })).toBe(true);
});

test("names a doubtful text only when nothing settles it", () => {
  const unsure = (old: Value[], next: Value[]) =>
    readersOf({ old: old.map(cell), new: next.map(cell) }, defaultOptions).unsure;
  expect(unsure(["1,234"], [1234])).toEqual({ number: "1,234", date: null });
  expect(unsure(["1,234", "0,5"], [1234])).toEqual({ number: null, date: null });
  expect(unsure(["a"], ["02/01/2026"])).toEqual({ number: null, date: "02/01/2026" });
  expect(unsure(["01/01/2026"], ["02/01/2026", "25/12/2025"])).toEqual({
    number: null,
    date: null,
  });
});

test("an exact reader keeps the numbers that are not plainly written", () => {
  const { exact } = readersOf({ old: [], new: [] }, defaultOptions);
  const values = ["12.1", "12,1", "12.10", "1 234", "1234", "2025-12-25"].map((v) =>
    exact[0](cell(v)),
  );
  expect(values).toEqual([12.1, 12.1, "12.10", "1 234", 1234, expect.stringContaining("46016")]);
});

test("compares dates by value, as dates, ISO texts or local texts", () => {
  const christmas = day("2025-12-25");
  for (const text of ["2025-12-25", "25/12/2025", "12/25/2025"]) {
    expect(same([christmas], [text]), text).toBe(true);
  }
  expect(same([day("2025-12-25T18:00")], ["25.12.2025 18:00"])).toBe(true);
  expect(same([day("2025-12-25T18:00")], ["2025-12-25T18:00:00.000"])).toBe(true);
  expect(same(["2025-12-25 10:00:00.900"], ["2025-12-25 10:00:00.100"])).toBe(false);
  expect(same(["2025-12-25 10:00:00.5"], ["2025-12-25 10:00:00.500"])).toBe(true);
  expect(same([day("2026-01-15T14:30")], ["1/15/2026 2:30 PM"])).toBe(true);
  expect(same([day("2026-01-15T14:30")], ["1/15/2026 2:30 AM"])).toBe(false);
  // January 2 or February 1: only another date of the column can tell.
  const second = day("2026-01-02");
  expect(same([second], ["02/01/2026"])).toBe(false);
  expect(same([second], ["02/01/2026", "25/12/2025"])).toBe(true);
  expect(same([second], ["01/02/2026", "12/25/2025"])).toBe(true);
  // January 1 reads the same way in both orders.
  expect(same([day("2026-01-01")], ["01/01/2026"])).toBe(true);
});

test("a plain number is not a date", () => {
  // 46016 is the number behind December 25, 2025, but this cell shows 46016.
  expect(same([46016], ["25/12/2025"])).toBe(false);
  expect(same([46016], ["46016"])).toBe(true);
  expect(same([day("2025-12-25")], ["46016"])).toBe(false);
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
