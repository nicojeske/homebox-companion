import type { PrinterState } from '$lib/api/printer';

/** A server printer state for the Settings → Printer component tests. */
export const printerStateFixture: PrinterState = {
	next_tag_number: 1281,
	is_set: true,
	hint: 1281,
	running_low: false,
	reserve_from: 1281,
	ceiling_warning: false,
	highest_asset_id: 999_234,
	roll: { x_offset: 58, gap: 16, row_height: 75, density: 6, speed: 1 },
};
