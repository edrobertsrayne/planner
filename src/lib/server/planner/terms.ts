// The Terms seam. A Term is not a disruption, so it does not join the Blocked Day and Blocked
// Slot module — and the six Terms are never written one at a time: they are replaced as one
// document, because the Week letter is computed from them (ADR-0020) and a half-changed year is
// a planner with no year in it.
//
// Every rule lives here, not in a caller: the setup surface and the API are two doors on the
// same seam. The six are sorted by opening date before checking, so no caller has to order them.
// Gap length and weekend boundaries are not policed — the generator counts weekdays only, so a
// Saturday boundary is harmless, and nothing here has a view on how long a half-term break runs.
import { asc } from 'drizzle-orm';
import * as schema from '../db/schema';
import { inTransaction } from '../db';
import { rederiveAllClasses, rewindBoundary, type Db, type WriteReport } from './derive';
import { isRealDate } from '$lib/date';
import { Refused } from './refused';
import type { TermInput } from '$lib/calendar/generate-teaching-weeks';

// The six Terms as the setup surface and the API read them: in date order, because year position
// is what names each one, and no ids — a Term is never addressed on its own.
export function listTerms(db: Db): { opens: string; closes: string }[] {
	return db
		.select({ opens: schema.term.opens, closes: schema.term.closes })
		.from(schema.term)
		.orderBy(asc(schema.term.opens))
		.all();
}

// Deletes the six Terms, inserts the new six, and re-derives every Class — in one transaction,
// taken from `db.$client` like every other write on this seam. The re-derivation runs from the
// Rewind boundary of the first Term that differs between the old and the new sets: Week letters
// are assigned forward from the first Term, so a change to a later Term cannot change an earlier
// week, and a save that changes nothing re-derives nothing (ADR-0007).
//
// Every rule the seam owns — the count, the two dates of each, and the sorted overlap check —
// is an `invalid`: bad input, refused before the transaction opens. Anything unexpected throws
// out of `inTransaction` (which rolls the old six back on the way out) and reaches the door as
// the 500 it is.
export function replaceTerms(
	db: Db,
	{ terms, today }: { terms: TermInput[]; today: string }
): WriteReport {
	if (terms.length !== 6) {
		throw new Refused('invalid', `A year needs exactly six Terms, and ${terms.length} were given.`);
	}

	for (const term of terms) {
		if (!isRealDate(term.opens))
			throw new Refused('invalid', `"${term.opens}" is not a real date.`);
		if (!isRealDate(term.closes)) {
			throw new Refused('invalid', `"${term.closes}" is not a real date.`);
		}
		if (term.opens > term.closes) {
			throw new Refused(
				'invalid',
				`A Term cannot open after it closes: opens ${term.opens}, closes ${term.closes}.`
			);
		}
	}

	// Two Terms that touch have no break between them, so they are one Term and not two.
	const sorted = [...terms].sort((a, b) => a.opens.localeCompare(b.opens));
	for (let i = 1; i < sorted.length; i++) {
		if (sorted[i - 1].closes >= sorted[i].opens) {
			throw new Refused(
				'invalid',
				`Terms cannot overlap or touch: one closes ${sorted[i - 1].closes}, the next opens ${sorted[i].opens}.`
			);
		}
	}

	const oldTerms = listTerms(db);

	// The first position at which the two ordered sets disagree, by opening date or closing date.
	// An old set that ran out, or a new one that does, disagrees from that position.
	const differs = (i: number) =>
		oldTerms.at(i)?.opens !== sorted.at(i)?.opens ||
		oldTerms.at(i)?.closes !== sorted.at(i)?.closes;
	const positions = Math.max(oldTerms.length, sorted.length);
	let changedAt = 0;
	while (changedAt < positions && !differs(changedAt)) changedAt++;
	if (changedAt === positions) return { placementsMoved: [] };

	// The earlier of the two dates the first changed Term held and now holds: anything before it
	// is untouched by this save.
	const boundary = rewindBoundary(
		[oldTerms.at(changedAt)?.opens, sorted.at(changedAt)?.opens]
			.filter((opens): opens is string => opens !== undefined)
			.sort((a, b) => a.localeCompare(b))[0],
		today
	);

	return inTransaction(db.$client, () => {
		db.delete(schema.term).run();
		for (const term of sorted) {
			db.insert(schema.term).values({ opens: term.opens, closes: term.closes }).run();
		}
		return rederiveAllClasses(db, boundary);
	});
}
