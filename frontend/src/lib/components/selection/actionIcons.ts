import {
	ArrowRightLeft,
	Archive,
	HandHelping,
	Printer,
	Tag,
	Tags,
	Trash2,
	Undo2,
	RotateCcw,
	EyeOff,
} from 'lucide-svelte';
import type { BulkActionId } from '$lib/selection/actions';

export const ACTION_ICONS = {
	move: ArrowRightLeft,
	lend: HandHelping,
	gone: Archive,
	returned: Undo2,
	notGone: RotateCcw,
	addTag: Tag,
	removeTag: Tags,
	print: Printer,
	delete: Trash2,
	dismiss: EyeOff,
} as const satisfies Record<BulkActionId, unknown>;
