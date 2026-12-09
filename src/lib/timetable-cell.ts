// One cell of a Timetable grid: who holds the position and what fills it. A Class page and an Event
// page read the same three states, so they name them once here.
export interface TimetableCell {
	kind: 'mine' | 'other' | 'empty';
	label: string;
}

// The cell's aria description: where it is, what it is, and — read-only or editable — what that
// means for the teacher. `asAt` is the formatted date when the grid is the record, and null when it
// is the plan.
export function describeCell(
	cell: TimetableCell,
	{ where, owner, asAt }: { where: string; owner: string; asAt: string | null }
): string {
	const state = stateOf(cell, owner);
	const then = asAt === null ? editHint(cell, owner) : `as at ${asAt}`;
	return then ? `${where} — ${state}, ${then}` : `${where} — ${state}`;
}

function stateOf(cell: TimetableCell, owner: string): string {
	switch (cell.kind) {
		case 'mine':
			return owner;
		case 'other':
			return `held by ${cell.label}`;
		case 'empty':
			return 'empty';
	}
}

function editHint(cell: TimetableCell, owner: string): string {
	switch (cell.kind) {
		case 'mine':
			return 'click to clear';
		case 'empty':
			return `click to give it to ${owner}`;
		case 'other':
			return '';
	}
}
