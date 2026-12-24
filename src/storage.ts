// úložiště může být v soukromém režimu nebo vloženém rámu zakázané
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // hodnota se jen neuloží
  }
}
