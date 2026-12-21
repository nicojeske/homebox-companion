import { describe, expect, it } from 'vitest';
import { RepeatGate } from './repeatGate';

describe('RepeatGate (continuous camera)', () => {
	it('passes a new code', () => {
		const gate = new RepeatGate(1500);
		expect(gate.pass('a1281', 0)).toBe(true);
		expect(gate.pass('4006381333931', 100)).toBe(true);
	});

	it('holds back a code that stays in view, frame after frame', () => {
		const gate = new RepeatGate(1500);
		expect(gate.pass('a1281', 0)).toBe(true);
		// Seen every 100 ms for 5 s: never long enough out of view to count again
		for (let t = 100; t <= 5000; t += 100) expect(gate.pass('a1281', t)).toBe(false);
	});

	it('reads the same code again once it was out of view for the pause', () => {
		const gate = new RepeatGate(1500);
		gate.pass('a1281', 0);
		expect(gate.pass('a1281', 1400)).toBe(false);
		expect(gate.pass('a1281', 3000)).toBe(true);
	});

	it('reads A, B, A again: back and forth between two tags', () => {
		const gate = new RepeatGate(1500);
		expect(gate.pass('a1281', 0)).toBe(true);
		expect(gate.pass('a1282', 500)).toBe(true);
		expect(gate.pass('a1281', 1000)).toBe(true);
	});
});
