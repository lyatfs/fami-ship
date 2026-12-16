const IDENT = /^[a-z_]+$/;

// Numbering as code() in fami-ship/dist/core.js: prefix + (highest running number of any existing code) + 1, at least 3 digits.
// The running number is every digit after the date stamp (VD/K codes carry yyyymmdd), so it keeps counting past 999.
export async function nextCode(client, table, column, prefix) {
  if (!IDENT.test(table) || !IDENT.test(column)) throw new Error('invalid identifier');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [table]);
  const stamp = prefix.replace(/[^0-9]/g, '').length;
  const { rows } = await client.query(
    `SELECT coalesce(max(nullif(substring(regexp_replace(${column}, '[^0-9]', '', 'g') from $1::int), '')::bigint), 0) AS n FROM ${table}`, [stamp + 1]);
  return prefix + String(rows[0].n + 1).padStart(3, '0');
}

// yyyymmdd in Vietnam time, used by shipment and parcel codes.
export function vnStamp(date = new Date()) {
  return new Date(date.valueOf() + 7 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
}
