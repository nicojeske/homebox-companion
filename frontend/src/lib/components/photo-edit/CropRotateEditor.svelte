<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { beforeNavigate, pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { RotateCcw, RotateCw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import Loader from '$lib/components/Loader.svelte';
	import {
		JPEG_QUALITY,
		MAX_STRAIGHTEN,
		NO_ROTATION,
		dragCrop,
		drawCrop,
		drawMatrix,
		fitCrop,
		fitStage,
		frameSize,
		fullCrop,
		isWhole,
		outputPlan,
		savedFile,
		turnQuarter,
		type CropHandle,
		type CropRect,
		type EditState,
		type ResizeHandle,
		type Rotation,
	} from '$lib/photos/cropRotate';
	import { decodePhoto, drawPreview, encodePhoto, type DecodedPhoto } from './photoCanvas';

	/**
	 * Crop & rotate (spec #183, ticket #184): one photo full screen on the dark ground, a free
	 * crop drawn in one drag across the whole photo, then dragged by its corners and sides (or
	 * moved whole), Rotate in quarter turns and a fine Straighten. Save hands back an edited copy of
	 * the file (same name and type, a JPEG for anything else) and the crop and turn it was made
	 * with; the caller then closes it and does the saving. Cancel, Esc and the browser's Back leave it, and only it: opening adds one same-page
	 * history entry. With `onkeep` it is the accept step of a fresh camera shot (Discard and Use
	 * photo). `edit` opens it at an earlier crop and turn of this file.
	 * While open it owns the keyboard: Esc is caught before any screen underneath sees it, and no
	 * key pressed in it reaches their window listeners. The maths is `$lib/photos/cropRotate`;
	 * decoding, drawing and encoding are `./photoCanvas`.
	 */
	interface Props {
		file: File;
		/** Where to start: the crop and turn of an earlier save. Default: the whole photo. */
		edit?: EditState | null;
		onsave: (file: File, edit: EditState) => void;
		oncancel: () => void;
		/**
		 * Set for a fresh camera shot: the buttons read Discard and Use photo, and this is called,
		 * instead of `onsave`, when the shot is to be used as it is: nothing was changed, or the
		 * browser can't draw it.
		 */
		onkeep?: () => void;
	}

	let { file, edit = null, onsave, oncancel, onkeep }: Props = $props();

	/** Room around the frame on the stage, so a handle on its edge is whole and reachable. */
	const STAGE_INSET = 24;
	/** The crop's smallest side on screen, in CSS pixels: the handles stay apart. */
	const MIN_CROP_ON_SCREEN = 48;
	/** A drag draws a crop once it is this long, in CSS pixels: a tap leaves the whole photo. */
	const DRAW_AFTER = 8;

	type Load =
		| { status: 'loading' }
		| { status: 'ready'; photo: DecodedPhoto }
		| { status: 'refused' };

	let load = $state<Load>({ status: 'loading' });
	let rotation = $state<Rotation>(NO_ROTATION);
	/** The crop as last set by a drag, Rotate or Reset; the straighten angle fits it inside. */
	let chosen = $state<CropRect>({ x: 0, y: 0, width: 0, height: 0 });
	let saving = $state(false);
	let saveError = $state<string | null>(null);

	let dialog = $state<HTMLDivElement | null>(null);
	let stage = $state<HTMLDivElement | null>(null);
	let canvas = $state<HTMLCanvasElement | null>(null);
	let stageSize = $state({ width: 0, height: 0 });
	let pixelRatio = $state(1);

	const photo = $derived(load.status === 'ready' ? load.photo : null);
	const size = $derived(photo ? { width: photo.width, height: photo.height } : null);
	const crop = $derived(size ? fitCrop(size, rotation, chosen) : chosen);

	/** The crop is the whole photo: a drag inside it draws a new one (there is no room to move it). */
	const whole = $derived(size !== null && isWhole(size, rotation, chosen));
	const untouched = $derived(whole && rotation.quarterTurns === 0 && rotation.straighten === 0);

	/** Where the frame sits on the stage (CSS pixels), inside the inset. */
	const layout = $derived.by(() => {
		if (!size) return { scale: 0, left: 0, top: 0 };
		const room = {
			width: Math.max(0, stageSize.width - 2 * STAGE_INSET),
			height: Math.max(0, stageSize.height - 2 * STAGE_INSET),
		};
		if (room.width === 0 || room.height === 0) return { scale: 0, left: 0, top: 0 };
		const fit = fitStage(frameSize(size, rotation), room);
		return { scale: fit.scale, left: fit.left + STAGE_INSET, top: fit.top + STAGE_INSET };
	});

	/** The crop on screen, in CSS pixels from the stage's top left. */
	const box = $derived({
		x: layout.left + crop.x * layout.scale,
		y: layout.top + crop.y * layout.scale,
		width: crop.width * layout.scale,
		height: crop.height * layout.scale,
	});

	const minSize = $derived.by(() => {
		if (!size) return 1;
		const frame = frameSize(size, rotation);
		const shortest = Math.min(frame.width, frame.height);
		const onScreen = layout.scale > 0 ? MIN_CROP_ON_SCREEN / layout.scale : 1;
		return Math.max(1, Math.min(onScreen, shortest / 2));
	});

	const canSave = $derived(load.status === 'ready' && !saving);

	// Decode the photo (and start over) whenever the file changes.
	$effect(() => {
		const current = file;
		let cancelled = false;
		let decoded: DecodedPhoto | null = null;
		load = { status: 'loading' };
		saveError = null;
		void decodePhoto(current).then((result) => {
			if (cancelled) return result?.close();
			decoded = result;
			if (!result) {
				const keep = untrack(() => onkeep);
				if (keep) keep();
				else load = { status: 'refused' };
				return;
			}
			const start = untrack(() => edit);
			rotation = start?.rotation ?? NO_ROTATION;
			chosen = start?.crop ?? fullCrop(result, NO_ROTATION);
			load = { status: 'ready', photo: result };
		});
		return () => {
			cancelled = true;
			decoded?.close();
		};
	});

	// The preview follows the photo, the turn, the crop and the stage.
	$effect(() => {
		if (!canvas || !photo || !size || layout.scale === 0) return;
		canvas.width = Math.round(stageSize.width * pixelRatio);
		canvas.height = Math.round(stageSize.height * pixelRatio);
		const origin = { x: -layout.left / layout.scale, y: -layout.top / layout.scale };
		drawPreview(canvas, photo, drawMatrix(size, rotation, origin, layout.scale * pixelRatio), {
			x: box.x * pixelRatio,
			y: box.y * pixelRatio,
			width: box.width * pixelRatio,
			height: box.height * pixelRatio,
		});
	});

	onMount(() => {
		void tick().then(() => dialog?.focus());
		const measure = () => {
			if (!stage) return;
			const rect = stage.getBoundingClientRect();
			stageSize = { width: rect.width, height: rect.height };
			pixelRatio = window.devicePixelRatio || 1;
		};
		measure();
		if (typeof ResizeObserver === 'undefined') {
			window.addEventListener('resize', measure);
			return () => window.removeEventListener('resize', measure);
		}
		const observer = new ResizeObserver(measure);
		if (stage) observer.observe(stage);
		return () => observer.disconnect();
	});

	/** The same-page history entry, which Back takes off, is still there. */
	let ownsEntry = false;
	let closed = false;

	onMount(() => {
		pushState('', { ...page.state, cropRotate: true });
		ownsEntry = true;
	});

	// Back took the entry off: close.
	$effect(() => {
		if (page.state.cropRotate || !ownsEntry) return;
		ownsEntry = false;
		untrack(oncancel);
	});

	// Going elsewhere (a scan that opens an item) closes it too; its entry stays behind.
	beforeNavigate(() => {
		ownsEntry = false;
		oncancel();
	});

	onDestroy(() => {
		closed = true;
		if (!ownsEntry) return;
		ownsEntry = false;
		history.back();
	});

	function rotate(direction: 1 | -1): void {
		if (!size) return;
		const next = turnQuarter(size, { rotation, crop: chosen }, direction);
		rotation = next.rotation;
		chosen = next.crop;
	}

	function straighten(e: Event): void {
		const value = Number((e.currentTarget as HTMLInputElement).value);
		rotation = { ...rotation, straighten: value };
	}

	function reset(): void {
		if (!size) return;
		rotation = NO_ROTATION;
		chosen = fullCrop(size, NO_ROTATION);
	}

	// Dragging a handle (pointer: touch, pen or mouse).
	let drag: {
		handle: CropHandle | 'draw';
		pointer: number;
		x: number;
		y: number;
		start: CropRect;
	} | null = null;

	function startDrag(e: PointerEvent, handle: CropHandle): void {
		if (!size || layout.scale === 0) return;
		e.stopPropagation();
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		drag = {
			handle: handle === 'move' && whole ? 'draw' : handle,
			pointer: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			start: crop,
		};
	}

	function moveDrag(e: PointerEvent): void {
		if (!drag || !size || e.pointerId !== drag.pointer) return;
		const dx = (e.clientX - drag.x) / layout.scale;
		const dy = (e.clientY - drag.y) / layout.scale;
		if (drag.handle !== 'draw') {
			chosen = dragCrop(size, rotation, drag.start, drag.handle, dx, dy, minSize);
			return;
		}
		if (whole && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAW_AFTER) return;
		const from = framePoint(drag.x, drag.y);
		chosen = drawCrop(size, rotation, from, { x: from.x + dx, y: from.y + dy }, minSize);
	}

	/** A point on the screen as a point of the frame, in image pixels. */
	function framePoint(clientX: number, clientY: number): { x: number; y: number } {
		const at = stage?.getBoundingClientRect();
		return {
			x: (clientX - (at?.left ?? 0) - layout.left) / layout.scale,
			y: (clientY - (at?.top ?? 0) - layout.top) / layout.scale,
		};
	}

	function endDrag(e: PointerEvent): void {
		if (drag?.pointer === e.pointerId) drag = null;
	}

	/** Arrow keys on a focused handle: 1% of the photo's long side, Shift for 10%. */
	function nudge(e: KeyboardEvent, handle: CropHandle): void {
		if (!size) return;
		const arrows: Record<string, [number, number]> = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, -1],
			ArrowDown: [0, 1],
		};
		const arrow = arrows[e.key];
		if (!arrow) return;
		e.preventDefault();
		const frame = frameSize(size, rotation);
		const step = (Math.max(frame.width, frame.height) / 100) * (e.shiftKey ? 10 : 1);
		chosen = dragCrop(size, rotation, crop, handle, arrow[0] * step, arrow[1] * step, minSize);
	}

	async function save(): Promise<void> {
		if (!photo || !size || !canSave) return;
		if (onkeep && untouched) return onkeep();
		saving = true;
		saveError = null;
		const saved = $state.snapshot({ rotation, crop });
		const plan = outputPlan(size, saved.rotation, saved.crop);
		const target = savedFile(file.name, file.type);
		const blob = await encodePhoto(photo, plan, target.type, JPEG_QUALITY).catch(() => null);
		if (closed) return; // left while the copy was made
		saving = false;
		if (!blob) {
			saveError = "Couldn't save the edited photo. Try again.";
			return;
		}
		onsave(new File([blob], target.name, { type: blob.type || target.type }), saved);
	}

	/** Esc, wherever focus is: caught on the way down, so a viewer or sheet underneath never sees it. */
	function onkeydowncapture(e: KeyboardEvent): void {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopImmediatePropagation();
		oncancel();
	}

	const HANDLES: { handle: ResizeHandle; label: string; at: [number, number] }[] = [
		{ handle: 'nw', label: 'Top left corner', at: [0, 0] },
		{ handle: 'n', label: 'Top side', at: [0.5, 0] },
		{ handle: 'ne', label: 'Top right corner', at: [1, 0] },
		{ handle: 'e', label: 'Right side', at: [1, 0.5] },
		{ handle: 'se', label: 'Bottom right corner', at: [1, 1] },
		{ handle: 's', label: 'Bottom side', at: [0.5, 1] },
		{ handle: 'sw', label: 'Bottom left corner', at: [0, 1] },
		{ handle: 'w', label: 'Left side', at: [0, 0.5] },
	];

	/** The brass mark each handle draws (an L at a corner, a bar on a side). */
	const MARK: Record<ResizeHandle, string> = {
		nw: 'size-5 translate-x-1 translate-y-1 border-l-4 border-t-4',
		ne: 'size-5 -translate-x-1 translate-y-1 border-r-4 border-t-4',
		se: 'size-5 -translate-x-1 -translate-y-1 border-b-4 border-r-4',
		sw: 'size-5 translate-x-1 -translate-y-1 border-b-4 border-l-4',
		n: 'h-1 w-6 translate-y-hairline bg-brass-fill',
		s: 'h-1 w-6 -translate-y-hairline bg-brass-fill',
		e: 'h-6 w-1 -translate-x-hairline bg-brass-fill',
		w: 'h-6 w-1 translate-x-hairline bg-brass-fill',
	};
</script>

<svelte:window {onkeydowncapture} />

<!-- Stays dark in both themes around the photo, never on it -->
<div
	bind:this={dialog}
	data-theme="night"
	role="dialog"
	aria-modal="true"
	aria-labelledby="crop-rotate-title"
	tabindex="-1"
	onkeydown={(e) => e.stopPropagation()}
	class="fixed inset-0 z-overlay flex flex-col bg-oak font-interface text-ink outline-none"
>
	<div class="pt-safe shrink-0 border-b border-card-edge">
		<div class="flex min-h-14 items-center justify-between gap-md px-lg py-sm">
			<Button variant="text" onclick={oncancel}>{onkeep ? 'Discard' : 'Cancel'}</Button>
			<h2 id="crop-rotate-title" class="truncate text-section-tab text-ink">Crop & rotate</h2>
			{#if load.status === 'refused'}
				<span class="min-w-touch" aria-hidden="true"></span>
			{:else}
				<Button size="sm" onclick={save} disabled={!canSave} loading={saving}>
					{onkeep ? 'Use photo' : 'Save'}
				</Button>
			{/if}
		</div>
		{#if saveError}
			<p role="alert" class="px-lg pb-sm text-label text-late-red">{saveError}</p>
		{/if}
	</div>

	<div bind:this={stage} class="relative min-h-0 flex-1 touch-none select-none overflow-hidden">
		{#if load.status === 'loading'}
			<div class="grid h-full place-items-center"><Loader message="Opening the photo…" /></div>
		{:else if load.status === 'refused'}
			<div class="grid h-full place-items-center p-section">
				<p class="max-w-sm text-center text-body text-ink-faded">
					This browser can't open this photo to edit it (a HEIC photo, say). Pick a JPEG or PNG, or
					take the photo again with the camera.
				</p>
			</div>
		{:else}
			<canvas bind:this={canvas} class="absolute inset-0 h-full w-full" aria-hidden="true"></canvas>
			<!-- The crop: drag inside it to draw it (while it is the whole photo) or move it, by a corner or side to resize it -->
			<button
				type="button"
				aria-label="Crop area"
				class="absolute {whole
					? 'cursor-crosshair'
					: 'cursor-move'} border-2 border-brass-fill focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-ink"
				style="left: {box.x}px; top: {box.y}px; width: {box.width}px; height: {box.height}px;"
				onpointerdown={(e) => startDrag(e, 'move')}
				onpointermove={moveDrag}
				onpointerup={endDrag}
				onpointercancel={endDrag}
				onkeydown={(e) => nudge(e, 'move')}
			></button>
			{#each HANDLES as { handle, label, at } (handle)}
				<button
					type="button"
					aria-label={label}
					class="absolute flex size-touch -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-ink"
					style="left: {box.x + at[0] * box.width}px; top: {box.y + at[1] * box.height}px;"
					onpointerdown={(e) => startDrag(e, handle)}
					onpointermove={moveDrag}
					onpointerup={endDrag}
					onpointercancel={endDrag}
					onkeydown={(e) => nudge(e, handle)}
				>
					<span class="block border-brass-fill {MARK[handle]}"></span>
				</button>
			{/each}
		{/if}
	</div>

	{#if load.status === 'ready'}
		<div class="pb-safe shrink-0 border-t border-card-edge">
			<div class="px-lg py-sm">
				<!-- Hidden, not gone, once there is a crop: the stage must not resize under the finger -->
				<p class="text-center text-label text-ink-faded" class:invisible={!whole}>
					Drag across the photo to crop
				</p>
				<div class="flex items-center justify-between gap-md">
					<label for="crop-rotate-straighten" class="text-label text-ink-faded">
						Straighten
						<span class="font-record tabular-nums text-ink">{rotation.straighten}°</span>
					</label>
					<Button variant="text" onclick={reset}>Reset</Button>
				</div>
				<div class="flex items-center gap-sm">
					<button
						type="button"
						class="btn-icon-touch shrink-0"
						onclick={() => rotate(-1)}
						aria-label="Rotate left"
						title="Rotate left"
					>
						<RotateCcw size={22} />
					</button>
					<input
						id="crop-rotate-straighten"
						type="range"
						min={-MAX_STRAIGHTEN}
						max={MAX_STRAIGHTEN}
						step="0.5"
						value={rotation.straighten}
						oninput={straighten}
						class="slider-primary min-w-0 flex-1 cursor-pointer"
					/>
					<button
						type="button"
						class="btn-icon-touch shrink-0"
						onclick={() => rotate(1)}
						aria-label="Rotate right"
						title="Rotate right"
					>
						<RotateCw size={22} />
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>
