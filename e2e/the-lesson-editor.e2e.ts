import { test, expect, type Page, type Route } from '@playwright/test';
import { expectLessonPage, login, resetTo, runFixture } from './helpers.ts';

// The Lesson editor's Sequence-aware controls (ADR-0026): Delete asks when a Class's Sequence
// holds the Lesson, and a Standalone Lesson is filed in a Topic from the picker. Reads the
// standard state. The Delete test adds its own Lesson at the end of 9B/Sc1's Sequence: Motion is
// Fixed on a day 9B/Sc1 has a Slot, and a Fixed Lesson refuses delete before it asks.

test.beforeAll(() => {
	resetTo('standard');
});

test.describe('the Lesson editor and Sequences', () => {
	test.use({ viewport: { width: 1280, height: 720 } });

	test('Delete Lesson on a Lesson a Sequence holds names the Class, and Cancel keeps it', async ({
		page
	}) => {
		const id = runFixture('add-lesson', '9B/Sc1', 'Delete target').trim();
		await login(page, `/lessons/${id}`);
		await expectLessonPage(page);

		await page.getByRole('button', { name: 'Delete Lesson' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('9B/Sc1');

		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(dialog).toHaveCount(0);
		await expect(page).toHaveURL(`/lessons/${id}`);

		await page.getByRole('button', { name: 'Delete Lesson' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(page).not.toHaveURL(/\/lessons\//);
		const gone = await page.goto(`/lessons/${id}`);
		expect(gone?.status()).toBe(404);
	});

	test('the Choose a Topic… picker files a Standalone Lesson in a Topic', async ({ page }) => {
		const id = runFixture('create-standalone-lesson', 'Picker carousel').trim();
		await login(page, `/lessons/${id}`);
		await expectLessonPage(page);

		const picker = page.getByLabel('Topic', { exact: true });
		await expect(picker).toHaveValue('');
		await picker.selectOption({ label: 'Forces' });

		// Filed: the Topic is now a field with a Course breadcrumb, and the picker is gone.
		await expect(page.getByRole('link', { name: /KS3 Science/ })).toContainText('Forces');
		await expect(page.getByText('Standalone Lesson', { exact: true })).toHaveCount(0);
		await expect(page.getByText(/^Lesson \d+ of \d+$/)).toBeVisible();
	});
});

// #422: a plan typed with no blur, and a tab reloaded mid-sentence, both keep their words.
test.describe('the Lesson editor saving a plan without a blur', () => {
	test.use({ viewport: { width: 1280, height: 720 } });

	const planOf = (page: Page) => page.getByRole('textbox', { name: 'Notes & objectives' });
	const bodyOf = (page: Page) => page.locator('#lesson-form [name="body"]');

	async function openBlank(page: Page, title: string) {
		const id = runFixture('create-standalone-lesson', title).trim();
		await login(page, `/lessons/${id}`);
		await expectLessonPage(page);
		return id;
	}

	async function deleteLesson(page: Page) {
		await page.getByRole('button', { name: 'Delete Lesson' }).click();
		await expect(page).not.toHaveURL(/\/lessons\//);
	}

	test('a plan typed and left alone is saved once typing pauses', async ({ page }) => {
		await openBlank(page, 'Debounced plan');
		const saved = page.waitForResponse((response) => response.url().includes('updateLesson'));
		await planOf(page).click();
		await page.keyboard.insertText('Cells and batteries');
		await saved;

		await page.reload();
		await expectLessonPage(page);
		await expect(bodyOf(page)).toHaveValue('Cells and batteries');
		await deleteLesson(page);
	});

	test('a plan reloaded at once is flushed as the page unloads', async ({ page }) => {
		await openBlank(page, 'Flushed plan');
		await planOf(page).click();
		await page.keyboard.insertText('Past papers');
		await page.reload();

		await expectLessonPage(page);
		await expect(bodyOf(page)).toHaveValue('Past papers');
		await deleteLesson(page);
	});
});

// Title and plan each save on blur, so two saves can be in flight at once. A move off the Lesson
// waits for all of them, whichever answers first.
test.describe('the Lesson editor leaving while saves are in flight', () => {
	test.use({ viewport: { width: 1280, height: 720 } });

	// Holds every blur save until the test sends it on. The debounced autosave asks for no JSON
	// reply, and passes straight through.
	async function openHoldingSaves(page: Page) {
		const id = runFixture('find-lesson-id', 'Speed').trim();
		await login(page, `/lessons/${id}`);
		await expectLessonPage(page);
		const held: Route[] = [];
		await page.route(/updateLesson/, async (route) => {
			if (route.request().headers().accept.includes('application/json')) held.push(route);
			else await route.continue();
		});
		return { held, url: page.url() };
	}

	async function editTitle(page: Page) {
		const title = page.getByRole('textbox', { name: 'Lesson title' });
		await title.fill('Speed');
		await title.blur();
	}

	async function editPlan(page: Page) {
		const plan = page.getByRole('textbox', { name: 'Notes & objectives' });
		await plan.click();
		await page.keyboard.insertText('Ticker timers. ');
		await plan.blur();
	}

	// Sends a held save on, and waits for the page to reload its data and settle.
	async function finish(page: Page, save: Route | undefined) {
		const reloaded = page.waitForResponse((response) => response.url().includes('__data.json'));
		await save?.continue();
		await (await reloaded).finished();
		await page.waitForTimeout(500);
	}

	const moves = [
		{
			name: 'a link off the page',
			go: (page: Page) => page.getByRole('link', { name: /KS3 Science/ }).click()
		},
		{
			name: 'stepping to the next Lesson',
			go: (page: Page) => page.getByRole('button', { name: 'Next Lesson' }).click()
		}
	];
	const orders = [
		{ name: 'the first save answers first', first: 0, last: 1 },
		{ name: 'the second save answers first', first: 1, last: 0 }
	];

	for (const move of moves) {
		for (const order of orders) {
			test(`${move.name} waits for both saves when ${order.name}`, async ({ page }) => {
				const { held, url } = await openHoldingSaves(page);
				await editTitle(page);
				await editPlan(page);
				await expect.poll(() => held.length).toBe(2);

				await finish(page, held[order.first]);
				await move.go(page);
				await page.waitForTimeout(500);
				await expect(page).toHaveURL(url);

				await held[order.last]?.continue();
				await expect(page).not.toHaveURL(url);
			});
		}

		test(`${move.name} waits for a save that starts during the wait`, async ({ page }) => {
			const { held, url } = await openHoldingSaves(page);
			await editTitle(page);
			await expect.poll(() => held.length).toBe(1);
			await move.go(page);
			await editPlan(page);
			await expect.poll(() => held.length).toBe(2);

			await finish(page, held[0]);
			await expect(page).toHaveURL(url);

			await held[1]?.continue();
			await expect(page).not.toHaveURL(url);
		});
	}
});
