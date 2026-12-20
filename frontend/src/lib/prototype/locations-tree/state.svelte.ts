/**
 * PROTOTYPE (branch prototype/locations-tree, throwaway): wayfinder ticket "Write the Locations spec",
 * question "What does the Locations tree screen look like?".
 *
 * Plan: one route, /prototype-locations, three structurally different tree screens, switchable with
 *   ?variant=A|B|C   A "Drawer tree" (collapsible indented rows), B "Column drill" (one level at a time:
 *                    stacked divider tabs on the phone, Finder-style columns on the desk), C "Room cards"
 *                    (every top-level room as an index card holding its outline).
 *   ?view=desk|phone the desk shell (sidebar, Find › Locations on) or two phone frames side by side.
 *   ?q=<text>        the filter field's text (the bar has "box" as a preset).
 *   ?theme=dark|day  the two decided themes.
 * The tree screen shows every location with its nested item count (gone excluded), marks catch-alls
 * with the inbox icon, opens a location page on tap (a toast says which here), and has "+ New location"
 * at the top level. All data is synthetic; nothing talks to Homebox.
 */

export type Variant = 'A' | 'B' | 'C';
export type Theme = 'dark' | 'day';
export type View = 'desk' | 'phone';

export const VARIANTS: { key: Variant; name: string; gist: string }[] = [
	{ key: 'A', name: 'Drawer tree', gist: 'collapsible indented rows, whole structure in one list' },
	{
		key: 'B',
		name: 'Column drill',
		gist: 'one level at a time: stacked tabs on the phone, columns on the desk',
	},
	{ key: 'C', name: 'Room cards', gist: 'each room an index card holding its outline' },
];
export const THEMES: { key: Theme; name: string }[] = [
	{ key: 'dark', name: 'Night drawer' },
	{ key: 'day', name: 'Day reading room' },
];

export type Loc = {
	id: string;
	name: string;
	/** items directly here (gone excluded) */
	direct: number;
	catchAll?: boolean;
	lent?: number;
	children?: Loc[];
	/** hues of up to four item photos inside (stand-ins) */
	hues?: number[];
};

export const TREE: Loc[] = [
	{
		id: 'basement',
		name: 'Basement',
		direct: 2,
		hues: [160, 95, 30, 200],
		children: [
			{ id: 'workbench', name: 'Workbench', direct: 9, lent: 1, hues: [160, 0, 15] },
			{
				id: 'shelfA',
				name: 'Shelf A',
				direct: 0,
				children: [
					{ id: 'shelfA-top', name: 'Top', direct: 6 },
					{ id: 'shelfA-bottom', name: 'Bottom', direct: 4 },
				],
			},
			{
				id: 'shelfB',
				name: 'Shelf B',
				direct: 1,
				children: [
					{ id: 'shelfB-top', name: 'Top', direct: 3, lent: 1, hues: [95] },
					{
						id: 'box3',
						name: 'Box 3 · Christmas',
						direct: 14,
						children: [{ id: 'box3-lights', name: 'Lights bag', direct: 5 }],
					},
				],
			},
			{ id: 'basement-unsorted', name: 'Unsorted', direct: 7, catchAll: true },
		],
	},
	{
		id: 'garage',
		name: 'Garage',
		direct: 0,
		hues: [175, 0, 15, 120],
		children: [
			{ id: 'toolbox', name: 'Toolbox', direct: 11, hues: [175, 0] },
			{ id: 'wallrack', name: 'Wall rack', direct: 8, hues: [30, 120] },
			{ id: 'garage-misc', name: 'Garage misc', direct: 5, catchAll: true },
			{ id: 'bike-corner', name: 'Bike corner', direct: 0 },
		],
	},
	{
		id: 'kitchen',
		name: 'Kitchen',
		direct: 3,
		hues: [340, 60],
		children: [
			{ id: 'lower', name: 'Lower cupboard', direct: 12 },
			{ id: 'junk', name: 'Junk drawer', direct: 23, hues: [60] },
			{
				id: 'pantry',
				name: 'Pantry',
				direct: 0,
				children: [{ id: 'pantry-box', name: 'Spice box', direct: 2 }],
			},
		],
	},
	{
		id: 'office',
		name: 'Office',
		direct: 4,
		hues: [220, 280, 200, 50],
		children: [
			{ id: 'cablebox', name: 'Cable box', direct: 17, lent: 1, hues: [220, 200] },
			{ id: 'deskdrawer', name: 'Desk drawer', direct: 6, hues: [280] },
			{ id: 'office-inbox', name: 'Inbox', direct: 3, catchAll: true },
		],
	},
	{
		id: 'attic',
		name: 'Attic',
		direct: 0,
		children: [{ id: 'attic-boxes', name: 'Moving boxes', direct: 0 }],
	},
	{ id: 'car', name: 'Car', direct: 4 },
];

export const nested = (l: Loc): number =>
	l.direct + (l.children ?? []).reduce((s, c) => s + nested(c), 0);
export const lentIn = (l: Loc): number =>
	(l.lent ?? 0) + (l.children ?? []).reduce((s, c) => s + lentIn(c), 0);
export const subCount = (l: Loc): number =>
	(l.children ?? []).reduce((s, c) => s + 1 + subCount(c), 0);
export const catchAllsIn = (l: Loc): number =>
	(l.catchAll ? 1 : 0) + (l.children ?? []).reduce((s, c) => s + catchAllsIn(c), 0);
export const isEmpty = (l: Loc) => l.direct === 0 && !l.children?.length;

/** Flatten with depth and path (names of ancestors). */
export type Flat = { loc: Loc; depth: number; path: string[] };
export function flatten(list: Loc[] = TREE, depth = 0, path: string[] = []): Flat[] {
	return list.flatMap((l) => [
		{ loc: l, depth, path },
		...flatten(l.children ?? [], depth + 1, [...path, l.name]),
	]);
}
export const ALL = flatten();
export const byId = (id: string) => ALL.find((f) => f.loc.id === id)!;

/** Filter: matches by name (case-insensitive); returns the matches and the set of ancestor ids to keep. */
export function filterTree(q: string) {
	const s = q.trim().toLowerCase();
	if (!s) return { matches: ALL, keep: new Set(ALL.map((f) => f.loc.id)), hit: new Set<string>() };
	const hit = new Set(ALL.filter((f) => f.loc.name.toLowerCase().includes(s)).map((f) => f.loc.id));
	const keep = new Set<string>();
	for (const f of ALL) {
		if (!hit.has(f.loc.id)) continue;
		keep.add(f.loc.id);
		// keep the ancestors so the match sits in context
		let path: Flat[] = [];
		for (const g of ALL) if (f.path.includes(g.loc.name) && g.depth < f.depth) path.push(g);
		path = path.filter((g) => isAncestor(g.loc, f.loc));
		path.forEach((g) => keep.add(g.loc.id));
	}
	return { matches: ALL.filter((f) => hit.has(f.loc.id)), keep, hit };
}
function isAncestor(a: Loc, b: Loc): boolean {
	return (a.children ?? []).some((c) => c.id === b.id || isAncestor(c, b));
}

class Proto {
	variant = $state<Variant>('A');
	theme = $state<Theme>('dark');
	view = $state<View>('desk');
	q = $state('');
	/** A: expanded rows (top levels open one level deep by default) */
	open = $state<Set<string>>(new Set(['basement', 'garage', 'kitchen', 'office', 'attic']));
	/** B: the drill path (ids from the top) */
	trail = $state<string[]>(['basement', 'shelfB']);
	/** last "opened" location page, shown as a toast */
	toast = $state<string | null>(null);
	/** the inline "+ New location" form, keyed by parent id ('' = top level) */
	creating = $state<string | null>(null);
}
export const p = new Proto();

let t: ReturnType<typeof setTimeout> | undefined;
export function openPage(id: string) {
	const f = byId(id);
	p.toast = `Opens the location page: ${[...f.path, f.loc.name].join(' › ')}`;
	clearTimeout(t);
	t = setTimeout(() => (p.toast = null), 2200);
}
