/**
 * PROTOTYPE (throwaway): navigation + home screen variants for the wayfinder ticket
 * "What do navigation and the home screen look like?". Lives on branch prototype/nav-home only.
 *
 * Three variants, switchable via ?variant=A|B|C on any route. The variant swaps the whole app
 * shell (header / bottom bar / sidebar) around the real pages, and the home screen at
 * /prototype-home. Everything here is stub data; nothing writes to Homebox.
 */
import { browser } from '$app/environment';

export type Variant = 'A' | 'B' | 'C';
export const VARIANTS: { key: Variant; name: string }[] = [
	{ key: 'A', name: 'Tabs + centre Scan' },
	{ key: 'B', name: 'Search bar is the app' },
	{ key: 'C', name: 'Task hub' },
];

class ProtoNav {
	variant = $state<Variant | null>(null);
	/** auto = follow (pointer: coarse); touch/mouse force the device kind for evaluation */
	device = $state<'auto' | 'touch' | 'mouse'>('auto');
	coarse = $state(false);
	ble = $state<'off' | 'connecting' | 'on'>('off');
	scanOpen = $state(false);
	menuOpen = $state(false);

	get touch(): boolean {
		return this.device === 'auto' ? this.coarse : this.device === 'touch';
	}

	init(): void {
		if (!browser) return;
		const mq = window.matchMedia('(pointer: coarse)');
		this.coarse = mq.matches;
		mq.addEventListener('change', (e) => (this.coarse = e.matches));
	}

	cycleBle(): void {
		if (this.ble === 'on') {
			this.ble = 'off';
		} else {
			this.ble = 'connecting';
			setTimeout(() => (this.ble = 'on'), 700);
		}
	}
}

export const protoNav = new ProtoNav();

/** Append the current variant so links stay inside the prototype after a reload. */
export function h(path: string): string {
	const v = protoNav.variant;
	if (!v) return path;
	return path + (path.includes('?') ? '&' : '?') + 'variant=' + v;
}

export function isActive(current: string, target: string): boolean {
	const t = target.split('?')[0];
	return t === '/prototype-home' ? current === t : current.startsWith(t);
}
