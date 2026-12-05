import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PAIR_BAND } from '../src/lib/drag';
import { aim, type Print } from '../src/lib/sheet-drag';

/** Prints 36 px wide, 6 px apart, from x = 100: a, b, c, d. */
const WIDTH = 36;
const GAP = 6;
const ids = ['a', 'b', 'c', 'd'];
const prints: Print[] = ids.map((id, i) => ({ id, left: 100 + i * (WIDTH + GAP), width: WIDTH }));
const at = (id: string, fraction: number) => {
  const p = prints.find((q) => q.id === id)!;
  return p.left + p.width * fraction;
};
const always = () => true;
const never = () => false;

describe('aim', () => {
  it('pairs with a print when over its middle', () => {
    expect(aim(at('c', 0.5), prints, 'a', always)).toEqual({ kind: 'pair', onto: 'c' });
  });

  it('pairs only with a print it can pair with', () => {
    const canPair = (id: string, onto: string) => onto !== 'c';
    expect(aim(at('c', 0.5), prints, 'a', canPair)).toBeNull();
    expect(aim(at('d', 0.5), prints, 'a', canPair)).toEqual({ kind: 'pair', onto: 'd' });
  });

  it('asks about the pair the right way round: the dragged print onto the one under it', () => {
    const asked: [string, string][] = [];
    aim(at('b', 0.5), prints, 'd', (id, onto) => (asked.push([id, onto]), true));
    expect(asked).toEqual([['d', 'b']]);
  });

  it('does nothing over the dragged print itself', () => {
    for (const f of [0, 0.1, 0.5, 0.9, 1]) expect(aim(at('b', f), prints, 'b', always)).toBeNull();
  });

  it('moves before a print near its leading edge, and after it near its trailing edge', () => {
    expect(aim(at('c', 0.1), prints, 'a', never)).toEqual({ kind: 'move', to: 1, edge: prints[2]!.left, side: 'before' });
    expect(aim(at('c', 0.9), prints, 'a', never)).toEqual({ kind: 'move', to: 2, edge: prints[2]!.left + WIDTH, side: 'after' });
    expect(aim(at('b', 0.1), prints, 'd', never)).toEqual({ kind: 'move', to: 1, edge: prints[1]!.left, side: 'before' });
    expect(aim(at('b', 0.9), prints, 'd', never)).toEqual({ kind: 'move', to: 2, edge: prints[1]!.left + WIDTH, side: 'after' });
  });

  it('does nothing for a move that would leave it where it is', () => {
    // Just after the print before it, or just before the print after it.
    expect(aim(at('a', 0.9), prints, 'b', never)).toBeNull();
    expect(aim(at('c', 0.1), prints, 'b', never)).toBeNull();
  });

  it('takes the nearest print in the gap between two', () => {
    const gap = prints[1]!.left + WIDTH + 1;
    expect(aim(gap, prints, 'd', never)).toMatchObject({ kind: 'move', edge: prints[1]!.left + WIDTH, side: 'after' });
  });

  it('moves to either end past the first or last print', () => {
    expect(aim(0, prints, 'c', never)).toEqual({ kind: 'move', to: 0, edge: prints[0]!.left, side: 'before' });
    expect(aim(2000, prints, 'a', never)).toEqual({ kind: 'move', to: 3, edge: prints[3]!.left + WIDTH, side: 'after' });
  });

  it('does nothing without the dragged print, or with no prints at all', () => {
    expect(aim(at('a', 0.5), prints, 'gone', always)).toBeNull();
    expect(aim(100, [], 'a', always)).toBeNull();
  });

  it('pairs across exactly the middle PAIR_BAND of a print, as the list does', () => {
    const edge = (1 - PAIR_BAND) / 2;
    expect(aim(at('c', edge + 0.01), prints, 'a', always)).toMatchObject({ kind: 'pair' });
    expect(aim(at('c', 1 - edge - 0.01), prints, 'a', always)).toMatchObject({ kind: 'pair' });
    expect(aim(at('c', edge - 0.01), prints, 'a', always)).toMatchObject({ kind: 'move' });
    expect(aim(at('c', 1 - edge + 0.01), prints, 'a', always)).toMatchObject({ kind: 'move' });
  });

  it('always lands a move somewhere real and never on the same place', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.nat(), fc.double({ min: -100, max: 1000, noNaN: true }), (count, pick, x) => {
        const row = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, left: i * (WIDTH + GAP), width: WIDTH }));
        const from = pick % count;
        const result = aim(x, row, `p${from}`, never);
        if (result === null) return;
        expect(result.kind).toBe('move');
        if (result.kind !== 'move') return;
        expect(result.to).toBeGreaterThanOrEqual(0);
        expect(result.to).toBeLessThan(count);
        expect(result.to).not.toBe(from);
      }),
    );
  });

  it('puts the dragged print right beside the print it was dropped by', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 12 }), fc.nat(), fc.nat(), fc.boolean(), (count, a, b, leading) => {
        const row = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, left: i * (WIDTH + GAP), width: WIDTH }));
        const from = a % count;
        const by = b % count;
        if (by === from) return;
        const result = aim(row[by]!.left + WIDTH * (leading ? 0.05 : 0.95), row, `p${from}`, never);
        if (result === null) return;
        // Replay the move and check the neighbour.
        const order = row.map((p) => p.id);
        const [moved] = order.splice(from, 1);
        order.splice((result as { to: number }).to, 0, moved!);
        const i = order.indexOf(`p${from}`);
        expect(order[leading ? i + 1 : i - 1]).toBe(`p${by}`);
      }),
    );
  });
});
