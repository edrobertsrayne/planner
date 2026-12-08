import { test, expect } from '@playwright/test';
import { apiKey, keysOf } from './helpers.ts';
import { jsonAs, BEARER, isoDate, resetTo } from '../helpers.ts';

// Covers the three Blocked Day endpoints over real HTTP (issues #159 and #165): the key check,
// the Rewind's report beside each write, the weekend and duplicate refusals, and removal
// by date.

test.beforeAll(() => {
	resetTo('standard');
});

test.describe.serial('the Blocked Day endpoints', () => {
	let token = '';

	test.beforeAll(async ({ browser }) => {
		token = await apiKey(browser);
	});

	test('the Blocked Day endpoints list, add and remove by date', async ({ request }) => {
		// Every route requires the key.
		expect((await request.get('/api/blocked-days')).status()).toBe(401);
		expect(
			(await request.post('/api/blocked-days', { data: { date: '2026-09-03' } })).status()
		).toBe(401);
		expect((await request.delete('/api/blocked-days/2026-09-03')).status()).toBe(401);

		// The whole year, in date order, no ids — a Blocked Day is addressed by date.
		const empty = await request.get('/api/blocked-days', { headers: BEARER(token) });
		expect(empty.status()).toBe(200);
		expect(await empty.json()).toEqual({ blockedDays: [] });

		// No Term needs to be set for a Blocked Day (see disruptions.ts), so these dates sit past
		// the year. TODAY is a Wednesday: this is a Tuesday.
		const inset = isoDate(90);

		// A date with no note at all: 201, the note null, and the Rewind's report beside it.
		const created = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: inset }
		});
		expect(created.status()).toBe(201);
		const report = await created.json();
		expect(report.blockedDay).toEqual({ date: inset, note: null, absent: false });
		expect(report.report).toEqual({ placementsMoved: [] });

		// A weekend is a 400 where an already-blocked date is a 409 — the two must be
		// distinguishable, and the teacher is told which.
		const saturday = isoDate(94);
		const weekend = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: saturday }
		});
		expect(weekend.status()).toBe(400);
		expect(await weekend.json()).toEqual({
			error: `"${saturday}" falls on a weekend. A Blocked Day must be a Monday to Friday.`
		});

		const duplicate = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: inset, note: 'INSET' }
		});
		expect(duplicate.status()).toBe(409);
		expect(await duplicate.json()).toEqual({
			error: `"${inset}" is already a Blocked Day.`
		});

		// Extra fields in a body are read and ignored, and the note is stored trimmed.
		const bankHoliday = isoDate(100); // a Friday
		const withExtra = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: bankHoliday, note: '  Bank holiday ', titel: 'extra' }
		});
		expect(withExtra.status()).toBe(201);
		expect((await withExtra.json()).blockedDay).toEqual({
			date: bankHoliday,
			note: 'Bank holiday',
			absent: false
		});

		// An Absence is a Blocked Day with `absent` set; only a boolean says so.
		const absentDay = isoDate(103); // a Monday
		const absent = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: absentDay, note: 'Ill', absent: true }
		});
		expect(absent.status()).toBe(201);
		expect((await absent.json()).blockedDay).toEqual({
			date: absentDay,
			note: 'Ill',
			absent: true
		});

		const notBoolean = await request.post('/api/blocked-days', {
			headers: BEARER(token),
			data: { date: isoDate(104), absent: 'yes' }
		});
		expect(notBoolean.status()).toBe(400);
		expect(await notBoolean.json()).toEqual({ error: 'The "absent" field must be a boolean.' });
		await request.delete(`/api/blocked-days/${absentDay}`, { headers: BEARER(token) });

		const listed = await request.get('/api/blocked-days', { headers: BEARER(token) });
		expect(listed.status()).toBe(200);
		const list = (await jsonAs<{ blockedDays: { date: string }[] }>(listed)).blockedDays;
		expect(list.map((d: { date: string }) => d.date)).toEqual([inset, bankHoliday]);
		for (const day of list) {
			expect(keysOf(day)).toEqual(['absent', 'date', 'note']);
		}

		// A date that is not blocked is a 404. A blocked one answers 200 with the report in the
		// body — not a bare 204.
		const missing = await request.delete(`/api/blocked-days/${saturday}`, {
			headers: BEARER(token)
		});
		expect(missing.status()).toBe(404);

		const removed = await request.delete(`/api/blocked-days/${inset}`, { headers: BEARER(token) });
		expect(removed.status()).toBe(200);
		expect((await removed.json()).report).toEqual({ placementsMoved: [] });

		const remaining = await request.get('/api/blocked-days', { headers: BEARER(token) });
		expect(
			(await jsonAs<{ blockedDays: { date: string }[] }>(remaining)).blockedDays.map(
				(d: { date: string }) => d.date
			)
		).toEqual([bankHoliday]);

		const again = await request.delete(`/api/blocked-days/${inset}`, { headers: BEARER(token) });
		expect(again.status()).toBe(404);
	});
});
