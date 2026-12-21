/**
 * The camera's code reader: `barcode-detector`'s ponyfill (zxing-wasm underneath), asked for
 * exactly the six formats the app scans. The reader `.wasm` (~1 MiB) is served by the
 * companion itself, never from the jsDelivr CDN the library defaults to, and both it and the
 * ponyfill's JavaScript are loaded only when the camera first opens (`loadCodeReader`).
 */
import type { BarcodeFormat } from 'barcode-detector/ponyfill';
// Vite copies the file into the build (hashed, under _app/immutable/assets) and gives its URL.
// zxing-wasm is pinned to the version barcode-detector bundles (the test checks the hash).
import readerWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/** Data Matrix asset tags, Homebox QR codes and product barcodes; nothing else. */
export const SCAN_FORMATS: readonly BarcodeFormat[] = [
	'data_matrix',
	'qr_code',
	'ean_13',
	'ean_8',
	'upc_a',
	'upc_e',
];

/** What can be read: a camera frame (ImageData) or a photo (Blob / ImageBitmap). */
export type CodeImage = ImageData | ImageBitmap | Blob;

export interface CodeReader {
	/** The raw text of every code found in the image (empty when none). */
	read(image: CodeImage): Promise<string[]>;
}

/** Emscripten module overrides: where the `.wasm` comes from. */
export interface ReaderWasm {
	locateFile?: (path: string, prefix: string) => string;
	wasmBinary?: ArrayBuffer;
}

/** A reader over the given `.wasm` source; rejects if the module can't load. */
export async function createCodeReader(wasm: ReaderWasm): Promise<CodeReader> {
	const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
	await prepareZXingModule({ overrides: wasm, fireImmediately: true });
	const detector = new BarcodeDetector({ formats: [...SCAN_FORMATS] });
	return {
		async read(image) {
			return (await detector.detect(image)).map((code) => code.rawValue);
		},
	};
}

let appReader: Promise<CodeReader> | null = null;

/** The app's reader, loaded once on first use from the companion; a failed load is retried. */
export function loadCodeReader(): Promise<CodeReader> {
	if (!appReader) {
		appReader = createCodeReader({
			locateFile: (path, prefix) => (path.endsWith('.wasm') ? readerWasmUrl : prefix + path),
		});
		appReader.catch(() => {
			appReader = null;
		});
	}
	return appReader;
}
