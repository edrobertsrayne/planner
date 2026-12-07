import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db/client';
import { term } from '$lib/server/db/schema';
import { today } from '$lib/date';
import { ApiFailure, apiRoute, jsonObject, readJson } from '$lib/server/api-helpers';
import { replaceTerms } from '$lib/server/planner';
import { TERM_NAMES, type TermInput } from '$lib/calendar/generate-teaching-weeks';
import { asc } from 'drizzle-orm';
import type { RequestHandler } from './$types';

// The GET shape: the six in date order, names derived from position, and no ids — a Term is
// never addressed on its own, only replaced as one document.
function termsInYearOrder() {
	const rows = db
		.select({ opens: term.opens, closes: term.closes })
		.from(term)
		.orderBy(asc(term.opens))
		.all();
	return rows.map((row, position) => ({ ...row, name: TERM_NAMES[position] }));
}

export const GET: RequestHandler = apiRoute(async () => {
	return json({ terms: termsInYearOrder() });
});

// The six replaced as one document through the seam — no value rule lives here. Extra fields in
// a request body are read and ignored; the app never sends them. The door checks only that each
// element is an object, because the seam reads `opens` and `closes` off every one of them.
// A Term as the form sends it: the two dates the seam checks, each a string.
function isTermInput(value: unknown): value is TermInput {
	const term = jsonObject(value);
	return term !== null && typeof term.opens === 'string' && typeof term.closes === 'string';
}

export const PUT: RequestHandler = apiRoute(async (event) => {
	const data = await readJson(event.request);

	const terms = Array.isArray(data.terms) ? data.terms : [];
	if (!terms.every(isTermInput)) {
		throw new ApiFailure(400, 'The "terms" field must be an array of Term objects.');
	}

	const report = replaceTerms(db, { terms, today: today() });
	return json({ terms: termsInYearOrder(), report });
});
