type Cell = string | number;

/** Names are typed by participants, so neutralize anything a spreadsheet would run as a formula. */
function cell(value: Cell) {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The byte-order mark makes Excel read Hawaiian characters correctly. */
export function toCsv(header: string[], rows: Cell[][]) {
  return "\uFEFF" + [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
