import { describe, expect, test } from 'vitest';
import { describeCell } from './timetable-cell';

const WHERE = 'Week A Mon P3';
const OWNER = '10B/Sc1';
const AS_AT = '10 September 2026';

describe('describeCell', () => {
	test('a Slot of this Class, editable', () => {
		expect(
			describeCell({ kind: 'mine', label: OWNER }, { where: WHERE, owner: OWNER, asAt: null })
		).toBe('Week A Mon P3 — 10B/Sc1, click to clear');
	});

	test('a Slot of this Class, read-only', () => {
		expect(
			describeCell({ kind: 'mine', label: OWNER }, { where: WHERE, owner: OWNER, asAt: AS_AT })
		).toBe('Week A Mon P3 — 10B/Sc1, as at 10 September 2026');
	});

	test('a Slot another holds, editable', () => {
		expect(
			describeCell({ kind: 'other', label: '11A/Ph1' }, { where: WHERE, owner: OWNER, asAt: null })
		).toBe('Week A Mon P3 — held by 11A/Ph1');
	});

	test('a Slot another holds, read-only', () => {
		expect(
			describeCell({ kind: 'other', label: '11A/Ph1' }, { where: WHERE, owner: OWNER, asAt: AS_AT })
		).toBe('Week A Mon P3 — held by 11A/Ph1, as at 10 September 2026');
	});

	test('an empty Slot, editable', () => {
		expect(
			describeCell({ kind: 'empty', label: '' }, { where: WHERE, owner: OWNER, asAt: null })
		).toBe('Week A Mon P3 — empty, click to give it to 10B/Sc1');
	});

	test('an empty Slot, read-only', () => {
		expect(
			describeCell({ kind: 'empty', label: '' }, { where: WHERE, owner: OWNER, asAt: AS_AT })
		).toBe('Week A Mon P3 — empty, as at 10 September 2026');
	});
});
