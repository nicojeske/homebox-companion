/**
 * Printer settings API: the Next tag number, reserving tag numbers, the roll settings.
 * The rules live on the server (`server/services/printer_settings.py`).
 */

import { request } from './client';
import type { RollSettings } from '$lib/printer/rollGeometry';

export interface PrinterState {
	/** The asset ID the next printed asset tag takes; null until set. */
	next_tag_number: number | null;
	is_set: boolean;
	/** Homebox's highest tag-range asset ID + 1; null when Homebox could not be read. */
	hint: number | null;
	/** Fewer than 10,000 tag numbers remain (Next tag number above 989-000). */
	running_low: boolean;
	/**
	 * The first number the next reservation takes: the Next tag number, or past Homebox's highest
	 * tag-range asset ID when that is higher. Null while the Next tag number is unset.
	 */
	reserve_from: number | null;
	/** Homebox's highest asset ID is below 999-000 (ADR 0002). */
	ceiling_warning: boolean;
	/** Homebox's highest asset ID, read with this state; null while never read. */
	highest_asset_id: number | null;
	roll: RollSettings;
}

export interface Reservation {
	/** The reserved tag numbers, consecutive. */
	numbers: number[];
	/** The printer state after the reservation. */
	state: PrinterState;
}

/** HTTP status of a backward move that needs `confirm` (any other refusal is 409). */
export const CONFIRM_REQUIRED_STATUS = 428;

export const printer = {
	get: () => request<PrinterState>('/printer'),

	/**
	 * 409 when a first set or a backward move reaches Homebox's highest tag number; 428 when a
	 * backward move needs `confirm`.
	 */
	setNextTagNumber: (nextTagNumber: number, confirm = false) =>
		request<PrinterState>('/printer/next-tag-number', {
			method: 'PUT',
			body: JSON.stringify({ next_tag_number: nextTagNumber, confirm }),
		}),

	/** Replace the shared roll settings; 422 for a value out of range. */
	setRoll: (roll: RollSettings) =>
		request<PrinterState>('/printer/roll', {
			method: 'PUT',
			body: JSON.stringify(roll),
		}),

	/** Reserve `count` consecutive tag numbers (1 to 100). 409 while unset or at 999-000. */
	reserve: (count: number) =>
		request<Reservation>('/printer/reserve', {
			method: 'POST',
			body: JSON.stringify({ count }),
		}),
};
