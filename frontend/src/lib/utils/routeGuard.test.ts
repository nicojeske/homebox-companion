import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	isMouse: false,
	authed: true,
	status: 'idle',
	locationId: 'loc-1',
}));

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (p: string) => p }));
vi.mock('$app/state', () => ({ page: { url: { pathname: '/scan', search: '' } } }));
vi.mock('$lib/stores/ui.svelte', () => ({ showToast: vi.fn() }));
vi.mock('$lib/stores/auth.svelte', () => ({
	authStore: {
		get isAuthenticated() {
			return mocks.authed;
		},
	},
}));
vi.mock('$lib/stores/device.svelte', () => ({
	device: {
		get isMouse() {
			return mocks.isMouse;
		},
		get isTouch() {
			return !mocks.isMouse;
		},
	},
}));
vi.mock('$lib/workflows/scan.svelte', () => ({
	scanWorkflow: {
		state: {
			get status() {
				return mocks.status;
			},
			get locationId() {
				return mocks.locationId;
			},
		},
	},
}));

import { goto } from '$app/navigation';
import { checkRouteAccess, routeGuards } from './routeGuard';

const gated: Array<[string, () => boolean, string]> = [
	['/scan', routeGuards.scan, 'idle'],
	['/relocate', routeGuards.relocate, 'idle'],
	['/location', routeGuards.location, 'idle'],
	['/capture', routeGuards.capture, 'capturing'],
	['/review', routeGuards.review, 'reviewing'],
	['/summary', routeGuards.summary, 'confirming'],
	['/success', routeGuards.success, 'complete'],
];

describe('touch-only routes', () => {
	beforeEach(() => {
		mocks.isMouse = false;
		mocks.authed = true;
		mocks.locationId = 'loc-1';
		vi.mocked(goto).mockClear();
	});

	it('checkRouteAccess sends a mouse device to Home', () => {
		mocks.isMouse = true;
		expect(checkRouteAccess({ touchOnly: true })).toEqual({ allowed: false, redirectTo: '/' });
	});

	it('checkRouteAccess lets a touch device through', () => {
		expect(checkRouteAccess({ touchOnly: true }).allowed).toBe(true);
	});

	it('routes not marked touch-only stay open to a mouse device', () => {
		mocks.isMouse = true;
		expect(checkRouteAccess({}).allowed).toBe(true);
		expect(routeGuards.browse()).toBe(true);
		expect(routeGuards.itemDetail()).toBe(true);
	});

	for (const [path, guard, status] of gated) {
		it(`${path} redirects a mouse device to Home`, () => {
			mocks.isMouse = true;
			mocks.status = status;
			expect(guard()).toBe(false);
			expect(goto).toHaveBeenCalledWith('/');
		});

		it(`${path} is unchanged on a touch device`, () => {
			mocks.status = status;
			expect(guard()).toBe(true);
			expect(goto).not.toHaveBeenCalled();
		});
	}
});
