/**
 * PROTOTYPE (branch prototype/desk-light, throwaway): wayfinder ticket
 * "What do the desktop layout and a light theme look like in the night-drawer look?".
 *
 * Plan: one route, /prototype-desk, with two independent switchers.
 *   ?variant=A|B|C  three structurally different desk treatments of the Card catalogue look, each
 *                   showing ?screen=home|search|item|cleanup (sidebar Do / Check / Find / Ask, list-and-
 *                   detail, a two-column form, three-pane Cleanup). ?view=phone shows the four phone screens.
 *   ?theme=dark|day|manila|cabinet  the decided dark look plus three light directions, applied to
 *                   every desk variant and to the phone screens alike.
 *   ?state=home|lent|overdue|gone   the open item's status.
 * All data is synthetic; nothing talks to Homebox. Photos are stand-ins (an icon on a tinted tile).
 */
import type { Component } from 'svelte';
import { Drill, Tent, Cable, Headphones, Plug, LampDesk, Wrench, CookingPot, Hammer, Lightbulb, Router, Scissors } from 'lucide-svelte';

export type Variant = 'A' | 'B' | 'C';
export type Theme = 'dark' | 'day' | 'manila' | 'cabinet';
export type View = 'desk' | 'phone';
export type DeskScreen = 'home' | 'search' | 'item' | 'cleanup';
export type PhoneScreen = 'home' | 'item' | 'move' | 'scan';
export type ItemState = 'home' | 'lent' | 'overdue' | 'gone';

export const VARIANTS: { key: Variant; name: string; gist: string }[] = [
	{ key: 'A', name: 'Cabinet panes', gist: 'fixed panes; the detail is a full index card on the drawer floor' },
	{ key: 'B', name: 'Binder & pulled card', gist: 'guide-card tabs, the detail pulled out over the list' },
	{ key: 'C', name: 'Accession register', gist: 'ruled register tables with an inspector card' }
];
export const THEMES: { key: Theme; name: string }[] = [
	{ key: 'dark', name: 'Night drawer (dark)' },
	{ key: 'day', name: 'Day reading room' },
	{ key: 'manila', name: 'Manila folder' },
	{ key: 'cabinet', name: 'Dark cabinet, light cards' }
];
export const DESK_SCREENS: { key: DeskScreen; name: string }[] = [
	{ key: 'home', name: 'Home' },
	{ key: 'search', name: 'Search' },
	{ key: 'item', name: 'Item' },
	{ key: 'cleanup', name: 'Cleanup' }
];
export const PHONE_SCREENS: { key: PhoneScreen; name: string }[] = [
	{ key: 'home', name: 'Home' },
	{ key: 'item', name: 'Item page' },
	{ key: 'move', name: 'Move task' },
	{ key: 'scan', name: 'Scan' }
];

/** Sidebar as decided in "What do navigation and the home screen look like?" (mouse device). */
export const NAV: { group: string; entries: { key: string; label: string; count?: string; late?: string }[] }[] = [
	{ group: 'Do', entries: [{ key: 'print', label: 'Print tags', count: 'next 001-312' }] },
	{
		group: 'Check',
		entries: [
			{ key: 'cleanup', label: 'Cleanup', count: '12' },
			{ key: 'lent', label: 'Lent out', count: '3', late: '1 overdue' },
			{ key: 'gone', label: 'Gone', count: '14' }
		]
	},
	{ group: 'Find', entries: [{ key: 'search', label: 'Search' }, { key: 'locations', label: 'Locations' }] },
	{ group: 'Ask', entries: [{ key: 'chat', label: 'Chat' }] }
];

export type Item = {
	id: string;
	name: string;
	path: string[];
	tag: string; // asset tag; 999-xxx = automatic, not tagged
	icon: Component;
	hue: number;
	qty?: number;
	tags: string[];
	state: ItemState;
	note?: string; // status line for lists: lent to / gone reason
	manufacturer?: string;
	model?: string;
	serial?: string;
	added: string;
};

const ic = (c: unknown) => c as Component;
export const ITEMS: Item[] = [
	{ id: 'drill', name: 'Bosch cordless drill', path: ['Basement', 'Workbench'], tag: '001-044', icon: ic(Drill), hue: 160, tags: ['Tools', 'Power tools'], state: 'overdue', note: 'Jonas · 19 days overdue', manufacturer: 'Bosch', model: 'GSR 18V-55', added: '3 Mar' },
	{ id: 'drill2', name: 'Cordless drill 18V', path: ['Garage', 'Toolbox'], tag: '999-031', icon: ic(Drill), hue: 175, tags: ['Tools'], state: 'home', manufacturer: 'Bosch', added: '11 Dec' },
	{ id: 'tent', name: 'Camping tent, 3-person', path: ['Basement', 'Shelf B', 'Top'], tag: '001-187', icon: ic(Tent), hue: 95, tags: ['Camping'], state: 'lent', note: 'Mara · due 4 Jan', manufacturer: 'Vaude', added: '18 Dec' },
	{ id: 'hdmi', name: 'HDMI cable 2 m', path: ['Office', 'Cable box'], tag: '999-014', icon: ic(Cable), hue: 220, qty: 3, tags: ['Cables'], state: 'home', added: '19 Dec' },
	{ id: 'phones', name: 'Noise-cancelling headphones', path: ['Office', 'Desk drawer'], tag: '001-301', icon: ic(Headphones), hue: 280, tags: ['Audio'], state: 'home', manufacturer: 'Sony', model: 'WH-1000XM4', serial: '5812204', added: '17 Dec' },
	{ id: 'cord', name: 'Extension cord 5 m', path: ['Garage', 'Wall rack'], tag: '001-122', icon: ic(Plug), hue: 30, tags: ['Cables', 'Electrical'], state: 'home', added: '2 Nov' },
	{ id: 'lamp', name: 'Desk lamp', path: ['Office'], tag: '001-276', icon: ic(LampDesk), hue: 50, tags: ['Lighting'], state: 'gone', note: 'sold · 19 Dec', added: '14 Jun' },
	{ id: 'wrench', name: 'Socket wrench set', path: ['Garage', 'Toolbox'], tag: '001-095', icon: ic(Wrench), hue: 0, tags: ['Tools'], state: 'home', manufacturer: 'Wera', added: '8 Oct' },
	{ id: 'pot', name: 'Cast iron pot', path: ['Kitchen', 'Lower cupboard'], tag: '001-233', icon: ic(CookingPot), hue: 340, tags: ['Kitchen'], state: 'home', manufacturer: 'Le Creuset', added: '1 Sep' },
	{ id: 'hammer', name: 'Claw hammer', path: ['Garage', 'Unsorted'], tag: '999-052', icon: ic(Hammer), hue: 15, tags: ['Tools'], state: 'home', added: '9 Dec' },
	{ id: 'bulbs', name: 'Bulbs', path: ['Kitchen', 'Junk drawer'], tag: '999-060', icon: ic(Lightbulb), hue: 60, qty: 6, tags: [], state: 'home', added: '12 Dec' },
	{ id: 'router', name: 'Old router', path: ['Office', 'Cable box'], tag: '001-140', icon: ic(Router), hue: 200, tags: ['Electronics'], state: 'lent', note: 'Jonas · due 2 Jan', added: '5 May' },
	{ id: 'shears', name: 'Garden shears', path: ['Garage', 'Wall rack'], tag: '001-071', icon: ic(Scissors), hue: 120, tags: ['Garden', 'Tools'], state: 'home', added: '22 Apr' }
];
export const item = (id: string) => ITEMS.find((i) => i.id === id)!;
export const isAuto = (tag: string) => tag.startsWith('999');

export const NEXT_TAG = '001-312';

/** Search: the query "drill" plus the Tools tag filter, to show a populated list-and-detail. */
export const SEARCH = { query: 'tools', filters: ['Tools'], results: ['drill', 'drill2', 'wrench', 'hammer', 'shears', 'cord'] };

/** Cleanup, as decided in "What does the Cleanup page look like?". */
export type Kind = { key: string; label: string; count: number; group: 'walk' | 'desk' };
export const KINDS: Kind[] = [
	{ key: 'notTagged', label: 'Not tagged', count: 4, group: 'walk' },
	{ key: 'noPhoto', label: 'No photo', count: 3, group: 'walk' },
	{ key: 'catchAll', label: 'In a catch-all', count: 2, group: 'walk' },
	{ key: 'duplicate', label: 'Likely duplicates', count: 1, group: 'desk' },
	{ key: 'sharedId', label: 'Shared asset ID', count: 0, group: 'desk' },
	{ key: 'vague', label: 'Vague names', count: 1, group: 'desk' },
	{ key: 'tags', label: 'Messy tags', count: 1, group: 'desk' },
	{ key: 'locations', label: 'Messy locations', count: 0, group: 'desk' }
];
/** The open kind (Likely duplicates) shows one pair; Not tagged is listed grouped by room. */
export const NOT_TAGGED: { room: string; items: string[] }[] = [
	{ room: 'Garage', items: ['drill2', 'hammer'] },
	{ room: 'Kitchen', items: ['bulbs'] },
	{ room: 'Office', items: ['hdmi'] }
];
export const DUP_PAIR = ['drill', 'drill2'] as const;

class DeskProto {
	variant = $state<Variant>('A');
	theme = $state<Theme>('dark');
	view = $state<View>('desk');
	screen = $state<DeskScreen>('home');
	phoneScreen = $state<PhoneScreen>('home');
	itemState = $state<ItemState>('overdue');
	/** Search: which result is open in the detail. */
	openId = $state('drill');
	/** Cleanup: which kind is open in the middle pane. */
	kind = $state('duplicate');
	/** Item page: is the inline editor open on the Model row. */
	editing = $state<null | string>(null);
}
export const dp = new DeskProto();
