import { describe, expect, it } from 'vitest';
import { afterDelete, loginQuery, returnToFromSearch, safeReturnTo } from './returnTo';

describe('safeReturnTo', () => {
	it('accepts in-app paths with query and hash', () => {
		expect(safeReturnTo('/browse')).toBe('/browse');
		expect(safeReturnTo('/items/abc?tab=1#x')).toBe('/items/abc?tab=1#x');
	});

	it('falls back to Home when missing or empty', () => {
		expect(safeReturnTo(null)).toBe('/');
		expect(safeReturnTo(undefined)).toBe('/');
		expect(safeReturnTo('')).toBe('/');
	});

	it('rejects off-site and malformed targets', () => {
		for (const bad of [
			'https://evil.example/',
			'//evil.example/',
			'/\\evil.example',
			'\\\\evil.example',
			'javascript:alert(1)',
			'browse',
			'/%0d%0a',
			'/a\nb',
		]) {
			expect(safeReturnTo(bad)).toBe('/');
		}
	});

	it('never returns to login itself', () => {
		expect(safeReturnTo('/login')).toBe('/');
		expect(safeReturnTo('/login?returnTo=/browse')).toBe('/');
	});
});

describe('loginQuery', () => {
	it('is empty for Home', () => {
		expect(loginQuery('/')).toBe('');
	});

	it('encodes the page the user was going to', () => {
		expect(loginQuery('/items/abc?tab=1')).toBe('?returnTo=%2Fitems%2Fabc%3Ftab%3D1');
	});

	it('drops unsafe targets', () => {
		expect(loginQuery('//evil.example')).toBe('');
	});
});

describe('returnToFromSearch', () => {
	it('round-trips with loginQuery', () => {
		expect(returnToFromSearch(loginQuery('/items/abc?tab=1'))).toBe('/items/abc?tab=1');
	});

	it('defaults to Home', () => {
		expect(returnToFromSearch('')).toBe('/');
		expect(returnToFromSearch('?returnTo=https://evil.example')).toBe('/');
	});
});

describe('afterDelete', () => {
	it('goes back to the page the item was opened from', () => {
		expect(afterDelete('/search?q=drill', 'item-1')).toBe('/search?q=drill');
		expect(afterDelete('/items/item-2', 'item-1')).toBe('/items/item-2');
	});

	it('goes Home when there was no page before', () => {
		expect(afterDelete(null, 'item-1')).toBe('/');
	});

	it('goes Home rather than back to the deleted item or the scan that opened it', () => {
		expect(afterDelete('/items/item-1', 'item-1')).toBe('/');
		expect(afterDelete('/tag/000-042', 'item-1')).toBe('/');
		expect(afterDelete('/scan?code=000-042', 'item-1')).toBe('/');
		expect(afterDelete('//evil.example', 'item-1')).toBe('/');
	});
});
