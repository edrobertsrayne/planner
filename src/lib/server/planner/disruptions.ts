// Disruptions: a Blocked Day and a Blocked Slot. Both are scheduling inputs that can be entered
// after the fact, so both re-derive from `rewindBoundary` — the earlier of the date they concern
// and today — rather than from today alone (ADR-0007).
import { and, asc, eq } from 'drizzle-orm';
import * as schema from '../db/schema';
import { inTransaction } from '../db';
import { rederive, rederiveAllClasses, rewindBoundary, type Db, type WriteReport } from './derive';
import { isRealDate, weekday } from '$lib/date';
import { Refused } from './refused';
import { required } from './fields';
import { dropEndedCovers } from './cover';

// The whole-year list the setup surface and the API read: every Blocked Day in date order, with
// its note and whether it is the teacher's own Absence.
export function listBlockedDays(db: Db) {
	return db
		.select({
			date: schema.blockedDay.date,
			note: schema.blockedDay.note,
			absent: schema.blockedDay.absent
		})
		.from(schema.blockedDay)
		.orderBy(asc(schema.blockedDay.date))
		.all();
}

// The Blocked Day on one date, as the day's own door reads it back after writing it.
export function blockedDayOn(db: Db, date: string) {
	return db
		.select({
			date: schema.blockedDay.date,
			note: schema.blockedDay.note,
			absent: schema.blockedDay.absent
		})
		.from(schema.blockedDay)
		.where(eq(schema.blockedDay.date, date))
		.all()
		.at(0);
}

// A Blocked Day removes every Slot on that date for every Class. A Placement this closure pushes
// off its anchor is reported back through `placementsMoved` (ADR-0022).
//
// The same rules every door on the seam applies — the setup-mode list, the grid popover and the
// API: a malformed date and a weekend date are `invalid`, a date already blocked is a `conflict`,
// and nothing else is refused. A Blocked Day outside every Term is allowed, because a closure
// does not need a Term to be real.
export function blockDay(
	db: Db,
	{
		date,
		note,
		absent = false,
		today
	}: { date: string; note?: string; absent?: boolean; today: string }
): WriteReport {
	if (!isRealDate(date)) {
		throw new Refused('invalid', `"${date}" is not a real date.`);
	}
	if (weekday(date) === 0 || weekday(date) === 6) {
		throw new Refused(
			'invalid',
			`"${date}" falls on a weekend. A Blocked Day must be a Monday to Friday.`
		);
	}
	const existing = db
		.select({ id: schema.blockedDay.id })
		.from(schema.blockedDay)
		.where(eq(schema.blockedDay.date, date))
		.all()
		.at(0);
	if (existing) {
		throw new Refused('conflict', `"${date}" is already a Blocked Day.`);
	}

	// The Blocked Day and every Class's re-derivation commit together: a reader never sees the
	// closure recorded with the Sessions still planned through it.
	return inTransaction(db.$client, () => {
		db.insert(schema.blockedDay)
			.values({ date, note: note?.trim() ? note.trim() : undefined, absent })
			.run();
		return rederiveAllClasses(db, rewindBoundary(date, today));
	});
}

// A Blocked Slot removes one Slot on one date for one Class, leaving every other Class untouched.
export function blockSlot(
	db: Db,
	{
		slotId,
		...rest
	}: {
		classId: string;
		date: string;
		slotId: string;
		note: string;
		absent?: boolean;
		today: string;
	}
): WriteReport {
	return blockSlots(db, { ...rest, slotIds: [slotId] });
}

// Several Slots of one Class on one date at once — a double Lesson loses both its Periods, not
// one — written and re-derived as a single change. A Slot already blocked that day is a `conflict`
// (a stale tab, a double click), and then none of them is blocked: a pair never lands half done.
export function blockSlots(
	db: Db,
	{
		classId,
		date,
		slotIds,
		note,
		absent = false,
		today
	}: {
		classId: string;
		date: string;
		slotIds: string[];
		note: string;
		absent?: boolean;
		today: string;
	}
): WriteReport {
	const trimmed = required(note, 'A Blocked Slot needs a note.');

	return inTransaction(db.$client, () => {
		for (const slotId of slotIds) {
			const existing = db
				.select({ id: schema.blockedSlot.id })
				.from(schema.blockedSlot)
				.where(
					and(
						eq(schema.blockedSlot.classId, classId),
						eq(schema.blockedSlot.date, date),
						eq(schema.blockedSlot.slotId, slotId)
					)
				)
				.all()
				.at(0);
			if (existing) throw new Refused('conflict', 'That Slot is already a Blocked Slot.');
		}
		for (const slotId of slotIds) {
			db.insert(schema.blockedSlot).values({ classId, date, slotId, note: trimmed, absent }).run();
		}
		return rederive(db, classId, rewindBoundary(date, today));
	});
}

// Removes a Blocked Day and re-derives every Class, the mirror of blockDay: undoing an ad hoc
// closure is exactly as much of a Rewind as recording one was. A date addresses the day — a date
// is unique where a title is not, so the id the table generates is not needed on the way out.
export function unblockDay(db: Db, { date, today }: { date: string; today: string }) {
	const row = db
		.select()
		.from(schema.blockedDay)
		.where(eq(schema.blockedDay.date, date))
		.all()
		.at(0);
	if (!row) return null;

	return inTransaction(db.$client, () => {
		db.delete(schema.blockedDay).where(eq(schema.blockedDay.date, date)).run();
		dropEndedCovers(db, date);
		return rederiveAllClasses(db, rewindBoundary(date, today));
	});
}

// Removes a Blocked Slot and re-derives its one Class, the mirror of blockSlot.
export function unblockSlot(db: Db, { id, today }: { id: string; today: string }) {
	const row = db.select().from(schema.blockedSlot).where(eq(schema.blockedSlot.id, id)).all().at(0);
	if (!row) return null;

	return inTransaction(db.$client, () => {
		db.delete(schema.blockedSlot).where(eq(schema.blockedSlot.id, id)).run();
		dropEndedCovers(db, row.date);
		return rederive(db, row.classId, rewindBoundary(row.date, today));
	});
}
