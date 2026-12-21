import type { FieldSource } from '$lib/workflows/quickAddForm.svelte';

/** The words of each source chip (spec #42: Lookup, AI, Scan, Printed, Last used, From location page). */
export const SOURCE_LABELS: Record<FieldSource, string> = {
	lookup: 'Lookup',
	ai: 'AI',
	scan: 'Scan',
	printed: 'Printed',
	lastUsed: 'Last used',
	locationPage: 'From location page',
};

/** The hints on the confirmation card, in words. */
export const PROBLEM_LABELS = {
	no_photo: 'No photo',
	not_tagged: 'Not tagged',
	vague_name: 'Vague name',
	catch_all: 'In a catch-all location',
	shared_asset_id: 'Shared asset ID',
} as const;
