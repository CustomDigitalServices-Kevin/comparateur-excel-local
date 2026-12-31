import { type Canonical, defaultOptions, isDate } from "./canonical";
import { type ColumnReaders, columnReaders, keyReaders } from "./compare";
import type { Pairing, Table } from "./table";

/** Values of a column as whole numbers, the same on both sides. An empty cell is 0. */
interface Codes {
  old: Int32Array;
  new: Int32Array;
}

interface Candidate {
  keys: number[];
  codes: Codes;
  matched: number;
  score: number;
}

const measure =
  /\b(prix|price|montant|amount|total|qte|quantite|quantity|qty|stock|ca|solde|balance|cout|cost|tva|vat|remise|discount|valeur|value|pu|taux|rate|poids|weight|salaire|salary|marge|margin|ventes|sales|revenue|nombre|nb|count|unite|unites|units|heures|hours|duree|duration)\b/;
const identifier =
  /\b(ref|reference|code|id|sku|ean|gtin|matricule|numero|cle|key|identifiant|(number|no)(?! of\b))\b/;
/** Many rows share a town: such a column is seldom a key, even when it is unique in a short list. */
const place = /\b(postal|postcode|zip|cp|ville|city|town|pays|country|region|departement)\b/;

/** Lower case without accents, so that a word is found whatever its writing. */
const simple = (name: string) =>
  name
    .replace(/\bn\s*[°º]/giu, "numero ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[_\W]+/g, " ")
    .toLowerCase();

/** An amount is a poor key even when it is unique, and so may be any number without a clear name. */
function weightOf(name: string, table: Table, { pair, read }: ColumnReaders) {
  if (measure.test(name)) return identifier.test(name) ? 1 : 0.4;
  if (place.test(name)) return 0.8;
  if (identifier.test(name)) return 1.2;
  const sample = table.rows.slice(0, 50).map(({ cells }) => read[1](cells[pair.new] ?? null));
  if (sample.some((value) => typeof value === "number")) return 0.7;
  // A date can be unique by chance, but it seldom names a row on its own.
  return sample.some((value) => typeof value === "string" && isDate(value)) ? 0.5 : 1;
}

function encode(old: Table, next: Table, column: ColumnReaders): Codes {
  const known = new Map<Canonical, number>([[null, 0]]);
  const read = keyReaders(old, next, column);
  const side = (table: Table, index: number, of: 0 | 1) =>
    Int32Array.from(table.rows, ({ cells }) => {
      const value = read[of](cells[index] ?? null);
      const code = known.get(value) ?? known.size;
      known.set(value, code);
      return code;
    });
  return { old: side(old, column.pair.old, 0), new: side(next, column.pair.new, 1) };
}

/** Codes of two columns taken together. */
function join(a: Codes, b: Codes): Codes {
  const known = new Map<number, number>([[0, 0]]);
  const side = (x: Int32Array, y: Int32Array) =>
    x.map((value, row) => {
      const both = value * 2 ** 22 + (y[row] ?? 0);
      const code = known.get(both) ?? known.size;
      known.set(both, code);
      return code;
    });
  return { old: side(a.old, b.old), new: side(a.new, b.new) };
}

/** Rows whose key is there once on each side. */
function match({ old, new: next }: Codes): [number, number][] {
  const index = (codes: Int32Array) => {
    const rows = new Map<number, number>();
    codes.forEach((code, row) => rows.set(code, rows.has(code) ? -1 : row));
    return rows;
  };
  const before = index(old);
  const pairs: [number, number][] = [];
  for (const [code, row] of index(next)) {
    const other = before.get(code) ?? -1;
    if (code !== 0 && row >= 0 && other >= 0) pairs.push([other, row]);
  }
  return pairs;
}

/** Share of the other cells that stay equal, on 400 rows at most. */
function agreement(pairs: [number, number][], columns: Codes[], keys: number[]) {
  const step = Math.max(1, Math.floor(pairs.length / 400));
  let [equal, total] = [0, 0];
  for (let position = 0; position < pairs.length; position += step) {
    const [old = 0, next = 0] = pairs[position] ?? [];
    columns.forEach((codes, index) => {
      if (keys.includes(index)) return;
      total++;
      if (codes.old[old] === codes.new[next]) equal++;
    });
  }
  return total ? equal / total : 1;
}

function evaluate(keys: number[], codes: Codes, columns: Codes[], weight: number): Candidate {
  const pairs = match(codes);
  const score = pairs.length * (0.3 + 0.7 * agreement(pairs, columns, keys)) * weight;
  return { keys, codes, matched: pairs.length, score };
}

const best = <T extends Candidate>(list: T[]) =>
  list.reduce<T | null>((top, item) => (top && top.score >= item.score ? top : item), null);

/** Adds one column at a time, up to three, while it pairs clearly more rows. */
function combine(
  single: Candidate & { weight: number },
  columns: Codes[],
  usable: number[],
  rows: number,
) {
  // An amount that is unique by chance does not stop the search.
  if (single.weight >= 1 && single.matched >= rows * 0.9) return single;
  let kept: Candidate = single;
  let from = usable.map((index) => ({ keys: [index], codes: columns[index] }));
  for (let size = 2; size <= 3 && (kept === single || kept.matched < rows * 0.9); size++) {
    const longer = from.flatMap(({ keys, codes }) =>
      usable
        .filter((index) => index > Math.max(...keys))
        .flatMap((index) => {
          const other = columns[index];
          return codes && other ? [evaluate([...keys, index], join(codes, other), columns, 1)] : [];
        }),
    );
    const top = best(longer);
    if (!top) break;
    if (top.score > kept.score * 1.5) kept = top;
    from = [top];
  }
  return kept;
}

/**
 * The columns that pair the most rows while leaving their other cells the most alike: a price can
 * be unique too, but it then pairs rows that have nothing in common.
 */
export function suggestKey(old: Table, next: Table, { shared }: Pairing): number[] {
  // Identifiers come first in practice, so a very wide table is not read in full.
  const readers = columnReaders(old, next, shared.slice(0, 20), defaultOptions);
  const columns = readers.map((column) => encode(old, next, column));
  const names = readers.map(({ pair }) => simple(pair.name));
  const isMeasure = (name: string) => measure.test(name) && !identifier.test(name);
  const single = best(
    readers.flatMap((column, index) => {
      const codes = columns[index];
      if (!codes) return [];
      const weight = weightOf(names[index] ?? "", next, column);
      // The left column wins when two of them are nearly as good.
      return { ...evaluate([index], codes, columns, weight * (1 - index / 500)), weight };
    }),
  );
  if (!single) return [];
  const usable = names.flatMap((name, index) => (isMeasure(name) ? [] : [index])).slice(0, 7);
  return combine(single, columns, usable, Math.min(old.rows.length, next.rows.length)).keys;
}
