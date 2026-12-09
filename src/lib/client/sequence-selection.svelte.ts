// The Sequence tab's select mode: the Lessons picked, the refusal a tap on a fixed Lesson gives, and
// the ways in and out of it. The board owns the drag and the preview; this owns the selection, so
// each file holds one idea.
import type { SequenceEntry } from '$lib/server/planner';

export function createSequenceSelection(entries: () => SequenceEntry[]) {
	const list = $derived(entries());

	// Select mode: a tap picks or clears a Lesson, a drag on a picked Lesson moves all picked ones,
	// and Done or Esc ends it. `chosen` is the selection in Sequence order, so a Lesson that left the
	// Sequence drops out of it by itself.
	let selectMode = $state(false);
	let selected = $state<string[]>([]);
	let refusal = $state<string | null>(null);
	const chosen = $derived(list.filter((entry) => selected.includes(entry.lessonId)));
	const selectedIds = $derived(chosen.map((entry) => entry.lessonId));

	function endSelect() {
		selectMode = false;
		selected = [];
		refusal = null;
	}

	function toggleSelect() {
		if (selectMode) endSelect();
		else selectMode = true;
	}

	// A tap on a Lesson in select mode. A fixed Lesson cannot be selected.
	function pick(entry: SequenceEntry) {
		if (entry.fixed) {
			refusal = `“${entry.title}” was taught, so it cannot be selected.`;
			return;
		}
		refusal = null;
		selected = selected.includes(entry.lessonId)
			? selected.filter((id) => id !== entry.lessonId)
			: [...selected, entry.lessonId];
	}

	// Select on a Topic chip: select mode on, and the Topic's untaught Lessons added.
	function selectTopic(topicId: string) {
		selectMode = true;
		refusal = null;
		const ids = list.filter((e) => e.topicId === topicId && !e.fixed).map((e) => e.lessonId);
		selected = [...selected, ...ids.filter((id) => !selected.includes(id))];
	}

	// In select mode a tap on a card picks it, and never follows the link.
	function tap(event: MouseEvent, entry: SequenceEntry) {
		if (!selectMode) return;
		event.preventDefault();
		pick(entry);
	}

	// A failed Remove keeps the rest of the selection: only the Lessons that stayed selected go.
	function forget(lessonIds: string[]) {
		selected = selected.filter((id) => !lessonIds.includes(id));
	}

	return {
		get selectMode() {
			return selectMode;
		},
		get selectedIds() {
			return selectedIds;
		},
		get chosen() {
			return chosen;
		},
		get refusal() {
			return refusal;
		},
		toggleSelect,
		endSelect,
		selectTopic,
		tap,
		forget
	};
}
