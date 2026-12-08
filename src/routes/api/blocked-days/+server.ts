import { json } from '@sveltejs/kit';
import { today } from '$lib/date';
import { db } from '$lib/server/db/client';
import { ApiFailure, apiRoute, readJson } from '$lib/server/api-helpers';
import { blockDay, blockedDayOn, listBlockedDays } from '$lib/server/planner';
import type { RequestHandler } from './$types';

// A Blocked Day is addressed by date, so the list carries no ids — the date is the address.
export const GET: RequestHandler = apiRoute(() => {
	return json({ blockedDays: listBlockedDays(db) });
});

// `absent` marks the day as the teacher's own Absence (ADR-0030); left out, it is a closure.
// Extra fields in a body are read and ignored: the body carries what it carries. The date rules
// — malformed, weekend, already blocked — and the note's trim live in the seam, which throws
// `Refused` and this door answers 400 or 409 with the reason the teacher reads.
export const POST: RequestHandler = apiRoute(async (event) => {
	const data = await readJson(event.request);

	if (typeof data.date !== 'string') throw new ApiFailure(400, 'The "date" field is required.');

	if (data.note !== undefined && data.note !== null && typeof data.note !== 'string') {
		throw new ApiFailure(400, 'The "note" field must be a string.');
	}

	if (data.absent !== undefined && typeof data.absent !== 'boolean') {
		throw new ApiFailure(400, 'The "absent" field must be a boolean.');
	}

	const report = blockDay(db, {
		date: data.date,
		note: data.note ?? undefined,
		absent: data.absent,
		today: today()
	});
	const stored = blockedDayOn(db, data.date);
	return json({ blockedDay: stored, report }, { status: 201 });
});
