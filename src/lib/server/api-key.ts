import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db/client';
import { apiKey } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import type { RequestEvent } from '@sveltejs/kit';

// A fresh Response per call — a Response body can be read only once, so a shared constant would
// serve the first 401 and lock the body of every one after it.
const UNAUTHORIZED = () =>
	json({ error: 'Give a valid API key in the Authorization header.' }, { status: 401 });

// The token is minted in one place, this file: the settings load mints the standing key when the
// database has none, and the regenerate action mints its replacement. Both mint the same shape.
function mintToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	return 'pln_' + Buffer.from(bytes).toString('base64url');
}

const KEY_COLUMNS = {
	token: apiKey.token,
	createdAt: apiKey.createdAt,
	lastUsedAt: apiKey.lastUsedAt
};

// The standing key, minted on first read: the settings page always has one to show.
export async function standingApiKey() {
	const key = (await db.select(KEY_COLUMNS).from(apiKey).limit(1)).at(0);
	if (key) return key;

	const [minted] = await db.insert(apiKey).values({ token: mintToken() }).returning(KEY_COLUMNS);
	return minted;
}

// Replaces the standing key: the old one stops authenticating the moment the new one is stored.
export async function regenerateApiKey(): Promise<void> {
	await db.delete(apiKey);
	await db.insert(apiKey).values({ token: mintToken() });
}

export async function requireApiKey(event: RequestEvent): Promise<Response | undefined> {
	const header = event.request.headers.get('Authorization');
	if (!header?.startsWith('Bearer ')) return UNAUTHORIZED();

	const token = header.slice(7).trim();
	if (!token) return UNAUTHORIZED();

	const result = await db
		.update(apiKey)
		.set({ lastUsedAt: Date.now() })
		.where(eq(apiKey.token, token))
		.returning({ id: apiKey.id });

	if (result.length === 0) return UNAUTHORIZED();
}
