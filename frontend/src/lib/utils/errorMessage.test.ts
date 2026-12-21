import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/client';
import { errorMessage } from './errorMessage';

describe('errorMessage', () => {
	it('says "No connection" for a failed fetch, not the endpoint and the browser text', () => {
		const error = new NetworkError(
			'Network error while fetching /items/0b1c: Failed to fetch',
			new TypeError('Failed to fetch')
		);
		expect(errorMessage(error, 'Something went wrong')).toBe('No connection');
	});

	it('says so for a timeout', () => {
		const error = new NetworkError('Request timed out', new Error('timeout'), { isTimeout: true });
		expect(errorMessage(error, 'x')).toBe('The server took too long');
	});

	it("keeps the server's own words for a refused request", () => {
		expect(errorMessage(new ApiError(409, 'Item is not lent out'), 'x')).toBe(
			'Item is not lent out'
		);
	});

	it('uses a thrown string, an object message, or the fallback', () => {
		expect(errorMessage('plain', 'x')).toBe('plain');
		expect(errorMessage({ message: 'obj' }, 'x')).toBe('obj');
		expect(errorMessage(42, 'fallback')).toBe('fallback');
	});
});
