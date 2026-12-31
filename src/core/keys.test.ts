import { expect, test } from "vitest";
import { compare, type Value } from "../test/tables";

test("a key shown as 00127 finds the text of a CSV", () => {
  const code = (v: number) => ({ v, z: "00000" });
  const book: Value[][] = [
    ["Code", "P"],
    [code(127), 1],
    [code(69000), 2],
  ];
  const text: Value[][] = [
    ["Code", "P"],
    ["00127", 1],
    ["69000", 3],
  ];
  expect(compare(book, text).counts).toEqual({ modified: 1, added: 0, removed: 0, unchanged: 1 });
  expect(compare(text, book).counts).toEqual({ modified: 1, added: 0, removed: 0, unchanged: 1 });
  // One code with a letter in a single file changes nothing for the others.
  const letter: Value[][] = [
    ["Code", "P"],
    [code(127), 1],
    [code(69000), 2],
    ["2A004", 3],
  ];
  expect(compare(book, letter).counts).toMatchObject({ added: 1, removed: 0, unchanged: 2 });
  expect(compare(letter, book).counts).toMatchObject({ added: 0, removed: 1, unchanged: 2 });
  // Two workbooks: 127 is the same code with or without its format.
  const plain: Value[][] = [
    ["Code", "P"],
    [127, 1],
    [69000, 2],
  ];
  expect(compare(book, plain).counts.unchanged).toBe(2);
});
