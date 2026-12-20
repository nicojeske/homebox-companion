import { describe, expect, it } from 'vitest';
import { loginQuery, returnToFromSearch, safeReturnTo } from './returnTo';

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
