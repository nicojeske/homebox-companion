/**
 * Centralized route guards for authentication and workflow state
 *
 * This module provides a single place to define navigation guards,
 * ensuring consistent access control across all protected pages.
 */

/* eslint-disable svelte/no-navigation-without-resolve -- all goto() calls use resolveNavHref() which wraps resolve() */

import { goto } from '$app/navigation';
import { page } from '$app/state';
import { authStore } from '$lib/stores/auth.svelte';
import { device } from '$lib/stores/device.svelte';
import { scanWorkflow } from '$lib/workflows/scan.svelte';
import { resolveNavHref } from '$lib/navigation/config';
import { loginQuery } from '$lib/navigation/returnTo';
import type { ScanStatus } from '$lib/types';

/**
 * Route requirements configuration
 */
export interface RouteRequirements {
	/** Require authentication (default: true) */
	auth?: boolean;
	/** Require a location to be selected */
	requireLocation?: boolean;
	/** Require specific workflow status(es) - if not met, redirects based on current status */
	allowedStatuses?: ScanStatus[];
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

/**
 * Map of workflow status to the appropriate page.
 *
 * Single source of truth - also used by `getScanHref` (`lib/navigation/config.ts`)
 * to compute the bottom-nav Scan tab's target, so the two never drift apart.
 */
export const STATUS_TO_ROUTE: Record<ScanStatus, string> = {
	idle: '/location',
	location: '/location',
	capturing: '/capture',
	analyzing: '/capture',
	partial_analysis: '/capture',
	reviewing: '/review',
	confirming: '/summary',
	submitting: '/summary',
	complete: '/success',
};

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
	const { auth = true, requireLocation = false, allowedStatuses, touchOnly = false } = requirements;

	// Scan-driven flows don't exist on a mouse device - send it Home
	if (touchOnly && device.isMouse) {
		return { allowed: false, redirectTo: '/' };
	}

	// Check authentication
	if (auth && !authStore.isAuthenticated) {
		// Send the user to login, remembering the page they were going to
		return { allowed: false, redirectTo: `/login${loginQuery(currentPath())}` };
	}

	const workflow = scanWorkflow;

	// Check location requirement
	if (requireLocation && !workflow.state.locationId) {
		return { allowed: false, redirectTo: '/location' };
	}

	// Check workflow status requirements
	if (allowedStatuses && allowedStatuses.length > 0) {
		const currentStatus = workflow.state.status;
		if (!allowedStatuses.includes(currentStatus)) {
			// Redirect to the appropriate page for current status
			const redirectTo = STATUS_TO_ROUTE[currentStatus];
			return { allowed: false, redirectTo };
		}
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
	 * Guard for the location selection page
	 * - Requires authentication, touch devices only
	 * - If workflow is in capturing/analyzing/partial_analysis, redirect to capture
	 */
	location: (): boolean => {
		const result = checkRouteAccess({ auth: true, touchOnly: true });
		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		// If workflow already has a location and is in an active state, redirect appropriately
		const workflow = scanWorkflow;
		if (workflow.state.locationId) {
			const status = workflow.state.status;
			// Block navigation to /location during any active workflow phase
			if (status === 'capturing' || status === 'analyzing' || status === 'partial_analysis') {
				goto(resolveNavHref('/capture'));
				return false;
			}
			if (status === 'reviewing') {
				goto(resolveNavHref('/review'));
				return false;
			}
			if (status === 'confirming' || status === 'submitting') {
				goto(resolveNavHref('/summary'));
				return false;
			}
			if (status === 'complete') {
				goto(resolveNavHref('/success'));
				return false;
			}
		}

		return true;
	},

	/**
	 * Guard for the capture page
	 * - Requires authentication
	 * - Requires location to be selected
	 * - If in reviewing state (analysis finished), redirect to review
	 */
	capture: (): boolean => {
		const result = checkRouteAccess({
			auth: true,
			requireLocation: true,
			touchOnly: true,
		});

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		// If we're in reviewing state (analysis finished while away), redirect to review
		const workflow = scanWorkflow;
		if (workflow.state.status === 'reviewing') {
			goto(resolveNavHref('/review'));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the review page
	 * - Requires authentication
	 * - Requires location to be selected
	 * - Must be in reviewing status
	 */
	review: (): boolean => {
		const result = checkRouteAccess({
			auth: true,
			requireLocation: true,
			touchOnly: true,
			allowedStatuses: ['reviewing'],
		});

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the summary page
	 * - Requires authentication
	 * - Requires location to be selected
	 * - Must be in confirming or submitting status
	 */
	summary: (): boolean => {
		const result = checkRouteAccess({
			auth: true,
			requireLocation: true,
			touchOnly: true,
			allowedStatuses: ['confirming', 'submitting'],
		});

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the success page
	 * - Requires authentication
	 * - Touch only, like the rest of onboarding
	 */
	success: (): boolean => {
		const result = checkRouteAccess({ auth: true, touchOnly: true });

		if (!result.allowed && result.redirectTo) {
			goto(resolveNavHref(result.redirectTo));
			return false;
		}

		return true;
	},

	/**
	 * Guard for the Move task (`/move`, which `/relocate` redirects to)
	 * - Touch devices only; it's independent of the scan workflow status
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
	 * - Touch devices only (a mouse device goes Home); its state is the shelf session, not the
	 *   old scan workflow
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
	 * - Requires authentication only - it's independent of the scan workflow status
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
	 * - Requires authentication only - it's independent of the scan workflow status,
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
