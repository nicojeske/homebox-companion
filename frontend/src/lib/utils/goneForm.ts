/**
 * The Gone sheet's form rules, pure (spec #40, Gone sheet): what the sheet sends for a reason.
 * Sold takes buyer and price, Given away a recipient, every reason a note; what was typed for
 * another reason is not sent.
 */
import type { GoneInput } from '$lib/api/items';

/**
 * The Gone reasons, in the sheet's order: the client's one list (the server's is `GoneReason` in
 * `server/schemas/item_state.py`).
 */
export const GONE_REASONS = ['Sold', 'Given away', 'Thrown away', 'Lost'] as const;

/** Why an item is Gone (the `Gone reason` custom field). */
export type GoneReason = (typeof GONE_REASONS)[number];

export interface GoneFormValues {
	reason: GoneReason | null;
	date: string;
	buyer: string;
	price: string;
	recipient: string;
	note: string;
}

/** A typed price ("40", "40,50"): `null` when empty, `NaN` when it is not a price. */
export function parsePrice(text: string): number | null {
	const trimmed = text.trim();
	if (!trimmed) return null;
	if (!/^\d+([.,]\d{1,2})?$/.test(trimmed)) return Number.NaN;
	return Number(trimmed.replace(',', '.'));
}

/** The request for the form, or `null` while it cannot be sent (no reason, a bad price). */
export function goneInput(values: GoneFormValues): GoneInput | null {
	const { reason } = values;
	if (!reason) return null;
	const input: GoneInput = { reason };
	if (values.date) input.date = values.date;
	const set = (key: 'buyer' | 'recipient' | 'note', text: string) => {
		if (text.trim()) input[key] = text.trim();
	};
	if (reason === 'Sold') {
		set('buyer', values.buyer);
		const price = parsePrice(values.price);
		if (Number.isNaN(price)) return null;
		if (price !== null) input.price = price;
	}
	if (reason === 'Given away') set('recipient', values.recipient);
	set('note', values.note);
	return input;
}
