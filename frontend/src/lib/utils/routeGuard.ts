/**
 * Centralized route guards for authentication and device kind
 *
 * This module provides a single place to define navigation guards,
 * ensuring consistent access control across all protected pages.
 */

/* eslint-disable svelte/no-navigation-without-resolve -- all goto() calls use resolveNavHref() which wraps resolve() */

import { goto } from '$app/navigation';
import { page } from '$app/state';
import { authStore } from '$lib/stores/auth.svelte';
import { device } from '$lib/stores/device.svelte';
import { resolveNavHref } from '$lib/navigation/config';
import { loginQuery } from '$lib/navigation/returnTo';

/**
 * Route requirements configuration
 */
export interface RouteRequirements {
	/** Require authentication (default: true) */
	auth?: boolean;
	/** Touch devices only: a mouse device is redirected to Home (spec #37) */
	touchOnly?: boolean;
}

/**
 * Result of a route guard check
 */
export interface GuardResult {
	/** Whether access is allowed */
	allowed: boolean;
	/** Redirect path if not allowed (null if allowed) */
	redirectTo: string | null;
}

/** The in-app path (with query) of the page being visited. */
function currentPath(): string {
	return `${page.url.pathname}${page.url.search}`;
}

/**
 * Check route requirements and return whether access is allowed
 *
 * @param requirements - The requirements for the route
 * @returns GuardResult indicating if access is allowed and where to redirect if not
 */
export function checkRouteAccess(requirements: RouteRequirements): GuardResult {
	const { auth = true, touchOnly = false } = requirements;

	// Scan-driven flows don't exist on a mouse device - send it Home
	if (touchOnly && device.isMouse) {
		return { allowed: false, redirectTo: '/' };
	}

	// Check authentication
	if (auth && !authStore.isAuthenticated) {
		// Send the user to login, remembering the page they were going to
		return { allowed: false, redirectTo: `/login${loginQuery(currentPath())}` };
	}

	return { allowed: true, redirectTo: null };
}

/**
 * Apply route guard and redirect if necessary
 *
 * Call this in onMount to protect a page. Returns true if access is allowed,
 * false if a redirect was triggered.
 *
 * @param requirements - The requirements for the route
 * @returns true if access is allowed, false if redirecting
 *
 * @example
 * ```ts
 * onMount(() => {
 *   if (!applyRouteGuard({ requireLocation: true, allowedStatuses: ['capturing', 'analyzing'] })) {
 *     return;
 *   }
 *   // ... rest of onMount logic
 * });
 * ```
 */
export function applyRouteGuard(requirements: RouteRequirements): boolean {
	const result = checkRouteAccess(requirements);

	if (!result.allowed && result.redirectTo) {
		goto(resolveNavHref(result.redirectTo));
		return false;
	}

	return true;
}

/**
 * Pre-configured guards for common page types
 */
export const routeGuards = {
	/**
	 * Guard for the Move task (`/move`, which `/relocate` redirects to)
	 * - Touch devices only
	 */
	move: (): boolean => {
		const result = checkRouteAccess({ auth: true, touchOnly: true });

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the shelf scan (`/shelf/*`, spec #46)
	 * - Touch devices only (a mouse device goes Home); its state is the shelf session
	 */
	shelf: (): boolean => applyRouteGuard({ auth: true, touchOnly: true }),

	/**
	 * Guard for the Room walk (`/cleanup/walk/<room>`)
	 * - Touch devices only (a mouse device goes Home); a scan task needs a scanner
	 */
	cleanupWalk: (): boolean => {
		const result = checkRouteAccess({ auth: true, touchOnly: true });

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for Search
	 * - Requires authentication only
	 */
	search: (): boolean => {
		const result = checkRouteAccess({ auth: true });

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the item detail/edit page
	 * - Requires authentication only,
	 *   same as Search and Move Items (opened from a search result or a scanned QR code).
	 */
	itemDetail: (): boolean => {
		const result = checkRouteAccess({ auth: true });

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/** Guard for the Locations screen - requires authentication only (mouse devices too). */
	locations: (): boolean => applyRouteGuard({ auth: true }),

	/** Guard for Cleanup (home, lists and fix, mouse devices too) - requires authentication only. */
	cleanup: (): boolean => applyRouteGuard({ auth: true }),

	/** Guard for Home - requires authentication only */
	home: (): boolean => applyRouteGuard({ auth: true }),
} as const;
