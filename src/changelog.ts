import source from '../CHANGELOG.md?raw';

export interface Release {
  /** Datum a čas vydání, slouží jako označení verze; sloučená starší vydání mají jen datum. */
  date: string;
  changes: string[];
}

/** Vydání od nejnovějšího. */
export function parseChangelog(text: string): Release[] {
  return text.split(/^## /m).slice(1).map((section) => {
    const [date, ...lines] = section.split(/\r?\n/);
    return { date: date.trim(), changes: lines.filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) };
  });
}

export const RELEASES = parseChangelog(source);
