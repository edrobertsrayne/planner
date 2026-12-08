import { test, expect, type Page } from '@playwright/test';
import {
	EMAIL,
	PASSWORD,
	TODAY,
	isoDate,
	mondayOf,
	plusDays,
	resetTo,
	runFixture,
	signIn
} from './helpers.ts';

// Covers the Calendar's setup mode (issue #166): opening it, the six fixed Term rows, the live
// preview, saving through the Terms seam, Cancel, and the empty planner opening it by itself.
// The standard state gives the mode a saved year to edit.

test.beforeAll(() => {
	resetTo('standard');
});

const TERM_NAMES = ['Autumn 1', 'Autumn 2', 'Spring 1', 'Spring 2', 'Summer 1', 'Summer 2'];

function shortDate(iso: string): string {
	return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});
}

test.describe.serial('the Calendar setup mode', () => {
	let page: Page;

	// One day's head cell, where its menu button and its kind both live.
	function dayHead(day: string) {
		return page.locator('thead th').filter({ hasText: day });
	}

	// Opens one day's menu, the way the teacher does: the quiet button in its head.
	async function openDayMenu(day: string) {
		await dayHead(day)
			.getByRole('button', { name: /actions$/ })
			.click();
	}

	// Blocks one day through its own day head menu: one click, no note, because a Blocked Day
	// records no cause. Returns only when the head reports the Blocked Day, so the write has
	// landed before the test moves on.
	async function blockDayFromHeader(day: string) {
		await openDayMenu(day);
		await page.getByRole('menuitem', { name: 'Block day', exact: true }).click();
		await expect(dayHead(day)).toHaveAttribute('data-day-kind', 'blocked');
	}

	// Unblocks one day through its own day head menu, and returns only when the head is back
	// to its teaching kind — the cleanup the later tests in this file depend on.
	async function unblockDayFromHeader(day: string) {
		await openDayMenu(day);
		await page.getByRole('menuitem', { name: 'Unblock day' }).click();
		await expect(dayHead(day)).toHaveAttribute('data-day-kind', 'teaching');
	}

	test.beforeAll(async ({ browser }) => {
		page = await browser.newPage();
		await page.goto('/login');
		await signIn(page, EMAIL, PASSWORD);
		await expect(page).toHaveURL('/');
	});

	test.afterAll(async () => {
		await page.close();
	});

	test('Set up year replaces the week grid in place with six fixed Terms', async () => {
		await page.goto('/calendar');
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();

		await page.getByRole('button', { name: 'Set up year' }).click();

		// The same route, the grid replaced: the six Terms as fixed rows, an opening and a
		// closing per row, and no way to add or remove one.
		expect(page.url()).toMatch(/\/calendar$/);
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeHidden();
		await expect(page.getByRole('button', { name: 'Save year' })).toBeVisible();
		for (const name of TERM_NAMES) {
			// The name is shown and cannot be edited — it is a cell, not a field, and the row's
			// inputs are its dates alone.
			await expect(page.locator('[data-term-rows]').getByText(name, { exact: true })).toBeVisible();
			await expect(page.getByLabel(`${name} opening date`)).toBeVisible();
			await expect(page.getByLabel(`${name} closing date`)).toBeVisible();
		}
		await expect(page.locator('[data-term-rows] input[type="date"]')).toHaveCount(12);

		// The week controls the setup replaces are gone while it is open.
		await expect(page.getByLabel('Previous Teaching Week')).toHaveCount(0);
	});

	test('the preview updates as a Term date is typed, before saving', async () => {
		const rows = page.locator('[data-week-preview] tbody tr');
		const savedCloses = await page.getByLabel('Summer 2 closing date').inputValue();
		const weeksBefore = await rows.count();

		// Four more Mondays in the year — the preview moves as the date is typed, and moves back
		// when the date does. Nothing has been saved at any point.
		await page.getByLabel('Summer 2 closing date').fill(plusDays(savedCloses, 28));
		await expect(rows).toHaveCount(weeksBefore + 4);

		await page.getByLabel('Summer 2 closing date').fill(savedCloses);
		await expect(rows).toHaveCount(weeksBefore);
	});

	test('a refusal from the seam is shown to the teacher and saves nothing', async () => {
		const savedCloses = await page.getByLabel('Spring 2 closing date').inputValue();

		await page.getByLabel('Spring 2 closing date').fill('');
		await page.getByRole('button', { name: 'Save year' }).click();

		await expect(page.getByRole('alert').filter({ hasText: 'is not a real date.' })).toBeVisible();

		// Still in setup mode, still nothing applied.
		await expect(page.getByRole('button', { name: 'Save year' })).toBeVisible();

		await page.getByLabel('Spring 2 closing date').fill(savedCloses);
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();
	});

	test('saving applies the six Terms all at once and says plainly that the year is saved', async () => {
		await page.getByRole('button', { name: 'Set up year' }).click();

		// Extend the year by four weeks, this time for real.
		const savedCloses = await page.getByLabel('Summer 2 closing date').inputValue();
		await page.getByLabel('Summer 2 closing date').fill(plusDays(savedCloses, 28));
		await page.getByRole('button', { name: 'Save year' }).click();

		// Back on the week grid, with the save said plainly rather than left to read as silence.
		await expect(page.getByText('The year is saved.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();
		await expect(page.locator('[data-week-preview]')).toHaveCount(0);

		// The saved year is the extended one: reopening setup shows the applied dates.
		await page.getByRole('button', { name: 'Set up year' }).click();
		await expect(page.getByLabel('Summer 2 closing date')).toHaveValue(plusDays(savedCloses, 28));
		await page.getByRole('button', { name: 'Cancel' }).click();
	});

	test('a Blocked Day is added from setup mode, refused where the date cannot be one, and removed', async () => {
		await page.getByRole('button', { name: 'Set up year' }).click();

		// A weekday inside the second Term (isoDate(-14) to isoDate(56)) — so adding it says
		// plainly that no Placement moved, and the week it falls in loses a teaching day. TODAY is
		// a Wednesday, so this is a Monday.
		const inset = isoDate(40);
		const insetMonday = mondayOf(inset);
		const insetWeek = page
			.locator('[data-week-preview] tbody tr')
			.filter({ hasText: shortDate(insetMonday) });
		const daysBefore = Number(await insetWeek.locator('td').last().innerText());

		await page.getByLabel('Blocked Day date').fill(inset);
		await page.getByLabel('Blocked Day note').fill('INSET day');
		await page.getByRole('button', { name: 'Add day' }).click();

		await expect(
			page.locator('section:has([data-blocked-days])').getByRole('status')
		).toBeVisible();
		await expect(page.getByLabel(`Remove Blocked Day ${inset}`)).toBeVisible();
		await expect(insetWeek.locator('td').last()).toHaveText(String(daysBefore - 1));

		// The refusals the seam owns: a date already blocked, a weekend, and no date at all —
		// each told which it was.
		await page.getByLabel('Blocked Day date').fill(inset);
		await page.getByRole('button', { name: 'Add day' }).click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'is already a Blocked Day.' })
		).toBeVisible();

		const saturday = isoDate(45); // the Saturday after the Monday `inset`
		await page.getByLabel('Blocked Day date').fill(saturday);
		await page.getByRole('button', { name: 'Add day' }).click();
		await expect(
			page
				.getByRole('alert')
				.filter({ hasText: 'falls on a weekend. A Blocked Day must be a Monday to Friday.' })
		).toBeVisible();

		await page.getByLabel('Blocked Day date').fill('');
		await page.getByRole('button', { name: 'Add day' }).click();
		// A date input cannot type a malformed date, so the empty case is what reaches the
		// server here; the seam's own refusals are covered in the planner barrel suite.
		await expect(page.getByRole('alert').filter({ hasText: 'No date given.' })).toBeVisible();

		// A date outside every Term is accepted — a closure does not need a Term to be real. The
		// sixth Term closes at isoDate(168); this is a Monday well after it.
		const outside = isoDate(250);
		await page.getByLabel('Blocked Day date').fill(outside);
		await page.getByRole('button', { name: 'Add day' }).click();
		await expect(page.getByLabel(`Remove Blocked Day ${outside}`)).toBeVisible();
		await expect(
			page.locator('section:has([data-blocked-days])').getByRole('status')
		).toBeVisible();

		// The school gives a day back: removed from the same list, Rewinding as the grid does.
		await page.getByLabel(`Remove Blocked Day ${outside}`).click();
		await expect(page.getByLabel(`Remove Blocked Day ${outside}`)).toHaveCount(0);
		await page.getByLabel(`Remove Blocked Day ${inset}`).click();
		await expect(page.getByLabel(`Remove Blocked Day ${inset}`)).toHaveCount(0);

		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();
	});

	// Bell Schedules are the year's clock times (ADR-0033). They apply the moment they are saved,
	// not with Save year, and a school with a split day adds a second over the first's times.
	test('Bell Schedules are created, edited, made the default, and refused where a Class follows one', async () => {
		await page.goto('/calendar');
		await page.getByRole('button', { name: 'Set up year' }).click();

		const add = page.locator('[data-new-bell-schedule]');
		const cards = page.locator('[data-bell-schedule]');

		// The Lower school's day, and the Upper school's only where it differs.
		const lowerTimes: Record<string, [string, string]> = {
			P1: ['08:50', '09:50'],
			P2: ['09:50', '10:50'],
			P3: ['11:10', '12:10'],
			P4: ['12:40', '13:40'],
			P5: ['13:40', '14:40'],
			P6: ['14:40', '15:40'],
			Break: ['10:50', '11:10'],
			Lunch: ['12:10', '12:40']
		};

		// A new Bell Schedule needs all eight times: the seam says so at the row, and nothing is
		// added until they stand.
		await add.getByLabel('New Bell Schedule name').fill('Years 9–10');
		await add.getByRole('button', { name: 'Add Bell Schedule' }).click();
		await expect(
			add.getByRole('alert').filter({ hasText: 'P1 needs a start and an end time' })
		).toBeVisible();
		await expect(cards).toHaveCount(0);

		for (const [label, [starts, ends]] of Object.entries(lowerTimes)) {
			await add.getByLabel(`New Bell Schedule ${label} start`).fill(starts);
			await add.getByLabel(`New Bell Schedule ${label} end`).fill(ends);
		}
		await add.getByRole('button', { name: 'Add Bell Schedule' }).click();

		// The first one made is the default, and every Class follows it.
		const lower = cards.filter({ has: page.getByLabel('Years 9–10 name') });
		await expect(lower).toHaveCount(1);
		await expect(lower.getByText('Default', { exact: true })).toBeVisible();
		for (const [label, [starts, ends]] of Object.entries(lowerTimes)) {
			await expect(lower.getByLabel(`Years 9–10 ${label} start`)).toHaveValue(starts);
			await expect(lower.getByLabel(`Years 9–10 ${label} end`)).toHaveValue(ends);
		}

		// The split day starts from the default's times, so only what differs is typed.
		for (const label of ['P1', 'P2', 'P3', 'P5', 'P6', 'Break', 'Lunch']) {
			await expect(add.getByLabel(`New Bell Schedule ${label} start`)).toHaveValue(
				lowerTimes[label][0]
			);
		}
		await add.getByLabel('New Bell Schedule name').fill('Years 11–13');
		await add.getByLabel('New Bell Schedule P4 start').fill('12:10');
		await add.getByLabel('New Bell Schedule P4 end').fill('13:10');
		await add.getByLabel('New Bell Schedule Lunch start').fill('13:10');
		await add.getByLabel('New Bell Schedule Lunch end').fill('13:40');
		await add.getByRole('button', { name: 'Add Bell Schedule' }).click();

		const upper = cards.filter({ has: page.getByLabel('Years 11–13 name') });
		await expect(upper).toHaveCount(1);
		await expect(upper.getByLabel('Years 11–13 P1 start')).toHaveValue('08:50');
		await expect(upper.getByLabel('Years 11–13 P4 start')).toHaveValue('12:10');
		await expect(upper.getByLabel('Years 11–13 Lunch start')).toHaveValue('13:10');

		// An edit applies at once. A refused one is named at its own row, with what was typed
		// still in place; the correction saves, and survives leaving and reopening the setup.
		await upper.getByLabel('Years 11–13 P1 end').fill('10:00');
		await upper.getByRole('button', { name: 'Save Years 11–13' }).click();
		await expect(upper.getByRole('alert')).toContainText('P1 and P2 overlap');
		await expect(upper.getByLabel('Years 11–13 P1 end')).toHaveValue('10:00');

		await upper.getByLabel('Years 11–13 P1 end').fill('09:45');
		await upper.getByRole('button', { name: 'Save Years 11–13' }).click();
		await expect(upper.getByRole('alert')).toHaveCount(0);
		await page.getByRole('button', { name: 'Cancel' }).click();
		await page.getByRole('button', { name: 'Set up year' }).click();
		await expect(page.getByLabel('Years 11–13 P1 end')).toHaveValue('09:45');

		// Making the other one the default moves the badge, and leaves the old default as the
		// non-default row.
		await page.getByRole('button', { name: 'Make Years 11–13 the default' }).click();
		await expect(upper.getByText('Default', { exact: true })).toBeVisible();
		await expect(lower.getByText('Default', { exact: true })).toHaveCount(0);
		await expect(lower.getByRole('button', { name: 'Make Years 9–10 the default' })).toBeVisible();

		// A Bell Schedule a Class follows cannot be deleted: the refusal names the Classes and
		// leaves the row where it was.
		await lower.getByRole('button', { name: 'Delete Years 9–10' }).click();
		await expect(lower.getByRole('alert')).toContainText(
			'cannot be deleted while 9B/Sc1, 9C/Sc1 follows it'
		);
		await expect(lower).toHaveCount(1);

		// The non-default one, which no Class follows, goes — and then the last one may go too,
		// leaving the planner as it was before any Bell Schedule was made.
		await lower.getByRole('button', { name: 'Make Years 9–10 the default' }).click();
		await expect(lower.getByText('Default', { exact: true })).toBeVisible();
		await upper.getByRole('button', { name: 'Delete Years 11–13' }).click();
		await expect(upper).toHaveCount(0);
		await page.getByRole('button', { name: 'Delete Years 9–10' }).click();
		await expect(cards).toHaveCount(0);

		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();
	});

	test('a Blocked Day and a School Holiday each collapse into one panel, told apart by shade', async () => {
		// A year built around TODAY's week: Term 1 closes on its Monday and Term 2 opens on its
		// Wednesday, so the Tuesday of that week is outside every Term — a School Holiday — and
		// Monday with Wednesday to Friday are teaching days.
		const monday = mondayOf(TODAY);
		const thursday = plusDays(monday, 3);
		const terms = [
			{ opens: plusDays(monday, -84), closes: monday },
			{ opens: plusDays(monday, 2), closes: plusDays(monday, 56) },
			{ opens: plusDays(monday, 70), closes: plusDays(monday, 84) },
			{ opens: plusDays(monday, 98), closes: plusDays(monday, 112) },
			{ opens: plusDays(monday, 126), closes: plusDays(monday, 140) },
			{ opens: plusDays(monday, 154), closes: plusDays(monday, 168) }
		];

		await page.goto('/calendar');
		await page.getByRole('button', { name: 'Set up year' }).click();
		for (const [i, term] of terms.entries()) {
			await page.getByLabel(`${TERM_NAMES[i]} opening date`).fill(term.opens);
			await page.getByLabel(`${TERM_NAMES[i]} closing date`).fill(term.closes);
		}
		await page.getByRole('button', { name: 'Save year' }).click();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeVisible();

		// The engineered week by name — not the default one, which over a weekend is the
		// following, wholly in-term week. Exactly one of its days, the Tuesday, is a School
		// Holiday: one panel spans its column, in place of six cells.
		await page.goto(`/calendar?week=${monday}`);
		await expect(page.locator('thead th[data-day-kind="holiday"]')).toHaveCount(1);
		await expect(page.locator('thead th[data-day-kind="holiday"]')).toContainText('Tue');
		await expect(page.locator('td[data-day-kind="holiday"]')).toHaveCount(1);
		await expect(page.locator('td[data-day-kind="holiday"]')).toContainText('School Holiday');
		await expect(page.locator('td[data-day-kind="holiday"]')).toContainText('Outside every Term');
		// The shade is the contract the title names: a solid step for the holiday, no hatch,
		// because nothing was removed.
		await expect(page.locator('td[data-day-kind="holiday"] .day-panel-holiday')).toBeVisible();
		await expect(page.locator('td[data-day-kind="holiday"] .hatched')).toHaveCount(0);
		await expect(page.locator('thead th[data-day-kind="teaching"]')).toHaveCount(4);

		// A Blocked Day entered on the School Holiday: the holiday still wins the panel's
		// headline, and the head keeps its holiday kind through both writes, so the menu
		// itself is what confirms each one landed before it is undone.
		await openDayMenu('Tue');
		await page.getByRole('menuitem', { name: 'Block day', exact: true }).click();
		await openDayMenu('Tue');
		await expect(page.getByRole('menuitem', { name: 'Unblock day' })).toBeVisible();
		// A day that is already off offers no "Block one Slot": every Slot on it is unavailable
		// already, and a block that changes nothing is worse than a shorter menu.
		await expect(page.getByRole('menuitem', { name: /, P\d+…$/ })).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(page.locator('td[data-day-kind="holiday"]')).toHaveCount(1);
		await expect(page.locator('td[data-day-kind="holiday"]')).toContainText('School Holiday');
		await openDayMenu('Tue');
		await page.getByRole('menuitem', { name: 'Unblock day' }).click();
		await openDayMenu('Tue');
		await expect(page.getByRole('menuitem', { name: 'Block day', exact: true })).toBeVisible();
		await page.keyboard.press('Escape');

		// A Blocked Day with a note, added from setup mode: the panel's headline is the note
		// itself, not the plain fallback.
		await page.getByRole('button', { name: 'Set up year' }).click();
		await page.getByLabel('Blocked Day date').fill(thursday);
		await page.getByLabel('Blocked Day note').fill('Staff training day');
		await page.getByRole('button', { name: 'Add day' }).click();
		await expect(page.getByLabel(`Remove Blocked Day ${thursday}`)).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect(page.locator('thead th[data-day-kind="blocked"]')).toHaveCount(1);
		await expect(page.locator('thead th[data-day-kind="blocked"]')).toContainText('Thu');
		await expect(page.locator('td[data-day-kind="blocked"]')).toContainText('Staff training day');
		await expect(page.locator('td[data-day-kind="blocked"]')).toContainText('No teaching');

		// A Blocked Day with no note is the other row of the table: the plain fallback headline,
		// entered with a single menu click and no note asked for. Wednesday is in Term 2.
		await blockDayFromHeader('Wed');
		await expect(page.locator('thead th[data-day-kind="blocked"]')).toHaveCount(2);
		await expect(page.locator('td[data-day-kind="blocked"]')).toHaveCount(2);
		// Both Blocked Days are removals: their panels carry the hatch.
		await expect(page.locator('td[data-day-kind="blocked"] .hatched')).toHaveCount(2);
		await expect(
			page.locator('td[data-day-kind="blocked"]').filter({ hasText: 'Blocked Day' })
		).toHaveCount(1);
		await expect(page.locator('thead th[data-day-kind="teaching"]')).toHaveCount(2);

		// Leave no Blocked Day behind: the planning API suite after this one reads an empty list.
		await unblockDayFromHeader('Wed');
		await page.getByRole('button', { name: 'Set up year' }).click();
		await page.getByLabel(`Remove Blocked Day ${thursday}`).click();
		await expect(page.getByLabel(`Remove Blocked Day ${thursday}`)).toHaveCount(0);
		await page.getByRole('button', { name: 'Cancel' }).click();
	});

	test('a Slot is blocked from its day menu, noted over its tile, and unblocked from the same menu', async () => {
		// The classes' Slots were written for the Week letter of TODAY's week. One of the two weeks
		// after it carries that letter, and both lie wholly inside Term 2, so five teaching days
		// each: land on the one that shows a tile, then Monday's P1 is 9B/Sc1's Slot. The day menu
		// is the only door to blocking: its "Block one Slot" heading lists the day's Periods, one
		// line per real Slot.
		const monday = mondayOf(TODAY);
		const cell = page.locator('tbody tr').nth(1).locator('td').first();
		for (const offset of [7, 14]) {
			await page.goto(`/calendar?week=${plusDays(monday, offset)}`);
			// Monday P1 is 9B/Sc1's Slot, and 9C/Sc1 tiles Tuesdays in both letters — so the
			// probe is the one cell the test acts on, not any tile on the page.
			if ((await cell.locator('a[href^="/sessions/"]').count()) > 0) break;
		}
		// One of the two weeks carries the Slots' letter; if neither does, fail here, at the
		// cause, not later in a menu that never opens.
		await expect(cell.locator('a[href^="/sessions/"]')).toBeVisible();

		await openDayMenu('Mon');
		await page.getByRole('menuitem', { name: '9B/Sc1, P1…' }).click();

		// The note form opens over the Slot's tile, and the note is asked for: a hole in the
		// week must stay explainable.
		const note = page.getByRole('textbox', { name: 'Block 9B/Sc1, P1' });
		await expect(note).toBeVisible();
		// The note is required: submitting without one keeps the form open and blocks nothing.
		await page.getByRole('button', { name: 'Block', exact: true }).click();
		await expect(note).toBeVisible();
		await expect(cell.locator('.hatched')).toHaveCount(0);
		await note.fill('Assembly');
		await page.getByRole('button', { name: 'Block', exact: true }).click();

		// The tile drains: the hatch and the note, in place of the tile it removed — the
		// shade mirroring the no-hatch check the test made before it blocked.
		await expect(cell.locator('.hatched')).toBeVisible();
		await expect(cell).toContainText('9B/Sc1');
		await expect(cell).toContainText('Assembly');

		// Collapsing the column takes the tiles away, but not the unblock: the same menu still
		// holds it. A day that is already off offers no "Block one Slot".
		await blockDayFromHeader('Mon');
		await openDayMenu('Mon');
		await expect(page.getByRole('menuitem', { name: /, P\d+…$/ })).toHaveCount(0);
		await page.getByRole('menuitem', { name: 'Unblock 9B/Sc1, P1' }).click();

		// No Blocked Slot left behind — the menu no longer offers the unblock.
		await openDayMenu('Mon');
		await expect(page.getByRole('menuitem', { name: 'Unblock 9B/Sc1, P1' })).toHaveCount(0);
		await page.keyboard.press('Escape');

		// The day itself goes back too, and Monday's P1 carries its tile again — both writes
		// undone, leaving no Blocked Slot and no Blocked Day behind.
		await unblockDayFromHeader('Mon');
		await expect(cell).not.toContainText('Assembly');
		await expect(cell.locator('a[href^="/sessions/"]')).toHaveCount(1);
	});

	test('a refused note stays in the form, and the corrected one blocks', async () => {
		// The same week the previous test landed on: one of the two weeks after TODAY's carries the
		// Slots' letter, and Monday's P1 is 9B/Sc1's Slot.
		const monday = mondayOf(TODAY);
		const cell = page.locator('tbody tr').nth(1).locator('td').first();
		for (const offset of [7, 14]) {
			await page.goto(`/calendar?week=${plusDays(monday, offset)}`);
			// Monday P1 is 9B/Sc1's Slot, and 9C/Sc1 tiles Tuesdays in both letters — so the
			// probe is the one cell the test acts on, not any tile on the page.
			if ((await cell.locator('a[href^="/sessions/"]').count()) > 0) break;
		}
		await expect(cell.locator('a[href^="/sessions/"]')).toBeVisible();
		const note = page.getByRole('textbox', { name: 'Block 9B/Sc1, P1' });

		// A pick is for the week it was made in: a navigation to the neighbouring week while the
		// note form is open drops it, and coming back must not reopen it (the effect on the
		// week's data). The dialog is modal, so the walk clicks the week links from the page
		// itself — a client-side navigation, with the dialog still open when it starts.
		await openDayMenu('Mon');
		await page.getByRole('menuitem', { name: '9B/Sc1, P1…' }).click();
		await expect(note).toBeVisible();
		const here = page.url();
		await page.locator('[aria-label="Next Teaching Week"]').evaluate((el) => {
			if (!(el instanceof HTMLElement)) throw new Error('Next Teaching Week is not an HTMLElement');
			el.click();
		});
		await expect(page).not.toHaveURL(here);
		await expect(note).toHaveCount(0);
		await page.goBack();
		await expect(page).toHaveURL(here);
		await expect(note).toHaveCount(0);

		// A note of spaces only passes the browser's required check but the server refuses it:
		// the form stays open, what was typed stays in it, and the refusal is named.
		await openDayMenu('Mon');
		await page.getByRole('menuitem', { name: '9B/Sc1, P1…' }).click();
		await expect(note).toBeVisible();
		await note.fill('   ');
		await page.getByRole('button', { name: 'Block', exact: true }).click();
		await expect(page.getByRole('alert')).toContainText('A Blocked Slot needs a note.');
		await expect(note).toBeVisible();
		await expect(note).toHaveValue('   ');
		await expect(cell.locator('a[href^="/sessions/"]')).toHaveCount(1);

		// The correction: a real note blocks, closes the form, and drains the tile.
		await note.fill('Cover');
		await page.getByRole('button', { name: 'Block', exact: true }).click();
		await expect(note).toHaveCount(0);
		await expect(cell).toContainText('Cover');

		// Leave no Blocked Slot behind, the way the previous test did.
		await openDayMenu('Mon');
		await page.getByRole('menuitem', { name: 'Unblock 9B/Sc1, P1' }).click();
		await expect(cell).not.toContainText('Cover');
		await expect(cell.locator('a[href^="/sessions/"]')).toHaveCount(1);
	});

	test('closing the note form by Escape hands focus back to the day menu', async () => {
		const monday = mondayOf(TODAY);
		const cell = page.locator('tbody tr').nth(1).locator('td').first();
		let landedMonday = monday;
		for (const offset of [7, 14]) {
			landedMonday = plusDays(monday, offset);
			await page.goto(`/calendar?week=${landedMonday}`);
			if ((await cell.locator('a[href^="/sessions/"]').count()) > 0) break;
		}
		await expect(cell.locator('a[href^="/sessions/"]')).toBeVisible();
		const note = page.getByRole('textbox', { name: 'Block 9B/Sc1, P1' });

		await openDayMenu('Mon');
		await page.getByRole('menuitem', { name: '9B/Sc1, P1…' }).click();
		await expect(note).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(note).toHaveCount(0);
		// The dialog hands focus back to where it found it — the day's menu trigger.
		await expect(page.locator(`#day-menu-${landedMonday}`)).toBeFocused();
	});

	test('cancel returns to the week the teacher was on with nothing saved', async () => {
		// Land on a chosen week first, so "the week the teacher was on" is a fact to check.
		const selected = page.locator('[aria-current="true"]').first();
		const href = (await selected.getAttribute('href')) ?? '';
		await page.locator(`a[href="${href}"]`).click();
		await expect(page).toHaveURL(href);

		await page.getByRole('button', { name: 'Set up year' }).click();
		await page.getByLabel('Autumn 1 opening date').fill('2027-09-01');
		await page.getByRole('button', { name: 'Cancel' }).click();

		// The same week, still selected — and the draft walked away from is gone.
		await expect(page).toHaveURL(href);
		await expect(page.locator('[aria-current="true"]').first()).toHaveAttribute('href', href);

		await page.getByRole('button', { name: 'Set up year' }).click();
		const reopened = await page.getByLabel('Autumn 1 opening date').inputValue();
		expect(reopened).not.toBe('2027-09-01');
		await page.getByRole('button', { name: 'Cancel' }).click();
	});

	// The two arrows step the year the way the ribbon does. Each is handed a week commencing date,
	// not a link, so this asserts where the arrow lands and not merely that it is there.
	test('the previous and next arrows step to the neighbouring Teaching Week', async () => {
		await page.goto('/calendar');

		const here = await page.locator('[aria-current="true"]').first().getAttribute('href');
		const before = await page
			.locator(`a[href="${here}"]`)
			.locator('xpath=preceding-sibling::a[1]')
			.getAttribute('href');

		await page.getByLabel('Previous Teaching Week').click();
		await expect(page).toHaveURL(before ?? '');

		await page.getByLabel('Next Teaching Week').click();
		await expect(page).toHaveURL(here ?? '');
	});

	// "Today" is the way back from anywhere in the year: it lands on the week a bare load opens
	// on — the Teaching Week containing today, the next one over a break, or the last of the
	// year. Already on that week, it stands down.
	test('the Today button returns to the week a bare load opens on', async () => {
		await page.goto('/calendar');
		await expect(page.getByRole('button', { name: 'Today' })).toBeDisabled();

		const home = await page.locator('[aria-current="true"]').first().getAttribute('href');
		await page.getByLabel('Next Teaching Week').click();
		await page.getByRole('link', { name: 'Today' }).click();
		await expect(page).toHaveURL(home ?? '');
	});

	test('a planner with no Term set opens setup mode by itself', async () => {
		runFixture('clear-terms');

		await page.goto('/calendar');

		// The first-run empty state of the year: no grid to show, so the setup is already open.
		await expect(page.getByRole('button', { name: 'Save year' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Set up year' })).toBeHidden();
		await expect(page.locator('[data-term-rows] input[type="date"]')).toHaveCount(12);
	});
});
