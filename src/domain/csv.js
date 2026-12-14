export function serializeCSV(headers, rows) {
  const cell = (value) => {
    let text = String(value ?? '');
    // Prevent spreadsheet apps from interpreting user-entered text as formulas.
    if (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}
