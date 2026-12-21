/**
 * The keep call's body (`POST /api/cleanup/duplicates/keep`, spec #45) for a `KeepPlan`, plus what
 * a Retry carries over from the steps that already ran. Pure: `Compare` sends it.
 */
import type { KeepMoveBody, KeepRequestBody, KeepStep } from '$lib/api/cleanup';
import type { FieldMove, KeepPlan } from './keepPlan';

export interface KeepProgress {
	done: KeepStep[];
	copied: string[];
}

const move = ({ key, value, raw }: FieldMove): KeepMoveBody =>
	raw === undefined ? { key, value } : { key, value, raw };

export function keepRequest(
	plan: KeepPlan,
	progress: KeepProgress = { done: [], copied: [] }
): KeepRequestBody {
	if (plan.assetId.status === 'choose') throw new Error('Choose which asset ID stays first');
	return {
		keptId: plan.keptId,
		deleteIds: plan.deleteIds,
		fills: plan.fills.map(move),
		takes: plan.takes.map(move),
		addTagIds: plan.addTags.map((t) => t.id),
		attachments: plan.attachments.map(({ fromId, attachmentId }) => ({ fromId, attachmentId })),
		assetId: plan.assetId.status === 'one' ? plan.assetId.assetId : null,
		done: progress.done,
		copied: progress.copied,
	};
}
