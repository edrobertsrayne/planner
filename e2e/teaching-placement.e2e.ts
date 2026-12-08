import { test, expect, type Page } from '@playwright/test';
import { formatDate } from '../src/lib/date.ts';
import {
	EMAIL,
	PASSWORD,
	isoDate,
	mondayOf,
	plusDays,
	resetTo,
	runFixture,
	weekdayOf,
	openSchedule
} from './helpers.ts';

// Covers the doors a teacher places and removes a Lesson from (issue #254): an Open Slot's
// Session page, reached from a Calendar tile or the Class page's Sequence, and the Calendar day
// menu, plus the Calendar tile's dashed-ring mark.
// Reads 9C/Sc1 from the standard state: it has no Topic, so its Tuesday P3 Slot in every week is an Open Slot.
// The last test reads 9B/Sc1's next Session instead — a Topic Lesson — and leaves the Teaching
// note it types there.
test.beforeAll(() => {
	resetTo('standard');
});

// The next Tuesday on or after `iso` — 9C/Sc1's one weekly Slot, in every Teaching Week letter.
function nextTuesday(iso: string): string {
	let date = iso;
	while (weekdayOf(date) !== 2) date = plusDays(date, 1);
	return date;
}

async function login(page: Page, email: string, password: string) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Log in' }).click();
	await expect(page).toHaveURL('/');
}

async function openSessionAndExpect(page: Page) {
	await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
	await expect(page.getByLabel('How it went')).toBeVisible();
}

// An Open Slot has no Lesson, so its Session page has no note field (ADR-0026).
async function openOpenSlotAndExpect(page: Page) {
	await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
	await expect(page.getByLabel('How it went')).toHaveCount(0);
}

async function expectSessionClosed(page: Page) {
	await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
}

// Types into the Teaching note and waits for its autosave — a roughly 1 s debounce — to answer,
// so a reload reads what was written rather than racing the write.
async function typeNote(page: Page, text: string) {
	const note = page.getByLabel('How it went');
	await note.click();
	const saved = page.waitForResponse(
		(r) => r.url().endsWith('/session') && r.request().method() === 'POST'
	);
	await note.pressSequentially(text);
	await saved;
}

test.describe.serial('Placing and removing a Lesson', () => {
	let page: Page;

	// One day's head cell, where its menu button lives — the same helper the-calendar-setup.e2e.ts
	// uses for the day menu.
	function dayHead(day: string) {
		return page.locator('thead th').filter({ hasText: day });
	}

	async function openDayMenu(day: string) {
		await dayHead(day)
			.getByRole('button', { name: /actions$/ })
			.click();
	}

	test.beforeAll(async ({ browser }) => {
		page = await browser.newPage();
		await login(page, EMAIL, PASSWORD);
	});

	test.afterAll(async () => {
		await page.close();
	});

	test('placing a Lesson from an Open Slot tile creates it and marks the tile with its dashed ring', async () => {
		// Three weeks out — well inside Term 2 (isoDate(-14) to isoDate(56) in the standard state).
		const tuesday = nextTuesday(isoDate(21));
		await page.goto(`/calendar?week=${mondayOf(tuesday)}`);
		const cell = page.locator('td').filter({ hasText: '9C/Sc1' });

		await page.getByRole('link', { name: '9C/Sc1 Open Slot' }).click();
		await openOpenSlotAndExpect(page);
		await expect(page.getByRole('heading', { name: 'Place a Lesson' })).toBeVisible();
		await expect(
			page.getByText(
				"A Lesson with no Topic, scheduled directly on this occasion. It will not be part of 9C/Sc1's Course sequence."
			)
		).toBeVisible();

		await page.getByRole('textbox', { name: 'Lesson title', exact: true }).fill('Revision session');
		await page.getByRole('button', { name: 'Place' }).click();

		// The Session page shows the placed Lesson read-only: no title, plan, Length or
		// Draft/Planned control (ADR-0022).
		await expect(page.getByText('Standalone Lesson · Placed')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Revision session' })).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Lesson title', exact: true })).toHaveCount(0);
		await expect(page.getByRole('radio', { name: 'Planned' })).toHaveCount(0);

		// The plan is written in the Lesson editor.
		await page.getByRole('link', { name: 'Open in Lesson editor' }).click();
		await expect(page.getByRole('textbox', { name: 'Lesson title', exact: true })).toHaveValue(
			'Revision session'
		);
		await page
			.getByRole('textbox', { name: 'Notes & objectives' })
			.fill('Revise the whole unit, past paper Q1-6.');
		// The plan saves on blur and the status posts on the toggle (ADR-0022). Each write ends
		// by invalidating the page data, and Back clicked inside that patch is lost (the flake
		// family in issue #352): each write waits for its response, and the page settles before
		// Back leaves it.
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('updateLesson')),
			page.getByRole('textbox', { name: 'Notes & objectives' }).blur()
		]);
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('setLessonStatus')),
			page.getByRole('radio', { name: 'Planned' }).click()
		]);
		await expect(page.getByRole('radio', { name: 'Planned' })).toBeChecked();
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Back' }).click();
		await openSessionAndExpect(page);
		await expect(page.getByText('Revise the whole unit, past paper Q1-6.')).toBeVisible();
		await page.getByRole('button', { name: 'Back' }).click();
		await expectSessionClosed(page);

		await expect(cell).toContainText('9C/Sc1');
		await expect(cell).toContainText('Revision session');
		await expect(cell).toContainText('Standalone Lesson');
		await expect(cell.locator('[data-standalone-ring]')).toBeVisible();
	});

	test('opening the placed Lesson shows Standalone Lesson · Placed, and Remove placement returns the tile to an Open Slot', async () => {
		const cell = page.locator('td').filter({ hasText: '9C/Sc1' });

		await cell.getByRole('link').click();
		await openSessionAndExpect(page);
		await expect(page.getByText('Standalone Lesson · Placed')).toBeVisible();

		await page.getByRole('button', { name: 'Remove placement' }).click();
		await expect(page.getByRole('heading', { name: 'Open Slot' })).toBeVisible();

		await page.getByRole('button', { name: 'Back' }).click();
		await expectSessionClosed(page);

		await expect(page.getByRole('link', { name: '9C/Sc1 Open Slot' })).toBeVisible();
		await expect(cell.locator('[data-standalone-ring]')).toHaveCount(0);
	});

	test("placing from the Calendar day menu's Place a Lesson group lands on the Session page's Place-a-Lesson card", async () => {
		// A different week from the tile test above, so the two doors are proven independently.
		const tuesday = nextTuesday(isoDate(35));
		await page.goto(`/calendar?week=${mondayOf(tuesday)}`);

		await openDayMenu('Tue');
		await expect(page.getByRole('menuitem', { name: 'Open 9C/Sc1, P3 to place…' })).toBeVisible();
		await page.getByRole('menuitem', { name: 'Open 9C/Sc1, P3 to place…' }).click();

		await openOpenSlotAndExpect(page);
		await expect(page.locator('main')).toContainText('9C/Sc1');
		await expect(page.getByRole('heading', { name: 'Place a Lesson' })).toBeVisible();

		// No Lesson was placed here — landing on the card is the whole of this door's contract.
		await page.getByRole('button', { name: 'Back' }).click();
		await expectSessionClosed(page);
	});

	test("an Open Slot in the Class page's By week Sequence opens its Session page's Place-a-Lesson card", async () => {
		const classId = runFixture('find-class-id', '9C/Sc1');
		await openSchedule(page, `/classes/${classId}`);
		const slot = page.locator('[data-free]').first();
		await expect(slot).toHaveAttribute(
			'href',
			new RegExp(`^/sessions/${classId}/\\d{4}-\\d{2}-\\d{2}/3$`)
		);
		await slot.click();

		await openOpenSlotAndExpect(page);
		await expect(page.getByRole('heading', { name: 'Place a Lesson' })).toBeVisible();

		// Back returns to the Class page.
		await page.getByRole('button', { name: 'Back' }).click();
		await expect(page).toHaveURL(`/classes/${classId}?tab=schedule`);

		// In select mode a tap is for choosing Lessons, so an Open Slot opens nothing.
		await page.getByRole('button', { name: 'Select', exact: true }).click();
		await expect(slot).not.toHaveAttribute('href');
		await slot.click();
		await expect(page).toHaveURL(`/classes/${classId}?tab=schedule`);
		await expect(page.locator('[data-select-bar]')).toBeVisible();
	});

	test('a Blocked Day forces a placed Lesson off its anchor, reported by the Placements-moved alert', async () => {
		// A week not touched by any other test in this file or by teaching-flows.e2e.ts, with a
		// full week of room after it before Term 2's own end (isoDate(56)) for the shift-right
		// this test forces to land inside term.
		const tuesday = nextTuesday(isoDate(7));
		const shiftedTuesday = plusDays(tuesday, 7);

		await page.goto(`/calendar?week=${mondayOf(tuesday)}`);
		const cell = page.locator('td').filter({ hasText: '9C/Sc1' });

		await page.getByRole('link', { name: '9C/Sc1 Open Slot' }).click();
		await openOpenSlotAndExpect(page);
		await page
			.getByRole('textbox', { name: 'Lesson title', exact: true })
			.fill('Forced-move rehearsal');
		await page.getByRole('button', { name: 'Place' }).click();
		await expect(page.getByText('Standalone Lesson · Placed')).toBeVisible();
		await page.getByRole('button', { name: 'Back' }).click();
		await expectSessionClosed(page);

		// Blocking the Placement's own day is the one input that can force it off its anchor
		// with no note to carry the report — placementsMoved exists precisely for this (ADR-0022).
		await openDayMenu('Tue');
		await page.getByRole('menuitem', { name: 'Block day', exact: true }).click();

		await expect(
			page.getByText('A Placement moved because its Slot stopped being Available.')
		).toBeVisible();
		await expect(
			page.getByText(
				new RegExp(
					`9C/Sc1 · Forced-move rehearsal — was ${formatDate(tuesday)} P\\d+, now ${formatDate(shiftedTuesday)} P\\d+`
				)
			)
		).toBeVisible();
		// A Blocked Day renders as a single "Blocked Day" panel with no per-Class content — the
		// day head's own data-day-kind flips to "blocked", and the per-Class cell the Lesson sat
		// in disappears entirely, rather than a per-Class label search a whole-day block never
		// carries (and which would still pass with the Lesson left rendered).
		await expect(dayHead('Tue')).toHaveAttribute('data-day-kind', 'blocked');
		await expect(cell).toHaveCount(0);

		await page.goto(`/calendar?week=${mondayOf(shiftedTuesday)}`);
		const shiftedCell = page.locator('td').filter({ hasText: '9C/Sc1' });
		await expect(shiftedCell).toContainText('Forced-move rehearsal');
		await expect(shiftedCell.locator('[data-standalone-ring]')).toBeVisible();

		// Restore the state the tests that follow expect: unblocking returns the Slot to Available, and the
		// Placement's anchor is where it lands again (GLOSSARY.md: "returns when the Slot is
		// Available again") — so removal happens back on the original Tuesday, not the shifted one.
		await page.goto(`/calendar?week=${mondayOf(tuesday)}`);
		await openDayMenu('Tue');
		await page.getByRole('menuitem', { name: 'Unblock day' }).click();

		await expect(cell).toContainText('Forced-move rehearsal');
		await cell.getByRole('link').click();
		await openSessionAndExpect(page);
		await page.getByRole('button', { name: 'Remove placement' }).click();
		await expect(page.getByRole('heading', { name: 'Open Slot' })).toBeVisible();
		await page.getByRole('button', { name: 'Back' }).click();
		await expectSessionClosed(page);
		await expect(cell.locator('[data-standalone-ring]')).toHaveCount(0);
	});

	test('a day menu for a past week shows no Place a Lesson lines', async () => {
		// Well inside Term 1 (isoDate(-84) to isoDate(-21)) — a real teaching week, wholly in the
		// past. Placing is future-and-today only (unlike Blocking, which stays reachable after the
		// fact); this is the one rule under test, so the day menu opening at all — its "Block day"
		// line is date-independent — is what proves this is the same menu, just missing the group.
		const tuesday = nextTuesday(isoDate(-30));
		await page.goto(`/calendar?week=${mondayOf(tuesday)}`);

		await openDayMenu('Tue');
		await expect(page.getByRole('menuitem', { name: 'Block day', exact: true })).toBeVisible();
		await expect(page.getByText('Place a Lesson', { exact: true })).toBeHidden();
		await expect(page.getByRole('menuitem', { name: /to place…$/ })).toHaveCount(0);
		await page.keyboard.press('Escape');
	});

	// A Teaching note belongs to the Class and the Lesson (ADR-0026), so Placing a Lesson over the
	// occasion a Topic Lesson holds changes whose note the editor shows. The editor takes its text
	// once, on mount, so the panel must remount it for the new Lesson: otherwise the next keystroke
	// saves the Topic Lesson's text as the placed Lesson's note, with nothing said (issue #409).
	test('placing a Lesson over a noted Topic Lesson gives the placed Lesson its own note, and the Topic Lesson keeps its own', async () => {
		// 9B/Sc1's next Session carries Motion, the one Lesson left in its Sequence, so this
		// occasion is today or ahead whatever day the suite runs. The Agenda's All horizon reaches
		// it every day of the year.
		await page.goto('/?horizon=all');
		await page
			.locator('li')
			.filter({ hasText: '9B/Sc1' })
			.filter({ hasText: 'Motion' })
			.first()
			.locator('a[href^="/sessions/"]')
			.first()
			.click();
		await openSessionAndExpect(page);
		await expect(page.getByRole('heading', { name: 'Motion' })).toBeVisible();

		const original = 'Ratio tables went well';
		await typeNote(page, original);
		await page.reload();
		await expect(page.getByLabel('How it went')).toHaveText(original);

		// Place over the occasion. The Session now carries another Lesson, which has no note yet.
		// Over a Lesson the card waits closed behind its heading.
		await page.getByRole('heading', { name: 'Place a Lesson' }).click();
		await page.getByRole('textbox', { name: 'Lesson title', exact: true }).fill('Note target');
		await page.getByRole('button', { name: 'Place' }).click();
		await expect(page.getByText('Standalone Lesson · Placed')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Note target' })).toBeVisible();
		await expect(page.getByLabel('How it went')).toHaveText('');

		const placed = 'Placed note typed';
		await typeNote(page, placed);
		await page.reload();
		await expect(page.getByLabel('How it went')).toHaveText(placed);

		// Remove the placement: the occasion carries Motion again, and its own note with it —
		// never the text just written for the placed Lesson.
		await page.getByRole('button', { name: 'Remove placement' }).click();
		await expect(page.getByRole('heading', { name: 'Motion' })).toBeVisible();
		await expect(page.getByLabel('How it went')).toHaveText(original);
	});
});
