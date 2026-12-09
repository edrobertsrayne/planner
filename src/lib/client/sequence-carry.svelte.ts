// The Sequence tab's drag state: what is carried, where it would land, and the drop the tab writes.
// The engine in `sequence-drag` hit-tests the cards; this holds what the two layouts read between its
// calls, and keeps the placement a grip picks up apart from the Lesson order a drop would change.
import { movedOrder } from '$lib/sequence-order';
import { createSequenceDrag, type DragSnapshot } from './sequence-drag';
import type { SequenceEntry, WeekRow } from '$lib/server/planner';

const AT_REST: DragSnapshot = { ids: [], grabbedId: null, overId: null, point: { x: 0, y: 0 } };

export function createSequenceCarry(options: {
	entries: () => SequenceEntry[];
	weeks: () => WeekRow[];
	// The Lessons a drag on a picked card carries, and whether select mode is on.
	selection: { readonly selectMode: boolean; readonly selectedIds: string[] };
	onDrop: (lessonIds: string[], targetId: string) => void;
	onPlace: (placementId: string, slotKey: string) => void;
}) {
	const entries = $derived(options.entries());
	const order = $derived(entries.map((entry) => entry.lessonId));

	// A drag starts at a grip and uses pointer events, so one path serves a mouse and a finger. The
	// grip has `touch-action: none`; the rest of the card still lets a finger scroll the page. The
	// engine hit-tests the cards on each move and each auto-scroll step, because a Lesson can scroll
	// under a pointer that is still. A fixed Lesson has no grip and no `data-drop`.
	let dragState = $state<DragSnapshot>({ ...AT_REST });
	let carrying = $state<'lesson' | 'placement'>('lesson');
	const drag = createSequenceDrag({
		onChange: (snapshot) => (dragState = snapshot),
		onDrop: (ids, target) => {
			if (carrying === 'placement') options.onPlace(ids[0], target);
			else options.onDrop(ids, target);
		}
	});
	const dragIds = $derived(dragState.ids);
	const overId = $derived(dragState.overId);
	const ghost = $derived(dragState.point);
	const dragging = $derived(dragState.ids.length > 0);
	const dragged = $derived(entries.find((entry) => entry.lessonId === dragState.grabbedId));

	// The Placement in flight and the Slot it is over, or null when a Lesson is carried.
	const placing = $derived.by(() => {
		if (!dragging || carrying !== 'placement') return null;
		const cell = options
			.weeks()
			.flatMap((row) => (row.kind === 'week' ? row.cells : []))
			.find((c) => c.kind === 'placed' && c.placementId === dragState.grabbedId);
		return {
			title: cell?.kind === 'placed' ? (cell.title ?? 'Placement') : 'Placement',
			overKey: overId
		};
	});
	// The new order if the drop happened now, or null when it would do nothing.
	const proposal = $derived(overId && !placing ? movedOrder(order, dragIds, overId) : null);
	// The drop line sits on the side of the target that the Lesson comes from.
	const lineAbove = $derived(!!overId && order.indexOf(overId) < order.indexOf(dragIds[0]));

	function start(event: PointerEvent, lessonId: string) {
		if (dragging || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0))
			return;
		event.preventDefault();
		// A drag on a picked Lesson carries the selection, in its order; any other carries one Lesson.
		const ids =
			options.selection.selectMode && options.selection.selectedIds.includes(lessonId)
				? options.selection.selectedIds
				: [lessonId];
		carrying = 'lesson';
		drag.start(event, ids, lessonId);
	}

	// A grip on a Placement carries it alone, to a Slot that can take it: the cells marked
	// `data-drop-slot`. Nothing about the Sequence's order changes, so there is no preview.
	function startPlacement(event: PointerEvent, placementId: string) {
		if (dragging || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0))
			return;
		event.preventDefault();
		carrying = 'placement';
		drag.start(event, [placementId], placementId, 'dropSlot');
	}

	// Where the drop line sits on a row of the List layout, or null when it is not the target.
	function dropLine(lessonId: string): 'above' | 'below' | null {
		if (!dragging || !proposal || overId !== lessonId) return null;
		return lineAbove ? 'above' : 'below';
	}

	// Getters, not values: a value read here would freeze at the moment the board was built, and the
	// layouts would never see the drag move.
	return {
		get order() {
			return order;
		},
		get dragIds() {
			return dragIds;
		},
		get overId() {
			return overId;
		},
		get ghost() {
			return ghost;
		},
		get dragging() {
			return dragging;
		},
		get dragged() {
			return dragged;
		},
		get placing() {
			return placing;
		},
		get proposal() {
			return proposal;
		},
		start,
		startPlacement,
		move: drag.move,
		end: drag.end,
		dropLine
	};
}
