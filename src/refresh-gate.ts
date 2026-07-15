/**
 * Per-id generation tokens used to invalidate in-flight async refreshes.
 * A refresh captures the token at entry and checks isCurrent after each
 * await; any bump/drop since then makes it stale so it must abort.
 */
export class Generations {
  private gens = new Map<string, number>();

  bump(id: string): number {
    const next = (this.gens.get(id) ?? 0) + 1;
    this.gens.set(id, next);
    return next;
  }

  isCurrent(id: string, gen: number): boolean {
    return this.gens.get(id) === gen;
  }

  // Invalidates all outstanding tokens for id. Increments rather than
  // deletes so a later bump can never reissue a previously handed-out token.
  drop(id: string): void {
    this.bump(id);
  }
}
