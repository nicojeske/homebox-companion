import fontUrl from './fonts/DejaVuSansMono-Bold.ttf?url';

/**
 * The label font: DejaVu Sans Mono Bold, bundled for the label renderer only (the UI never
 * uses it; licence beside the file). Loaded explicitly and awaited before any drawing, so a
 * printed tag never depends on a device font. If loading fails the render fails; it does not
 * fall back to whatever the device has.
 */
export const TAG_FONT_FAMILY = 'HBC Tag Mono';

let loading: Promise<void> | null = null;

export function loadTagFont(): Promise<void> {
	loading ??= (async () => {
		const face = new FontFace(TAG_FONT_FAMILY, `url(${fontUrl})`, { weight: '700' });
		await face.load();
		document.fonts.add(face);
	})().catch((error) => {
		loading = null;
		throw error;
	});
	return loading;
}
