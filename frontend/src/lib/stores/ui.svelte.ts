/**
 * UI Store - Svelte 5 Class-based State
 *
 * Manages application-wide UI state including loading states,
 * toast notifications, online status, and version information.
 */

// =============================================================================
// TYPES
// =============================================================================

export interface Toast {
	id: number;
	message: string;
	type: 'info' | 'success' | 'warning' | 'error' | 'update';
	exiting?: boolean;
	persistent?: boolean;
	action?: ToastAction;
	/**
	 * Toasts of one group (a burst of scans) are all shown, newest last, and take one place
	 * in the stack together, so other toasts don't push them off and they don't push others.
	 */
	group?: string;
}

/** A toast's one action: a link (`href`, opens in a new tab) or a button (`run`, then dismiss). */
export type ToastAction = { label: string; href: string } | { label: string; run: () => void };

// =============================================================================
// CONSTANTS
// =============================================================================

const MAX_VISIBLE_TOASTS = 2;

/** Options of `showToast`. */
export interface ToastOptions {
	persistent?: boolean;
	action?: ToastAction;
	group?: string;
}

/** Default toast display duration in milliseconds */
export const TOAST_DURATION_MS = 4000;

// =============================================================================
// UI STORE CLASS
// =============================================================================

class UIStore {
	// =========================================================================
	// STATE
	// =========================================================================

	/** Whether a global loading indicator should be shown */
	private _isLoading = $state(false);

	/** Message to display with the loading indicator */
	private _loadingMessage = $state('');

	/** Active toast notifications */
	private _toasts = $state<Toast[]>([]);

	/** Whether the app is online */
	private _isOnline = $state(true);

	/** Current app version */
	private _appVersion = $state('');

	/** Latest available version (null if no update) */
	private _latestVersion = $state<string | null>(null);

	/** Whether the update banner has been dismissed */
	private _updateDismissed = $state(false);

	// =========================================================================
	// INTERNAL STATE
	// =========================================================================

	/** Counter for generating unique toast IDs */
	private toastIdCounter = 0;

	/** Track all active timers per toast for cleanup */
	private toastTimers = new Map<number, Set<ReturnType<typeof setTimeout>>>();

	// =========================================================================
	// GETTERS (read-only access to state)
	// =========================================================================

	get isLoading(): boolean {
		return this._isLoading;
	}

	get loadingMessage(): string {
		return this._loadingMessage;
	}

	get toasts(): Toast[] {
		return this._toasts;
	}

	get isOnline(): boolean {
		return this._isOnline;
	}

	get appVersion(): string {
		return this._appVersion;
	}

	get latestVersion(): string | null {
		return this._latestVersion;
	}

	get updateDismissed(): boolean {
		return this._updateDismissed;
	}

	// =========================================================================
	// SETTERS
	// =========================================================================

	setOnline(value: boolean): void {
		this._isOnline = value;
	}

	setAppVersion(value: string): void {
		this._appVersion = value;
	}

	setLatestVersion(value: string | null): void {
		this._latestVersion = value;
	}

	setUpdateDismissed(value: boolean): void {
		this._updateDismissed = value;
	}

	// =========================================================================
	// LOADING METHODS
	// =========================================================================

	/** Set loading state with optional message */
	setLoading(loading: boolean, message = ''): void {
		this._isLoading = loading;
		this._loadingMessage = message;
	}

	// =========================================================================
	// TOAST METHODS
	// =========================================================================

	/** Register a timer for a toast (for cleanup tracking) */
	private registerTimer(id: number, timerId: ReturnType<typeof setTimeout>): void {
		let timers = this.toastTimers.get(id);
		if (!timers) {
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Internal timer tracking, not reactive state
			timers = new Set();
			this.toastTimers.set(id, timers);
		}
		timers.add(timerId);
	}

	/** Clear all timers for a toast */
	private clearToastTimers(id: number): void {
		const timers = this.toastTimers.get(id);
		if (timers) {
			for (const timerId of timers) {
				clearTimeout(timerId);
			}
			this.toastTimers.delete(id);
		}
	}

	/** Remove a toast with exit animation */
	private removeToast(id: number): void {
		// Clear any pending timers for this toast first
		this.clearToastTimers(id);

		// First mark as exiting for animation
		this._toasts = this._toasts.map((toast) =>
			toast.id === id ? { ...toast, exiting: true } : toast
		);

		// Then remove after animation completes
		const animationTimer = setTimeout(() => {
			this._toasts = this._toasts.filter((toast) => toast.id !== id);
		}, 300);
		// Track the animation timer
		this.registerTimer(id, animationTimer);
	}

	/** Show a toast notification */
	showToast(
		message: string,
		type: Toast['type'] = 'info',
		duration = TOAST_DURATION_MS,
		options?: ToastOptions
	): number {
		const id = ++this.toastIdCounter;

		this._toasts = [
			...this._toasts,
			{
				id,
				message,
				type,
				persistent: options?.persistent,
				action: options?.action,
				group: options?.group,
			},
		];

		// If we exceed max, mark the oldest non-exiting, non-persistent toast for removal.
		// A group takes one place and is never pushed off by the stack.
		const visibleToasts = this._toasts.filter((toast) => !toast.exiting && !toast.persistent);
		const places = new Set(visibleToasts.map((toast) => toast.group ?? `#${toast.id}`));
		const oldest = visibleToasts.find((toast) => !toast.group);
		if (places.size > MAX_VISIBLE_TOASTS && oldest) {
			const oldestId = oldest.id;
			// Schedule removal of oldest toast
			const overflowTimer = setTimeout(() => this.removeToast(oldestId), 50);
			this.registerTimer(oldestId, overflowTimer);
		}

		// Only auto-dismiss if not persistent and duration is positive
		if (!options?.persistent && duration > 0) {
			const dismissTimer = setTimeout(() => this.removeToast(id), duration);
			this.registerTimer(id, dismissTimer);
		}

		return id;
	}

	/** Dismiss a toast by ID */
	dismissToast(id: number): void {
		this.removeToast(id);
	}

	/** Clear all toasts and their timers */
	clearAllToasts(): void {
		// Clear all tracked timers
		for (const id of this.toastTimers.keys()) {
			this.clearToastTimers(id);
		}
		this._toasts = [];
	}
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

export const uiStore = new UIStore();

// =============================================================================
// FUNCTION EXPORTS
// =============================================================================

export const setLoading = (loading: boolean, message?: string) =>
	uiStore.setLoading(loading, message);
export const showToast = (
	message: string,
	type?: Toast['type'],
	duration?: number,
	options?: ToastOptions
) => uiStore.showToast(message, type, duration, options);
export const dismissToast = (id: number) => uiStore.dismissToast(id);
