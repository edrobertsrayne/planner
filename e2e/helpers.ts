import {
	expect,
	type APIRequestContext,
	type APIResponse,
	type Browser,
	type Cookie,
	type Locator,
	type Page
} from '@playwright/test';
import { execFileSync } from 'node:child_process';

// Helpers the e2e files share. Not a test file: `testMatch` in playwright.config.ts only takes
// `*.e2e.ts`. Import from here before writing a local copy.
// Reads a response body as T at the boundary. Playwright types response.json() as any; the
// spec's assertions check the shape T names. SAFETY: the body is the server's parsed JSON, so
// a wrong T makes the expectation that reads it fail rather than the type checker.
export async function jsonAs<T>(response: APIResponse): Promise<T> {
	const body: unknown = await response.json();
	// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- SAFETY: see above.
	return body as T;
}

export const EMAIL = 'teacher@example.com';
export const PASSWORD = 'a-very-long-password';

// A scratch database, never the developer's own local.db (see issue #40), and the server's
// address. playwright.config.ts deletes the database before every run, so the suite starts with
// migrations applied and no user.
export const DATABASE_URL = 'e2e.db';
export const ORIGIN = 'http://localhost:4173';

// A megabyte, for the body-size limits the Attachments and Backup tests fill.
export const MB = 1024 * 1024;

// Fills the Login page the browser already shows and submits it. A test that expects a refusal, or
// signs in as someone else, calls this itself; `login` wraps it with the destination and the
// session it caches.
export async function signIn(page: Page, email: string, password: string) {
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Log in' }).click();
}

// The form login runs once after each reset. Later tests reuse its session cookies, so each test
// opens its page at once. sign-in-out.e2e.ts tests the form itself. If the stored session no
// longer works (the guard sends the page to /login), the form runs again. `origin` names another
// instance — the-backup.e2e.ts restores into its own copy — which gets a form login every time,
// since the cached cookies belong to the suite's own server.
let session: Cookie[] | undefined;

export async function login(page: Page, path = '/', origin = ORIGIN) {
	const target = new URL(path, origin).href;
	if (origin === ORIGIN && session) {
		await page.context().addCookies(session);
		await page.goto(target);
		if (new URL(page.url()).pathname !== '/login') return;
	}
	await page.goto(new URL('/login', origin).href);
	await signIn(page, EMAIL, PASSWORD);
	await expect(page).toHaveURL(new URL('/', origin).href);
	if (origin === ORIGIN) session = await page.context().cookies();
	if (target !== new URL('/', origin).href) await page.goto(target);
}

// The Class page opens on its Overview (ADR-0032); the Sequence is on the Schedule tab, which the
// address names.
export async function openSchedule(page: Page, path: string) {
	const url = new URL(path, ORIGIN);
	url.searchParams.set('tab', 'schedule');
	await page.goto(`${url.pathname}${url.search}`);
}

// The Course and Class of the standard state. A Class follows the Course, so the delete route's
// Class refusal is reachable.
export const FIXTURE_COURSE = 'KS3 Science';
export const FIXTURE_CLASS_LABEL = '9C/Sc1';

export const BEARER = (token: string) => ({ Authorization: `Bearer ${token}` });

// The standard state's Course, read through the API: the id the API files hang their records on.
export async function fixtureCourseId(request: APIRequestContext, token: string): Promise<string> {
	const courses = await jsonAs<{ id: string; name: string }[]>(
		await request.get('/api/courses', { headers: BEARER(token) })
	);
	const course = courses.find((c) => c.name === FIXTURE_COURSE);
	if (!course) throw new Error(`The standard state has no Course named ${FIXTURE_COURSE}.`);
	return course.id;
}

// Opens a page and logs the one user in.
export async function openPage(browser: Browser): Promise<Page> {
	const page = await browser.newPage();
	await login(page);
	return page;
}

// Reads the standing key from the Settings card. The token is shown in full, in a read-only
// field — there is no Generate step and no one-time display to catch it from.
export async function standingKey(page: Page): Promise<string> {
	await page.goto('/settings');
	const field = page.getByLabel('API key');
	await expect(field).toBeVisible();
	return (await field.inputValue()).trim();
}

// Clears e2e.db and its Attachments, then writes one known state, so a file runs alone or in
// any order. Each e2e file calls this first, in a top-level beforeAll. 'empty' has no user (the
// first-run wizard). 'standard' is the user, six Terms, KS3 Science > Forces > Speed, Motion,
// 9B/Sc1 and 9C/Sc1 with Slots, and one past Session (see `reset` in scripts/e2e-fixtures.ts).
export function resetTo(state: 'empty' | 'standard') {
	runFixture('reset', state, ORIGIN);
	session = undefined;
}

export function runFixture(...args: string[]): string {
	return execFileSync('npx', ['tsx', 'scripts/e2e-fixtures.ts', ...args], {
		cwd: process.cwd(),
		env: { ...process.env, DATABASE_URL },
		encoding: 'utf-8'
	});
}

// The day the whole suite runs on, whatever the real date: the server (PLANNER_NOW in
// playwright.config.ts) and the fixture script (scripts/e2e-fixtures.ts) both start their clock
// here, so a test written on one weekday holds on every other. A Wednesday, 08:00 in London.
export const TODAY = '2026-11-04';
export const PLANNER_NOW = `${TODAY}T08:00:00Z`;

// TODAY plus `offsetDays`, as an ISO date.
export function isoDate(offsetDays: number): string {
	return plusDays(TODAY, offsetDays);
}

export function plusDays(iso: string, days: number): string {
	const date = new Date(`${iso}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
}

export function weekdayOf(iso: string): number {
	return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

// The Monday of the ISO week `iso` falls in, from whichever day getUTCDay() reports.
export function mondayOf(iso: string): string {
	return plusDays(iso, -((weekdayOf(iso) + 6) % 7));
}

// The box a control gives a touch: its drawn box, and the larger of that and its invisible
// 44 px ::after (see touch-target.ts, which buttons carry; an input instead grows to min-h-11
// on touch). A checkbox is tapped through the label that wraps it (ready-tick.svelte), so that
// label is its hit area.
export async function expectBox44(control: Locator, wrapped = false) {
	const box = await control.evaluate((el, wrapped) => {
		const target = wrapped ? (el.closest('label') ?? el) : el;
		const after = (node: Element, side: 'width' | 'height') =>
			parseFloat(getComputedStyle(node, '::after')[side]) || 0;
		const rect = target.getBoundingClientRect();
		return {
			width: Math.max(rect.width, after(target, 'width')),
			height: Math.max(rect.height, after(target, 'height'))
		};
	}, wrapped);
	expect(box.width).toBeGreaterThanOrEqual(44);
	expect(box.height).toBeGreaterThanOrEqual(44);
}

export async function expectHitArea44(
	page: Page,
	name: string | RegExp,
	role: 'button' | 'link' | 'checkbox' | 'tab'
) {
	await expectBox44(page.getByRole(role, { name }).first(), role === 'checkbox');
}

export async function expectNoHorizontalScroll(page: Page) {
	const fits = await page.evaluate(
		() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
	);
	expect(fits).toBe(true);
}

// A refusal rides the app's toast convention; an older toast may still be on screen, so the
// reason is matched rather than any toast.
export async function expectToast(page: Page, fragment: string) {
	await expect(page.locator('[data-slot=toast]').filter({ hasText: fragment })).toBeVisible();
}

export async function openCourse(page: Page) {
	await login(page, '/courses');
	await page.getByRole('link', { name: 'KS3 Science' }).click();
}

// The Lesson editor shows its title as a field on a laptop or tablet, and as a heading on a phone.
export async function expectLessonPage(page: Page) {
	await expect(page).toHaveURL(/\/lessons\//);
	await expect(
		page
			.getByRole('textbox', { name: 'Lesson title', exact: true })
			.or(page.getByRole('heading', { level: 1 }))
	).toBeVisible();
}

// The Lesson editor of Speed by its address: the Courses screen is not usable at every size yet.
export async function openLesson(page: Page) {
	await login(page, `/lessons/${runFixture('find-lesson-id', 'Speed').trim()}`);
	await expectLessonPage(page);
}

// The Lesson editor of Speed, opened from the Courses screen as Ed opens it.
export async function openLessonFromCourses(page: Page) {
	await openCourse(page);
	await page.getByRole('link', { name: 'Forces' }).click();
	await page.getByRole('link', { name: 'Speed', exact: true }).click();
	await expectLessonPage(page);
}

// A Session page with a Lesson, opened from the first Agenda row that carries one, the way the
// teacher opens it. Returns the address, so a test can reload it or open it directly.
export async function openSessionWithLesson(page: Page): Promise<string> {
	await login(page);
	const row = page
		.locator('li')
		.filter({ has: page.locator('a[href^="/sessions/"]') })
		.filter({ hasNotText: 'Open Slot' })
		.first();
	await row.locator('a[href^="/sessions/"]').first().click();
	await expect(page.getByLabel('How it went')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open in Lesson editor' })).toBeVisible();
	return new URL(page.url()).pathname;
}
