import { limits } from "../limits";
import { type Book, CompareError } from "../model";
import { readText } from "./text";
import { readXls, readXlsx } from "./workbook";

/** An encrypted XLSX is an OLE container, like an XLS, with these two streams. */
function isEncryptedPackage(data: ArrayBuffer) {
  return new TextDecoder("utf-16le").decode(data).includes("EncryptedPackage");
}

/** The content decides, not the extension: many programs write text or HTML in a .xls file. */
export async function readFile(data: ArrayBuffer): Promise<Book> {
  if (!data.byteLength) throw new CompareError("empty");
  if (data.byteLength > limits.size) throw new CompareError("size", [String(data.byteLength)]);
  const signature = Array.from(new Uint8Array(data, 0, Math.min(8, data.byteLength)));
  const starts = (...bytes: number[]) => bytes.every((byte, i) => signature[i] === byte);
  if (starts(0x50, 0x4b, 3, 4)) return readXlsx(data);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
    if (isEncryptedPackage(data)) throw new CompareError("encrypted");
    return readXls(data);
  }
  const head = new TextDecoder().decode(data.slice(0, 512)).trimStart();
  if (/^(<(!doctype|html|\?xml|table|meta)|%PDF|\{\\rtf)/i.test(head)) {
    throw new CompareError("unsupported");
  }
  return readText(data);
}
