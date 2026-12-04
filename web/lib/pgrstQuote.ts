// web/lib/pgrstQuote.ts — make typed text safe inside a PostgREST filter STRING (`.or('name.ilike.<value>,…')`).
//
// The guild lead, 2026-12-04: "do these search fields prune for malicious sql injection or prompt inputs?" Values passed
// to `.eq()` / `.ilike()` are sent as parameters and are safe as they are. A value written INTO an `.or()` string is read
// as filter syntax (commas, parentheses, dots). Wrapping it in double quotes makes PostgREST read it as one literal;
// inside the quotes `"` and `\` are escaped.
// (A wildcard the caller wants, `%`, stays a wildcard: quoting does not change ilike's pattern rules.)
export function pgrstQuote(value: string): string {
  return '"' + String(value).replace(/["\\]/g, (c) => '\\' + c) + '"';
}
