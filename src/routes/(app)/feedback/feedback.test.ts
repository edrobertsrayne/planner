// Contract tests for `GET|POST /feedback`: JSON in, `{ number, url }` or `{ error }` out. The
// model and GitHub are stubs (zero real calls).

import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { GET, POST } from './+server';
import { jsonAs } from '$lib/client/json';
import { clearEnvForTests, setEnvForTests } from '$lib/server/env';
import { resetFeedbackFetch, setFeedbackFetch } from '$lib/server/feedback';
import {
	resetStructuredTransport,
	setStructuredTransport,
	type StructuredModelInput
} from '$lib/server/openrouter';

const ISSUE_URL = 'https://github.com/edrobertsrayne/planner/issues/42';

interface Envelope {
	number?: number;
	url?: string;
	enabled?: boolean;
	error?: string;
	retryable?: boolean;
}

let modelCalls: StructuredModelInput[];
let githubCalls: { url: string; init?: RequestInit }[];

function stubModel(content: string | Error): void {
	setStructuredTransport(async (input) => {
		modelCalls.push(input);
		if (content instanceof Error) throw content;
		return { content };
	});
}

function stubGithub(respond: () => Response): void {
	setFeedbackFetch(async (url, init) => {
		githubCalls.push({ url, init });
		return respond();
	});
}

function created(): Response {
	return Response.json({ number: 42, html_url: ISSUE_URL }, { status: 201 });
}

// The route reads only the fields a test sets on the event, so the rest of RequestEvent is not built.
// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- SAFETY: see the comment above.
const routeEvent = (event: object) => event as unknown as Parameters<typeof POST>[0];

async function post(payload: unknown): Promise<{ status: number; json: Envelope }> {
	const request = new Request('http://localhost/feedback', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(payload)
	});
	const response = await POST(routeEvent({ request }));
	return { status: response.status, json: await jsonAs<Envelope>(response) };
}

beforeEach(() => {
	modelCalls = [];
	githubCalls = [];
	setEnvForTests('OPENROUTER_MODEL', '');
	setEnvForTests('GITHUB_FEEDBACK_TOKEN', 't');
	stubModel('{"title":"x"}');
	stubGithub(created);
});

afterEach(() => {
	clearEnvForTests();
	resetFeedbackFetch();
	resetStructuredTransport();
});

describe('GET /feedback', () => {
	test('reports whether a token is configured', async () => {
		setEnvForTests('GITHUB_FEEDBACK_TOKEN', '');
		const off = await GET(routeEvent({}));
		expect(await off.json()).toEqual({ enabled: false });

		setEnvForTests('GITHUB_FEEDBACK_TOKEN', 't');
		const on = await GET(routeEvent({}));
		expect(await on.json()).toEqual({ enabled: true });
	});
});

describe('POST /feedback', () => {
	test('refuses without a token, calling nothing', async () => {
		setEnvForTests('GITHUB_FEEDBACK_TOKEN', '');
		const { status, json } = await post({ text: 'x', page: '/' });
		expect(status).toBe(500);
		expect(json.error).toBe('Feedback is not configured on the server.');
		expect(modelCalls).toHaveLength(0);
		expect(githubCalls).toHaveLength(0);
	});

	test('rejects an invalid body with a 400, calling nothing', async () => {
		const { status, json } = await post({ text: '   ', page: '/' });
		expect(status).toBe(400);
		expect(json.error).toBe('Write some feedback first.');
		expect(modelCalls).toHaveLength(0);
	});

	test('files an issue titled by the model', async () => {
		stubModel('{"title":"Grid header overlaps the first row"}');
		const { status, json } = await post({
			text: 'Grid header overlaps\nmore detail',
			page: '/calendar'
		});
		expect(status).toBe(201);
		expect(json).toEqual({ number: 42, url: ISSUE_URL });
	});

	test('maps a GitHub refusal to a 502 with the reason', async () => {
		stubGithub(() => new Response('{}', { status: 401 }));
		const { status, json } = await post({ text: 'x', page: '/' });
		expect(status).toBe(502);
		expect(json).toEqual({
			error: 'GitHub refused the issue (status 401).',
			retryable: false
		});
	});

	test('rejects a body that is not a JSON object', async () => {
		const request = new Request('http://localhost/feedback', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{'
		});
		const response = await POST(routeEvent({ request }));
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'The body must be a JSON object.' });
	});
});
