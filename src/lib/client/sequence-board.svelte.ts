// The Sequence tab's board: what is selected, the drag in flight and the layout it previews, and
// the inline Add Lesson field. The tab creates it and hands the one object to both layouts; they
// only draw. The Move write and the Remove confirm stay with the tab.
import { createSequenceCarry } from './sequence-carry.svelte';
import { createSequenceSelection } from './sequence-selection.svelte';
import { SvelteMap } from 'svelte/reactivity';
import {
	layOutSequence,
	movableSlotKeys,
	previewDiff,
	type SequenceLayout
} from '$lib/sequence-layout';
import type { SequenceResult } from '$lib/sequence-text';
import type { SequenceEntry, WeekRow } from '$lib/server/planner';

export interface SequenceBoardOptions {
	// The page's own props, read as getters: they can change under a board that is already built.
	entries: () => SequenceEntry[];
	weeks: () => WeekRow[];
	// The last write's outcome: the Lessons to ring and the old dates to say.
	result: () => SequenceResult | null;
	// A drop: the Lessons to move, and the target Lesson whose place they take. The tab writes it.
	onDrop: (lessonIds: string[], targetId: string) => void;
	// A Placement dropped on a Slot: the Placement and the Slot's key, `date|period`.
	onPlace: (placementId: string, slotKey: string) => void;
	// × or the select bar's Remove: the Lessons the confirm dialog asks about.
	onRemove: (entries: SequenceEntry[]) => void;
}

// The board both layouts draw from. Read-only views of its state; the methods are the only way to
// move it.
export interface SequenceBoard {
	readonly selectMode: boolean;
	readonly selectedIds: string[];
	readonly chosen: SequenceEntry[];
	readonly refusal: string | null;
	toggleSelect: () => void;
	endSelect: () => void;
	selectTopic: (topicId: string) => void;
	tap: (event: MouseEvent, entry: SequenceEntry) => void;
	forget: (lessonIds: string[]) => void;
	readonly adding: { row: number | 'tab'; afterLessonId: string | null } | null;
	openAdd: (row: number | 'tab', afterLessonId: string | null) => void;
	closeAdd: () => void;
	readonly dragIds: string[];
	readonly overId: string | null;
	readonly ghost: { x: number; y: number };
	readonly dragging: boolean;
	readonly dragged: SequenceEntry | undefined;
	start: (event: PointerEvent, lessonId: string) => void;
	startPlacement: (event: PointerEvent, placementId: string) => void;
	// The Placement being dragged and the Slot key under it, or null when none is in flight.
	readonly placing: { title: string; overKey: string | null } | null;
	move: (event: PointerEvent) => void;
	end: (drop: boolean) => void;
	dropLine: (lessonId: string) => 'above' | 'below' | null;
	readonly layout: SequenceLayout;
	readonly resting: SequenceLayout;
	readonly changing: Set<string>;
	readonly pastEnd: string[];
	readonly order: string[];
	readonly ringed: string[];
	readonly was: Map<string, string | null>;
	remove: (entry: SequenceEntry) => void;
}

export function createSequenceBoard(options: SequenceBoardOptions): SequenceBoard {
	const entries = $derived(options.entries());
	const ringed = $derived(options.result()?.ringed ?? []);
	// Each Lesson whose first Slot changed in the last write, with its old date.
	const was = $derived(
		new SvelteMap((options.result()?.changed ?? []).map((change) => [change.lessonId, change.was]))
	);

	const selection = createSequenceSelection(options.entries);

	// Add Lesson's inline title field: `row` is the place it opens (the toolbar's, or a week row),
	// `afterLessonId` the Lesson the new one follows (none: the first untaught place).
	let adding = $state<{ row: number | 'tab'; afterLessonId: string | null } | null>(null);

	const carry = createSequenceCarry({
		entries: options.entries,
		weeks: options.weeks,
		selection,
		onDrop: options.onDrop,
		onPlace: options.onPlace
	});

	// By week: the Slots stay, and the Lessons that can still move go through them, as the order
	// lies now or, during a drag, as the drop would put them. Each Lesson that changes Slot is
	// outlined.
	const parts = $derived(new SvelteMap(entries.map((entry) => [entry.lessonId, entry.parts])));
	const slotKeys = $derived(movableSlotKeys(options.weeks()));
	const resting = $derived(layOutSequence(carry.order, parts, slotKeys));
	const layout = $derived(
		carry.proposal ? layOutSequence(carry.proposal, parts, slotKeys) : resting
	);
	const diff = $derived(previewDiff(resting, layout, carry.order));
	const changing = $derived(diff.changing);
	// The Lessons past the end of the year stay listed during a drag, so the card under a finger
	// is never removed; one that the drop would push out joins them.
	const pastEnd = $derived(diff.pastEndShown);

	function openAdd(row: number | 'tab', afterLessonId: string | null) {
		adding = { row, afterLessonId };
	}

	function closeAdd() {
		adding = null;
	}

	function remove(entry: SequenceEntry) {
		options.onRemove([entry]);
	}

	return {
		// Selection.
		get selectMode() {
			return selection.selectMode;
		},
		get selectedIds() {
			return selection.selectedIds;
		},
		get chosen() {
			return selection.chosen;
		},
		get refusal() {
			return selection.refusal;
		},
		toggleSelect: selection.toggleSelect,
		endSelect: selection.endSelect,
		selectTopic: selection.selectTopic,
		tap: selection.tap,
		forget: selection.forget,
		// Add Lesson.
		get adding() {
			return adding;
		},
		openAdd,
		closeAdd,
		// Drag.
		get dragIds() {
			return carry.dragIds;
		},
		get overId() {
			return carry.overId;
		},
		get ghost() {
			return carry.ghost;
		},
		get dragging() {
			return carry.dragging;
		},
		get dragged() {
			return carry.dragged;
		},
		start: carry.start,
		startPlacement: carry.startPlacement,
		get placing() {
			return carry.placing;
		},
		move: carry.move,
		end: carry.end,
		dropLine: carry.dropLine,
		// Preview.
		get layout() {
			return layout;
		},
		get resting() {
			return resting;
		},
		get changing() {
			return changing;
		},
		get pastEnd() {
			return pastEnd;
		},
		get order() {
			return carry.order;
		},
		// The last write.
		get ringed() {
			return ringed;
		},
		get was() {
			return was;
		},
		// The confirm dialog's request.
		remove
	};
}
