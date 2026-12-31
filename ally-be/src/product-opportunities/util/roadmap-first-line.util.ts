export function firstLine(text: string): string {
  const line = (text ?? '').trim().split('\n')[0].trim();
  return (line || 'New idea').slice(0, 120);
}
