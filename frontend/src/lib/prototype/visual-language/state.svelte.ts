/**
 * PROTOTYPE (branch prototype/visual-language, throwaway): visual-language variants.
 * Same decided screens (home, item page, move task, scan moment) in two visual worlds.
 * ?variant=A (Assembly sheet) | B (Shadow board) | C (Card catalogue) | D (Parts cabinet) | E (Grid specimen), ?screen=home|item|move|scan, ?state=home|lent|overdue|gone.
 * All data is synthetic. Photos are stand-ins (an icon on a tinted tile).
 */
import type { Component } from 'svelte';
import { Drill, Tent, Cable, Headphones, Plug, LampDesk, Wrench, CookingPot } from 'lucide-svelte';

export type Variant = 'A' | 'B' | 'C' | 'D' | 'E' | 'C2' | 'C3' | 'C4';
export type Screen = 'home' | 'item' | 'move' | 'scan';
export type ItemState = 'home' | 'lent' | 'overdue' | 'gone';

export const VARIANTS: { key: Variant; name: string }[] = [
	{ key: 'A', name: 'Assembly sheet' },
	{ key: 'B', name: 'Shadow board' },
	{ key: 'C', name: 'Catalogue · night drawer' },
	{ key: 'C2', name: 'Catalogue · cream cards' },
	{ key: 'C3', name: 'Catalogue · quiet' },
	{ key: 'C4', name: 'Catalogue · reading room' },
	{ key: 'D', name: 'Parts cabinet' },
	{ key: 'E', name: 'Grid specimen' }
];
export const SCREENS: { key: Screen; name: string }[] = [
	{ key: 'home', name: 'Home' },
	{ key: 'item', name: 'Item page' },
	{ key: 'move', name: 'Move task' },
	{ key: 'scan', name: 'Scan' }
];

export type Item = {
	id: string;
	name: string;
	path: string[];
	tag: string;
	icon: Component;
	hue: number;
	qty?: number;
};

export const ITEMS: Item[] = [
	{ id: 'drill', name: 'Bosch cordless drill', path: ['Basement', 'Workbench'], tag: '001-044', icon: Drill as unknown as Component, hue: 160 },
	{ id: 'tent', name: 'Camping tent, 3-person', path: ['Basement', 'Shelf B', 'Top'], tag: '001-187', icon: Tent as unknown as Component, hue: 95 },
	{ id: 'hdmi', name: 'HDMI cable 2 m', path: ['Office', 'Cable box'], tag: '999-014', icon: Cable as unknown as Component, hue: 220, qty: 3 },
	{ id: 'phones', name: 'Noise-cancelling headphones', path: ['Office', 'Desk drawer'], tag: '001-301', icon: Headphones as unknown as Component, hue: 280 },
	{ id: 'cord', name: 'Extension cord 5 m', path: ['Garage', 'Wall rack'], tag: '001-122', icon: Plug as unknown as Component, hue: 30 },
	{ id: 'lamp', name: 'Desk lamp', path: ['Office'], tag: '001-276', icon: LampDesk as unknown as Component, hue: 50 },
	{ id: 'wrench', name: 'Socket wrench set', path: ['Garage', 'Toolbox'], tag: '001-095', icon: Wrench as unknown as Component, hue: 0 },
	{ id: 'pot', name: 'Cast iron pot', path: ['Kitchen', 'Lower cupboard'], tag: '001-233', icon: CookingPot as unknown as Component, hue: 340 }
];
export const item = (id: string) => ITEMS.find((i) => i.id === id)!;

export const NEXT_TAG = '001-312';
export const DEST = ['Home', 'Basement', 'Shelf B'];

export type LogRow = { id: number; item: Item; status: 'done' | 'queued' | 'undone'; note: string; fresh: boolean };

const POOL = ['cord', 'lamp', 'phones', 'wrench', 'pot'];

class ProtoStyle {
	variant = $state<Variant>('C');
	screen = $state<Screen>('home');
	itemState = $state<ItemState>('overdue');
	all = $state(true); // wide screens show all four frames side by side
	log = $state<LogRow[]>([
		{ id: 3, item: item('hdmi'), status: 'done', note: 'from Office › Cable box', fresh: false },
		{ id: 2, item: item('tent'), status: 'done', note: 'already here', fresh: false },
		{ id: 1, item: item('drill'), status: 'done', note: 'from Basement › Workbench', fresh: false }
	]);
	flash = $state<null | 'ok' | 'fail'>(null);
	flashKey = $state(0);
	toast = $state<null | { text: string; action?: string }>(null);
	scanRead = $state<null | Item>(null);
	private n = 4;
	private pool = 0;

	setFlash(kind: 'ok' | 'fail') {
		this.flash = kind;
		this.flashKey++;
		const k = this.flashKey;
		setTimeout(() => {
			if (this.flashKey === k) this.flash = null;
		}, 900);
	}

	simulateScan() {
		const it = item(POOL[this.pool % POOL.length]);
		this.pool++;
		this.log.forEach((r) => (r.fresh = false));
		const row: LogRow = { id: this.n++, item: it, status: 'queued', note: 'moving…', fresh: true };
		this.log.unshift(row);
		this.setFlash('ok');
		setTimeout(() => {
			const r = this.log.find((x) => x.id === row.id);
			if (r && r.status === 'queued') {
				r.status = 'done';
				r.note = `from ${it.path.join(' › ')}`;
			}
		}, 650);
	}

	simulateFail() {
		this.setFlash('fail');
		this.toast = { text: "That's a product barcode (4006381333931): not used while moving", action: 'Open' };
		setTimeout(() => (this.toast = null), 3500);
	}

	undo(r: LogRow) {
		r.status = 'undone';
		r.note = 'undone, back in its old place';
		r.fresh = false;
	}

	simulateCamera(fail = false) {
		if (fail) {
			this.scanRead = null;
			this.setFlash('fail');
			return;
		}
		this.scanRead = item('drill');
		this.setFlash('ok');
	}
}

export const ps = new ProtoStyle();
