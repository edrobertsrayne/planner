import { describe, expect, test } from 'vitest';
import { asAtOptions } from './as-at';

const BASE = { today: '2026-11-04', yearStart: '2026-09-03', on: '2026-11-04' };

describe('asAtOptions', () => {
	test('names the start of year and today, and leaves every other date plain', () => {
		expect(asAtOptions({ ...BASE, dated: [{ holdsFrom: '2026-10-01', holdsTo: null }] })).toEqual([
			{ value: '2026-09-03', label: 'Start of year — 3 September 2026' },
			{ value: '2026-10-01', label: '1 October 2026' },
			{ value: '2026-11-04', label: 'Today — 4 November 2026' }
		]);
	});

	test('a date that appears twice appears once', () => {
		const options = asAtOptions({
			...BASE,
			on: '2026-09-03',
			dated: [
				{ holdsFrom: '2026-11-04', holdsTo: null },
				{ holdsFrom: '2026-11-04', holdsTo: null }
			]
		});
		expect(options.map((option) => option.value)).toEqual(['2026-09-03', '2026-11-04']);
	});

	test('a Slot with no start date contributes only the date it stops holding', () => {
		const options = asAtOptions({ ...BASE, dated: [{ holdsFrom: null, holdsTo: '2026-12-01' }] });
		expect(options.map((option) => option.value)).toEqual([
			'2026-09-03',
			'2026-11-04',
			'2026-12-01'
		]);
	});

	test('the options are sorted', () => {
		const options = asAtOptions({
			...BASE,
			dated: [
				{ holdsFrom: '2026-12-01', holdsTo: null },
				{ holdsFrom: '2026-09-20', holdsTo: '2026-09-25' }
			]
		});
		expect(options.map((option) => option.value)).toEqual([
			'2026-09-03',
			'2026-09-20',
			'2026-09-25',
			'2026-11-04',
			'2026-12-01'
		]);
	});
});
