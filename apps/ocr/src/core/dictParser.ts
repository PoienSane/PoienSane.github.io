export function splitDictText(text: string): string[] {
  const chars = text.split(/\r?\n/)
  if (chars[chars.length - 1] === '') chars.pop()
  return chars
}
