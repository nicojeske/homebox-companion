import { describe, expect, it } from 'vitest';
import { decideEntry, previousStep, stepOfPath } from './entry';

describe('decideEntry', () => {
	it('preset on Capture without a session starts one', () => {
		expect(decideEntry({ routeStep: 'capture', preset: 'l1', session: null })).toEqual({
			kind: 'start',
			location: 'l1',
		});
	});
	it('preset on Location without a session just stays', () => {
		expect(decideEntry({ routeStep: 'location', preset: 'l1', session: null })).toEqual({
			kind: 'stay',
		});
	});
	it('preset with a session asks, on either step', () => {
		for (const routeStep of ['location', 'capture'] as const) {
			expect(decideEntry({ routeStep, preset: 'l1', session: { step: 'review' } })).toEqual({
				kind: 'choice',
			});
		}
	});
	it('no preset resumes the session at its step', () => {
		expect(
			decideEntry({ routeStep: 'capture', preset: null, session: { step: 'review' } })
		).toEqual({
			kind: 'redirect',
			step: 'review',
		});
		expect(
			decideEntry({ routeStep: 'capture', preset: null, session: { step: 'capture' } })
		).toEqual({
			kind: 'stay',
		});
	});
	it('coming in at Location with a session asks, unless the way in says resume', () => {
		const session = { step: 'review' as const };
		expect(decideEntry({ routeStep: 'location', preset: null, session })).toEqual({
			kind: 'choice',
		});
		expect(decideEntry({ routeStep: 'location', preset: null, resume: true, session })).toEqual({
			kind: 'redirect',
			step: 'review',
		});
	});
	it('without a session only Location exists', () => {
		expect(decideEntry({ routeStep: 'review', preset: null, session: null })).toEqual({
			kind: 'redirect',
			step: 'location',
		});
		expect(decideEntry({ routeStep: 'location', preset: null, session: null })).toEqual({
			kind: 'stay',
		});
	});
});

describe('steps', () => {
	it('reads the step from a path', () => {
		expect(stepOfPath('/shelf/capture')).toBe('capture');
		expect(stepOfPath('/base/shelf/review/')).toBe('review');
		expect(stepOfPath('/shelf')).toBeNull();
	});
	it('steps back', () => {
		expect(previousStep('review')).toBe('capture');
		expect(previousStep('capture')).toBe('location');
		expect(previousStep('location')).toBeNull();
	});
});
