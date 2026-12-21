/** The words of the Keep summary (spec #45) for a `KeepPlan`: pure, so the view only lays them out. */
import type { KeepPlan } from './keepPlan';

export interface KeepSummary {
	keep: string;
	lines: string[];
	remove: string;
}

const SHORT = 30;

function short(value: string): string {
	const one = value.replace(/\s+/g, ' ').trim();
	return one.length > SHORT ? `${one.slice(0, SHORT).trimEnd()}…` : one;
}

function list(words: string[]): string {
	return words.length < 2
		? (words[0] ?? '')
		: `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Group the labels of moves by the item they come from, in first-seen order. */
function byItem(moves: { label: string; fromId: string }[]): [string, string[]][] {
	const groups = new Map<string, string[]>();
	for (const m of moves) groups.set(m.fromId, [...(groups.get(m.fromId) ?? []), m.label]);
	return [...groups];
}

export function keepSummary(plan: KeepPlan, names: Record<string, string>): KeepSummary {
	const name = (id: string): string => names[id] ?? 'another item';
	const lines: string[] = [];
	for (const [from, labels] of byItem(plan.fills))
		lines.push(`Fill ${labels.join(', ')} from ${name(from)}.`);
	for (const [from, labels] of byItem(plan.takes))
		lines.push(`Take ${labels.join(', ')} from ${name(from)}.`);
	if (plan.attachments.length > 0) {
		const n = plan.attachments.length;
		lines.push(`Add ${n} ${n === 1 ? 'attachment' : 'attachments'}.`);
	}
	if (plan.addTags.length > 0)
		lines.push(`Tags: add ${plan.addTags.map((t) => t.name).join(', ')}.`);
	if (plan.dropped.length > 0)
		lines.push(
			`Dropped: ${plan.dropped
				.map((d) => `${name(d.fromId)}’s ${d.label} “${short(d.value)}”`)
				.join(', ')}.`
		);
	if (plan.assetId.status === 'one') {
		const { assetId, fromId, spare } = plan.assetId;
		const from = fromId === plan.keptId ? '' : ` (from ${name(fromId)})`;
		const left =
			spare.length > 0
				? ` ${list(spare)} ${spare.length === 1 ? 'becomes a spare asset tag' : 'become spare asset tags'}.`
				: '';
		lines.push(`Asset ID ${assetId} stays${from}.${left}`);
	}
	return {
		keep: `Keep ${name(plan.keptId)}.`,
		lines,
		remove: `Then delete ${list(plan.deleteIds.map(name))}.`,
	};
}
