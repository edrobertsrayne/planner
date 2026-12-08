// Positions a top-layer element beside its trigger, flipping to the other side when it would leave
// the viewport. The element is `position: fixed` (a popover lives in the top layer), so the
// coordinates are viewport coordinates and need no scroll offset.
export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Align = 'start' | 'center' | 'end';

// Where a content of `size` starts along one axis when aligned start, center or end against a
// trigger spanning `start` to `end`.
function alignedStart(align: Align, start: number, end: number, size: number): number {
	switch (align) {
		case 'start':
			return start;
		case 'center':
			return start + (end - start - size) / 2;
		case 'end':
			return end - size;
	}
}

// The side the content goes on: the side asked for, unless it has no room and the opposite one has.
function flippedSide(
	side: Side,
	t: DOMRect,
	c: DOMRect,
	{ gap, vh }: { gap: number; vh: number }
): Side {
	switch (side) {
		case 'bottom':
			return t.bottom + gap + c.height > vh && t.top - gap - c.height >= 0 ? 'top' : 'bottom';
		case 'top':
			return t.top - gap - c.height < 0 && t.bottom + gap + c.height <= vh ? 'bottom' : 'top';
		default:
			return side;
	}
}

export function place(
	content: HTMLElement,
	trigger: HTMLElement,
	{ side = 'bottom', align = 'center', gap = 6 }: { side?: Side; align?: Align; gap?: number }
) {
	const t = trigger.getBoundingClientRect();
	const c = content.getBoundingClientRect();
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	const s = flippedSide(side, t, c, { gap, vh });
	const horizontal = s === 'left' || s === 'right';

	let top: number;
	let left: number;
	if (horizontal) {
		left = s === 'left' ? t.left - gap - c.width : t.right + gap;
		top = alignedStart(align, t.top, t.bottom, c.height);
	} else {
		top = s === 'top' ? t.top - gap - c.height : t.bottom + gap;
		left = alignedStart(align, t.left, t.right, c.width);
	}
	left = Math.min(Math.max(8, left), Math.max(8, vw - c.width - 8));
	top = Math.min(Math.max(8, top), Math.max(8, vh - c.height - 8));
	content.style.top = `${top}px`;
	content.style.left = `${left}px`;
	content.style.setProperty('--trigger-width', `${t.width}px`);
}
