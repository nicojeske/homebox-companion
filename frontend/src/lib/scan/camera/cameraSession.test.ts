import { describe, expect, it } from 'vitest';
import { cameraErrorKind } from './cameraSession.svelte';

const named = (name: string) => Object.assign(new Error('x'), { name });

describe('cameraErrorKind', () => {
	it('tells what the browser refused', () => {
		expect(cameraErrorKind(named('NotAllowedError'))).toBe('denied');
		expect(cameraErrorKind(named('SecurityError'))).toBe('denied');
		expect(cameraErrorKind(named('NotFoundError'))).toBe('notFound');
		expect(cameraErrorKind(named('OverconstrainedError'))).toBe('notFound');
		expect(cameraErrorKind(named('NotReadableError'))).toBe('busy');
		expect(cameraErrorKind(new Error('boom'))).toBe('other');
		expect(cameraErrorKind('nope')).toBe('other');
	});
});
