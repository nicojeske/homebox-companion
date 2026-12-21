import { describe, expect, it } from 'vitest';
import { formatAge } from './formatAge';

const NOW = Date.UTC(2026, 0, 10, 12, 0, 0);

describe('formatAge', () => {
	it.each([
		[0, 'just now'],
		[59_000, 'just now'],
		[60_000, '1 minute ago'],
		[5 * 60_000, '5 minutes ago'],
		[60 * 60_000, '1 hour ago'],
		[3 * 3_600_000, '3 hours ago'],
		[24 * 3_600_000, '1 day ago'],
		[9 * 24 * 3_600_000, '9 days ago'],
	])('%i ms ago reads "%s"', (ago, text) => {
		expect(formatAge(NOW - ago, NOW)).toBe(text);
	});
});
