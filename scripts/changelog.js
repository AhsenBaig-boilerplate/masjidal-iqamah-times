// Reads CHANGELOG.md for the site's "What's new". Notes stay plain text; the page draws them as text.

/** [{ version: "1.0.0" or "Unreleased", date, notes: [text] }], in the order of the file. */
export function readChangelog(text) {
  const entries = [];
  for (const line of text.split(/\r?\n/)) {
    const heading = /^## (Unreleased|\d+\.\d+\.\d+)(?: \(([^)]*)\))?\s*$/.exec(line);
    if (heading) entries.push({ version: heading[1], date: heading[2] ?? '', notes: [] });
    else if (/^## /.test(line)) throw new Error(`CHANGELOG.md has a heading that is not a version: "${line}"`);
    else if (entries.length && /^- /.test(line)) entries.at(-1).notes.push(line.slice(2).trim());
  }
  return entries;
}
