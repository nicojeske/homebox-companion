import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, NetworkError, request } from './client';

/** What a failed request says to the person (#213 G3): a sentence, never a path or a status code. */
describe('request errors', () => {
	afterEach(() => vi.unstubAllGlobals());

	const failure = async (fetcher: () => Promise<Response>): Promise<Error> => {
		vi.stubGlobal('fetch', vi.fn(fetcher));
		return request('/entities/by-asset-id/000-014').then(
			() => new Error('did not fail'),
			(error: Error) => error
		);
	};

	it('says "No connection" for a failed fetch and "took too long" for a timeout', async () => {
		const offline = await failure(async () => {
			throw new TypeError('Failed to fetch');
		});
		expect(offline).toBeInstanceOf(NetworkError);
		expect(offline.message).toBe('No connection');

		const slow = await failure(async () => {
			throw new DOMException('late', 'TimeoutError');
		});
		expect(slow.message).toBe('The server took too long');
	});

	it.each([
		[404, 'That is no longer there'],
		[422, 'That was refused'],
		[500, 'Something went wrong on the server'],
		[502, "The server can't be reached"],
	])('words a %s without its own sentence', async (status, sentence) => {
		const error = await failure(async () => new Response('Internal Server Error', { status }));
		expect(error).toBeInstanceOf(ApiError);
		expect(error.message).toBe(sentence);
	});

	it("keeps the server's sentence", async () => {
		const error = await failure(
			async () => new Response(JSON.stringify({ detail: 'Model is too long' }), { status: 422 })
		);
		expect(error.message).toBe('Model is too long');
	});
});
