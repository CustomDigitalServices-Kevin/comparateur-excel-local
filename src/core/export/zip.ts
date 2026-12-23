export interface Entry {
  name: string;
  /** Pieces of text, produced on demand so that a large sheet is never held as one string. */
  content: () => Iterable<string>;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let bits = index;
  for (let i = 0; i < 8; i++) bits = (bits >>> 1) ^ (bits & 1 ? 0xedb88320 : 0);
  return bits;
});

function update(crc: number, bytes: Uint8Array) {
  let next = crc;
  for (const byte of bytes) next = (next >>> 8) ^ (crcTable[(next ^ byte) & 255] ?? 0);
  return next;
}

async function deflate(content: Iterable<string>) {
  const encoder = new TextEncoder();
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const result = new Response(stream.readable).arrayBuffer();
  let crc = -1;
  let size = 0;
  for (const text of content) {
    const bytes = encoder.encode(text);
    crc = update(crc, bytes);
    size += bytes.length;
    await writer.write(bytes);
  }
  await writer.close();
  return { data: await result, crc: (crc ^ -1) >>> 0, size };
}

const utf8Names = 0x0800;
const deflated = 8;
/** 1980-01-01, the first date of the format: the same input gives the same file. */
const firstDate = 0x0021;

/** The 26 bytes shared by the local and the central header, from the version to the extra length. */
function common(
  view: DataView,
  at: number,
  file: Awaited<ReturnType<typeof deflate>>,
  name: number,
) {
  view.setUint16(at, 20, true);
  view.setUint16(at + 2, utf8Names, true);
  view.setUint16(at + 4, deflated, true);
  view.setUint16(at + 8, firstDate, true);
  view.setUint32(at + 10, file.crc, true);
  view.setUint32(at + 14, file.data.byteLength, true);
  view.setUint32(at + 18, file.size, true);
  view.setUint16(at + 22, name, true);
}

function ending(count: number, length: number, offset: number) {
  const view = new DataView(new ArrayBuffer(22));
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, length, true);
  view.setUint32(16, offset, true);
  return view.buffer;
}

export async function zip(entries: Entry[], type: string) {
  const parts: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let length = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const file = await deflate(entry.content());
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    common(local, 4, file, name.length);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    common(central, 6, file, name.length);
    central.setUint32(42, offset, true);
    parts.push(local.buffer, name, file.data);
    directory.push(central.buffer, name);
    offset += 30 + name.length + file.data.byteLength;
    length += 46 + name.length;
  }
  return new Blob([...parts, ...directory, ending(entries.length, length, offset)], { type });
}
