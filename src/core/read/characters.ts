import * as XLSX from "xlsx";

/** The part of the SheetJS container module used here: its own types say `any`. */
interface Container {
  FullPaths: string[];
  FileIndex: { content: Uint8Array }[];
}
interface Packer {
  read: (data: Uint8Array, options: { type: "buffer" }) => Container;
  write: (
    container: Container,
    options: { type: "buffer"; fileType: "zip"; compression: boolean },
  ) => Uint8Array;
}
const packer = XLSX.CFB as Packer;

/** A reference above U+FFFF, such as an emoji: five digits or more in decimal, five in hexadecimal. */
const reference = /&#(?:x([\da-f]{5,})|(\d{5,}));/gi;

/** The text that holds such references, or null. Bytes are searched first: most files have none. */
function rewritten(bytes: Uint8Array) {
  let found = false;
  for (let i = bytes.indexOf(38); i >= 0 && !found; i = bytes.indexOf(38, i + 1)) {
    found = bytes[i + 1] === 35;
  }
  if (!found) return null;
  const text = new TextDecoder().decode(bytes);
  const output = text.replace(reference, (whole, hexadecimal?: string, decimal?: string) => {
    const code = hexadecimal ? Number.parseInt(hexadecimal, 16) : Number(decimal);
    if (code <= 0xffff || code > 0x10ffff) return whole;
    const pair = String.fromCodePoint(code);
    return `&#${String(pair.charCodeAt(0))};&#${String(pair.charCodeAt(1))};`;
  });
  return output === text ? null : new TextEncoder().encode(output);
}

/**
 * SheetJS reads each reference as one 16-bit unit, which breaks emojis and rare ideographs. Written
 * as two units, they come out whole. The file is packed again only when it holds such references.
 */
export function splitCharacters(data: ArrayBuffer, entries: ReadonlyMap<string, Uint8Array>) {
  const changes = new Map<string, Uint8Array>();
  for (const [name, bytes] of entries) {
    const change = /\.xml$/i.test(name) && rewritten(bytes);
    if (change) changes.set("Root Entry/" + name, change);
  }
  if (!changes.size) return data;
  const archive = packer.read(new Uint8Array(data), { type: "buffer" });
  archive.FullPaths.forEach((path, index) => {
    const content = changes.get(path);
    const file = archive.FileIndex[index];
    if (content && file) file.content = content;
  });
  const output = packer.write(archive, { type: "buffer", fileType: "zip", compression: false });
  return new Uint8Array(output).buffer;
}
