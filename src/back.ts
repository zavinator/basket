/**
 * Tlačítko Zpět se vrací hrou, místo aby ji rovnou zavřelo. V historii prohlížeče je tolik kroků, kolik ukazuje `level`
 * (0 je hlavní menu, odtud už se odchází); `stepBack` se vrátí o jeden. Vrácená funkce se volá po každé změně obrazovky.
 * Kroky se přidávají dopředu při klepnutí, protože ty přidané až po stisku Zpět Chrome přeskakuje.
 */
export function followBack(level: () => number, stepBack: () => void): () => void {
  const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0;
  /** Historie se právě vrací sama, protože hráč odešel tlačítkem ve hře. */
  let moving = false;
  const align = () => {
    if (moving) return;
    for (let i = depth() + 1; i <= level(); i++) history.pushState({ depth: i }, '');
    if (depth() > level()) {
      moving = true;
      history.go(level() - depth());
    }
  };
  addEventListener('popstate', () => {
    if (!moving) while (level() > depth()) stepBack();
    moving = false;
    align();
  });
  // víc změn najednou se srovná až po poslední z nich
  return () => queueMicrotask(align);
}
