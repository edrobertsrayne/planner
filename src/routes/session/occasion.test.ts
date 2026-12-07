import { describe, expect, test } from 'vitest';
import { bodyOf, occasionOf } from './occasion';

const request = (body: string) => new Request('http://localhost/session', { method: 'POST', body });

describe('a Session route reads its body', () => {
	test('a JSON object is handed on as it is', async () => {
		await expect(bodyOf(request('{"classId":"c1","period":2}'))).resolves.toEqual({
			classId: 'c1',
			period: 2
		});
	});

	test.each(['{', '', 'null', '[1]', '7'])(
		'%j is a bad request, not a server fault',
		async (body) => {
			await expect(bodyOf(request(body))).rejects.toMatchObject({ status: 400 });
		}
	);
});

describe('a Session route reads its occasion', () => {
	test('a complete occasion is handed on with a numeric period', () => {
		expect(occasionOf({ classId: 'c1', date: '2026-09-03', period: '5' })).toEqual({
			classId: 'c1',
			date: '2026-09-03',
			period: 5
		});
	});

	test('a period that is not a whole number is a bad request', () => {
		expect(() => occasionOf({ classId: 'c1', date: '2026-09-03', period: 'half' })).toThrow(
			expect.objectContaining({
				status: 400,
				body: { message: 'classId, date and period are required.' }
			})
		);
	});
});
