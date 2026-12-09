import Database from 'better-sqlite3';
import type * as NodeFs from 'node:fs';
import {
	closeSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	rmSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { openDatabase, runMigrations, type Client } from '../db';
import * as schema from '../db/schema';
import {
	attachmentsDir,
	bellOf,
	createBellSchedule,
	createClass,
	createCourse,
	createEvent,
	listBellSchedules,
	takeEventSlot
} from '../planner';
import { ATTACHMENT_PREFIX, DATABASE_ENTRY, createBackup } from './backup';
import { RestoreRefused, restoreBackup } from './restore';
import { sizeOfFd, tarChunks } from './tar';

// The one path `rmSync` refuses to remove, as a deployment running under another user can leave
// live storage. A permission bit cannot stand in for it: the suite may run as root, which no file
// mode stops.
const unremovable = vi.hoisted(() => ({ path: null as string | null }));
vi.mock('node:fs', async (importOriginal) => {
	const fs = await importOriginal<typeof NodeFs>();
	return {
		...fs,
		rmSync: (...args: Parameters<typeof fs.rmSync>) => {
			if (args[0] === unremovable.path) {
				throw Object.assign(new Error(`EACCES: permission denied, rm '${args[0]}'`), {
					code: 'EACCES'
				});
			}
			fs.rmSync(...args);
		}
	};
});

const dirs: string[] = [];
afterEach(() => {
	unremovable.path = null;
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function instance(migrationsFolder = 'drizzle') {
	const dir = mkdtempSync(join(tmpdir(), 'planner-backup-'));
	dirs.push(dir);
	const databaseUrl = join(dir, 'planner.db');
	const opened = openDatabase(databaseUrl);
	runMigrations(opened.client, migrationsFolder);
	return { dir, databaseUrl, ...opened };
}

/** The migrations folder as an earlier version of the planner shipped it: everything but the last
 * migration, so a Backup made with it is one that has to be upgraded. */
function olderMigrations(): string {
	const dir = mkdtempSync(join(tmpdir(), 'planner-migrations-'));
	dirs.push(dir);
	const names = readdirSync('drizzle').sort();
	const last = names[names.length - 1];
	for (const name of names) {
		if (name !== last) cpSync(join('drizzle', name), join(dir, name), { recursive: true });
	}
	return dir;
}

// Two Attachments, one of them larger than a tar read chunk, so a boundary bug shows.
function populate(source: ReturnType<typeof instance>) {
	const [course] = source.db.insert(schema.course).values({ name: 'Physics' }).returning().all();
	const [topic] = source.db
		.insert(schema.topic)
		.values({ name: 'Forces', courseId: course.id })
		.returning()
		.all();
	const [lesson] = source.db
		.insert(schema.lesson)
		.values({ title: 'Intro', topicId: topic.id, position: 0 })
		.returning()
		.all();

	const files = [new Uint8Array(200_000).map((_, i) => i % 251), new TextEncoder().encode('hi')];
	mkdirSync(attachmentsDir(source.databaseUrl), { recursive: true });
	return files.map((bytes, position) => {
		const [row] = source.db
			.insert(schema.attachment)
			.values({
				lessonId: lesson.id,
				filename: `f${position}.txt`,
				mimeType: 'text/plain',
				size: bytes.length,
				position
			})
			.returning()
			.all();
		writeFileSync(join(attachmentsDir(source.databaseUrl), row.id), bytes);
		return { id: row.id, bytes };
	});
}

async function collect(body: ReadableStream<Uint8Array>) {
	return new Uint8Array(await new Response(body).arrayBuffer());
}

/** An archive built from files on disk, so a test can add an entry `createBackup` never writes. */
async function archiveOf(files: { name: string; path: string }[]) {
	const entries = files.map((file) => {
		const fd = openSync(file.path, 'r');
		return { name: file.name, size: sizeOfFd(fd), fd };
	});
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			for (const chunk of tarChunks(entries)) controller.enqueue(chunk);
			controller.close();
		}
	});
	try {
		return await collect(stream);
	} finally {
		for (const entry of entries) closeSync(entry.fd);
	}
}

function streamOf(bytes: Uint8Array<ArrayBuffer>) {
	return new Response(bytes).body!;
}

function restoreInto(
	target: ReturnType<typeof instance>,
	archive: Uint8Array<ArrayBuffer>,
	body: ReadableStream<Uint8Array> = streamOf(archive)
) {
	const done = restoreBackup({
		body,
		contentLength: archive.length,
		databaseUrl: target.databaseUrl,
		client: target.client,
		migrationsFolder: 'drizzle'
	});
	// The live connection is the one Restore wrote through, so it is the one to read afterwards.
	return { done, target };
}

const scratch = (target: ReturnType<typeof instance>) =>
	readdirSync(target.dir).filter((name) => name.startsWith('.'));

const schemaOf = (client: Client) =>
	client
		.prepare<[], { name: string; sql: string }>(
			"SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name"
		)
		.all();

describe('Back up then Restore', () => {
	test('an empty instance gets every record and every Attachment byte', async () => {
		const source = instance();
		const attachments = populate(source);
		const backup = createBackup(source.client, source.databaseUrl);
		const archive = await collect(backup.body);
		expect(archive.length).toBe(backup.size);

		const target = instance();
		const restore = restoreInto(target, archive);
		await restore.done;

		expect(
			target.db
				.select()
				.from(schema.course)
				.all()
				.map((c) => c.name)
		).toEqual(['Physics']);
		for (const { id, bytes } of attachments) {
			const path = join(attachmentsDir(target.databaseUrl), id);
			expect(new Uint8Array(readFileSync(path))).toEqual(bytes);
		}
		expect(scratch(target)).toEqual([]);
	});

	test('an Event, its Event Slots and its notes come back with it', async () => {
		const source = instance();
		const event = createEvent(source.db, { name: 'Y11 intervention', kind: 'intervention' });
		takeEventSlot(source.db, { eventId: event.id, week: 'A', day: 1, position: 0, from: null });
		source.db
			.insert(schema.eventNote)
			.values({ eventId: event.id, date: '2026-09-07', body: 'Past paper Q4' })
			.run();
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		await restoreInto(target, archive).done;

		const restored = target.db.select().from(schema.event).all();
		expect(restored.map((e) => [e.name, e.kind])).toEqual([['Y11 intervention', 'intervention']]);
		expect(target.db.select().from(schema.eventSlot).all()).toHaveLength(1);
		expect(
			target.db
				.select()
				.from(schema.eventNote)
				.all()
				.map((n) => n.body)
		).toEqual(['Past paper Q4']);
	});

	test('Bell Schedules, the Class that follows one and a duty at its Lunch come back', async () => {
		const source = instance();
		const course = createCourse(source.db, { name: 'Physics' });
		const cls = createClass(source.db, { label: '12X/Ph', courseId: course.id });
		const t = (starts: string, ends: string) => ({ starts, ends });
		const lower = createBellSchedule(source.db, {
			name: 'Lower',
			times: {
				1: t('08:50', '09:50'),
				2: t('09:50', '10:50'),
				8: t('10:50', '11:10'),
				3: t('11:10', '12:10'),
				9: t('12:10', '12:40'),
				4: t('12:40', '13:40'),
				5: t('13:40', '14:40'),
				6: t('14:40', '15:40')
			}
		});
		const duty = createEvent(source.db, { name: 'Canteen duty', kind: 'duty' });
		takeEventSlot(source.db, {
			eventId: duty.id,
			week: 'A',
			day: 1,
			position: 9,
			scheduleId: lower.id,
			from: null
		});
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		await restoreInto(target, archive).done;

		expect(bellOf(target.db)).toEqual({
			schedules: listBellSchedules(source.db),
			classSchedules: { [cls.id]: lower.id }
		});
		expect(target.db.select().from(schema.eventSlot).all()).toMatchObject([
			{ position: 9, scheduleId: lower.id }
		]);
	});

	test('an Attachment added after the copy is taken is left out', async () => {
		const source = instance();
		populate(source);
		const backup = createBackup(source.client, source.databaseUrl);
		writeFileSync(join(attachmentsDir(source.databaseUrl), 'late'), 'late');
		const archive = await collect(backup.body);

		expect(new TextDecoder('latin1').decode(archive)).not.toContain('attachments/late');
	});

	test('cancelling the download leaves no copy of the database behind', async () => {
		const source = instance();
		populate(source);
		const backup = createBackup(source.client, source.databaseUrl);
		await backup.body.cancel();

		expect(scratch(source)).toEqual([]);
	});

	test('an Attachment deleted while the Backup streams is still in the archive', async () => {
		const source = instance();
		const attachments = populate(source);
		const last = attachments[1];
		const backup = createBackup(source.client, source.databaseUrl);

		// Take one chunk, then delete the Attachment the stream has not reached yet: the fd Back up
		// took at the start is what keeps its bytes.
		const reader = backup.body.getReader();
		const chunks: Uint8Array[] = [];
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			if (chunks.length === 1) unlinkSync(join(attachmentsDir(source.databaseUrl), last.id));
		}
		const archive = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
		let offset = 0;
		for (const chunk of chunks) {
			archive.set(chunk, offset);
			offset += chunk.length;
		}
		expect(archive.length).toBe(backup.size);

		const target = instance();
		const restore = restoreInto(target, archive);
		await restore.done;
		for (const { id, bytes } of attachments) {
			expect(new Uint8Array(readFileSync(join(attachmentsDir(target.databaseUrl), id)))).toEqual(
				bytes
			);
		}
	});

	test('an older Backup is upgraded to the current schema by the full migrations folder', async () => {
		const source = instance(olderMigrations());
		const [course] = source.db.insert(schema.course).values({ name: 'Physics' }).returning().all();
		const [topic] = source.db
			.insert(schema.topic)
			.values({ name: 'Forces', courseId: course.id })
			.returning()
			.all();
		source.db
			.insert(schema.lesson)
			.values({ title: 'Intro', topicId: topic.id, position: 0 })
			.run();

		const archive = await collect(createBackup(source.client, source.databaseUrl).body);
		const target = instance();
		const restore = restoreInto(target, archive);
		await restore.done;

		expect(
			target.db
				.select()
				.from(schema.course)
				.all()
				.map((row) => row.name)
		).toEqual(['Physics']);
		expect(
			target.db
				.select()
				.from(schema.lesson)
				.all()
				.map((row) => row.title)
		).toEqual(['Intro']);
		expect(schemaOf(target.client)).toEqual(schemaOf(instance().client));
	});
});

describe('Restore refuses before it writes anything', () => {
	async function refused(
		archive: (good: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>,
		message: RegExp
	) {
		const source = instance();
		populate(source);
		const good = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		const restore = restoreInto(target, archive(good));
		await expect(restore.done).rejects.toThrow(RestoreRefused);
		await expect(restore.done).rejects.toThrow(message);

		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	}

	test('a truncated Backup', async () => {
		await refused((good) => good.slice(0, good.length - 1000), /damaged/);
	});

	test('a file that is not a Backup', async () => {
		await refused(() => new TextEncoder().encode('just some text'.repeat(100)), /not a Backup/);
	});

	test('a Backup from a newer version', async () => {
		const source = instance();
		populate(source);
		source.client.exec(
			"INSERT INTO __drizzle_migrations (hash, created_at, name) VALUES ('x', 1, '99999999999999_from_the_future')"
		);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		const restore = restoreInto(target, archive);
		await expect(restore.done).rejects.toThrow(/newer version/);
		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	});

	test('an Attachment whose file is not the size its row records', async () => {
		const source = instance();
		const [first] = populate(source);
		source.client.prepare('UPDATE attachment SET size = size + 1 WHERE id = ?').run(first.id);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		await expect(restoreInto(target, archive).done).rejects.toThrow(RestoreRefused);
		expect(scratch(target)).toEqual([]);
	});

	test('a staged file that no Attachment row names', async () => {
		const source = instance();
		const copy = join(source.dir, 'copy.db');
		source.client.exec(`VACUUM INTO '${copy}'`);
		const stray = join(source.dir, 'stray');
		writeFileSync(stray, 'no row names this');
		const archive = await archiveOf([
			{ name: DATABASE_ENTRY, path: copy },
			{ name: `${ATTACHMENT_PREFIX}stray`, path: stray }
		]);

		const target = instance();
		await expect(restoreInto(target, archive).done).rejects.toThrow(RestoreRefused);
		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	});

	test('a Backup whose rows point at records it does not contain', async () => {
		const source = instance();
		populate(source);
		// A copy taken while the database held an orphan. Restore has to refuse it, or the broken
		// reference moves into the fresh instance and every later write on that row fails.
		source.client.exec('PRAGMA foreign_keys = OFF');
		source.client.exec("UPDATE attachment SET lesson_id = 'missing'");
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		await expect(restoreInto(target, archive).done).rejects.toThrow(/inconsistent/);
		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	});

	test('an instance that already holds planner data', async () => {
		const source = instance();
		populate(source);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		target.db.insert(schema.course).values({ name: 'Mine' }).run();
		await expect(restoreInto(target, archive).done).rejects.toThrow(/already holds data/);
		expect(target.db.select().from(schema.course).all()).toHaveLength(1);
	});

	test('the upload is unpacked straight from the request, with no second copy on disk', async () => {
		const source = instance();
		populate(source);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		const seen = new Set<string>();
		// One tar block per pull, so the restore asks for more of the upload after it has opened the
		// first entry. A runtime is free to deliver the whole body as one chunk, which would leave
		// nothing to observe mid-upload.
		let offset = 0;
		const body = new ReadableStream<Uint8Array>({
			pull(controller) {
				// What the scratch folder holds while the restore is still reading the upload.
				for (const dir of scratch(target)) {
					for (const name of readdirSync(join(target.dir, dir))) seen.add(name);
				}
				if (offset >= archive.length) {
					controller.close();
					return;
				}
				controller.enqueue(archive.slice(offset, offset + 512));
				offset += 512;
			}
		});

		await restoreInto(target, archive, body).done;

		expect(seen).not.toContain('upload.tar');
		expect(seen).toContain(DATABASE_ENTRY);
	});

	test('a Backup carrying a table this version does not have', async () => {
		const source = instance();
		const attachments = populate(source);
		const copy = join(source.dir, 'copy.db');
		source.client.exec(`VACUUM INTO '${copy}'`);
		const altered = new Database(copy);
		altered.exec('CREATE TABLE surprise (id TEXT)');
		altered.close();
		const archive = await archiveOf([
			{ name: DATABASE_ENTRY, path: copy },
			...attachments.map(({ id }) => ({
				name: `${ATTACHMENT_PREFIX}${id}`,
				path: join(attachmentsDir(source.databaseUrl), id)
			}))
		]);

		const target = instance();
		await expect(restoreInto(target, archive).done).rejects.toThrow(/not a Backup/);
		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	});

	test('an instance that already has a user', async () => {
		const source = instance();
		populate(source);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		target.client.exec("INSERT INTO user (id, name, email) VALUES ('u1', 'Ed', 'ed@example.com')");
		await expect(restoreInto(target, archive).done).rejects.toThrow(/already has an account/);
		expect(target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
	});
});

describe('A Restore that fails while writing the live instance', () => {
	test('rolls back the database and leaves the connection usable', async () => {
		const source = instance();
		populate(source);
		const archive = await collect(createBackup(source.client, source.databaseUrl).body);

		const target = instance();
		// Live storage the copy cannot empty, holding a file the failed Restore must leave alone.
		const live = attachmentsDir(target.databaseUrl);
		mkdirSync(live, { recursive: true });
		writeFileSync(join(live, 'keep'), 'x');
		unremovable.path = live;

		const restore = restoreInto(target, archive);
		const failure = await restore.done.catch((cause: unknown) => cause);
		// The Restore got past every check and died while emptying live storage, after the rows
		// had been copied.
		expect(failure).toBeInstanceOf(Error);
		expect(failure).not.toBeInstanceOf(RestoreRefused);
		expect(readdirSync(live)).toEqual(['keep']);
		// The same open connection, on the migrated schema, is empty: the transaction rolled back
		// and the wizard is still open.
		expect(restore.target.db.select().from(schema.course).all()).toEqual([]);
		expect(scratch(target)).toEqual([]);
		expect(restore.target.client.prepare('PRAGMA journal_mode').get()).toEqual({
			journal_mode: 'wal'
		});
		expect(restore.target.client.prepare('PRAGMA foreign_keys').get()).toEqual({
			foreign_keys: 1
		});
		expect(
			restore.target.client
				.prepare<[], { name: string }>('PRAGMA database_list')
				.all()
				.map((row) => row.name)
		).not.toContain('staged');
	});
});
