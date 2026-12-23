/** Replace the `{name}` marks of a message. An unknown mark stays visible. */
export function fill(message: string, values: Record<string, string>) {
  return message.replace(/\{(\w+)\}/g, (mark, name: string) => values[name] ?? mark);
}
