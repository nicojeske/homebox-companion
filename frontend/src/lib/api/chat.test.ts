import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendMessage } from './chat';

afterEach(() => vi.unstubAllGlobals());

describe('sendMessage', () => {
	it("sends the device's day, so the assistant knows what Friday and overdue mean", async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response('event: done\ndata: {}\n\n'));
		vi.stubGlobal('fetch', fetchMock);

		await new Promise<void>((resolve) => {
			sendMessage('I lent the drill to Jonas', { onComplete: resolve, onError: () => resolve() });
		});

		const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
		expect(headers['X-Local-Date']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});
});
