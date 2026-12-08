import { describe, expect, test } from 'vitest';
import { rovingTarget } from './roving';

const KEYS = { next: 'ArrowRight', prev: 'ArrowLeft' };
const items = ['a', 'b', 'c'];

describe('rovingTarget', () => {
	test('next moves on, wrapping from the last to the first', () => {
		expect(rovingTarget(items, 0, 'ArrowRight', KEYS)).toBe('b');
		expect(rovingTarget(items, 2, 'ArrowRight', KEYS)).toBe('a');
	});

	test('prev moves back, wrapping from the first to the last', () => {
		expect(rovingTarget(items, 2, 'ArrowLeft', KEYS)).toBe('b');
		expect(rovingTarget(items, 0, 'ArrowLeft', KEYS)).toBe('c');
	});

	test('with nothing focused, next starts at the first item', () => {
		expect(rovingTarget(items, -1, 'ArrowRight', KEYS)).toBe('a');
	});

	test('Home and End give the ends', () => {
		expect(rovingTarget(items, 1, 'Home', KEYS)).toBe('a');
		expect(rovingTarget(items, 1, 'End', KEYS)).toBe('c');
	});

	test('a key that is not navigation gives nothing', () => {
		expect(rovingTarget(items, 1, 'a', KEYS)).toBeUndefined();
	});

	test('each list passes its own next and prev pair', () => {
		const menu = { next: 'ArrowDown', prev: 'ArrowUp' };
		expect(rovingTarget(items, 0, 'ArrowDown', menu)).toBe('b');
		expect(rovingTarget(items, 0, 'ArrowRight', menu)).toBeUndefined();
	});
});
