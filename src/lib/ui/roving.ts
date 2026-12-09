// Roving focus over one list of items: the item a key moves to, or undefined for a key that is not
// a navigation key at all. The lists that share it pass their own next/prev pair — a menu uses the
// vertical pair, tabs the horizontal one — while Home and End mean the ends everywhere.
export function rovingTarget<T>(
	items: readonly T[],
	at: number,
	key: string,
	keys: { next: string; prev: string }
): T | undefined {
	switch (key) {
		case keys.next:
			return items[(at + 1) % items.length];
		case keys.prev:
			return items[(at - 1 + items.length) % items.length];
		case 'Home':
			return items[0];
		case 'End':
			return items.at(-1);
		default:
			return undefined;
	}
}
