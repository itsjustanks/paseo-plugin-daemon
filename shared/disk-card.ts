// Copy a measured snapshot into an agent reply without requiring a second filesystem scan.
type Reading = { name: string; allocated: number; measured: boolean; partial: boolean };
export function diskCard(entries: readonly Reading[], partial: boolean) {
  const rows = entries.slice().sort((a, b) => b.allocated - a.allocated || a.name.localeCompare(b.name)).slice(0, 12)
    .map(row => [row.name, String(row.allocated), row.partial || partial ? "Lower bound" : row.measured ? "Measured" : "Metadata only"]);
  // Keep filenames inside quoted strings, even if one contains a Markdown fence or line separator.
  const data = JSON.stringify(rows).replaceAll("`", "\\u0060").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  return 'Card("Disk usage", [Table(["Entry", "Allocated bytes", "Coverage"], ' + data + ')])';
}
