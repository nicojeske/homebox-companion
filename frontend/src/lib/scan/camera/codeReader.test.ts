import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import bwipjs from 'bwip-js/node';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ZXING_WASM_SHA256 } from 'barcode-detector/ponyfill';
import { renderDataMatrix } from '$lib/printer/dataMatrix';
import { DOTS_PER_MODULE } from '$lib/printer/rollGeometry';
import { compactForm } from '$lib/printer/tagNumber';
import { createCodeReader, SCAN_FORMATS, type CodeReader } from './codeReader';

/** Node has no ImageData: a stand-in with the same fields, made global for the ponyfill's check. */
class FakeImageData {
	readonly [Symbol.toStringTag] = 'ImageData';
	constructor(
		readonly data: Uint8ClampedArray,
		readonly width: number,
		readonly height: number
	) {}
}

/** An 8-bit RGBA, non-interlaced PNG (what bwip-js writes) as image data. */
function pngToImage(png: Buffer): ImageData {
	const width = png.readUInt32BE(16);
	const height = png.readUInt32BE(20);
	const chunks: Buffer[] = [];
	for (let at = 8; at < png.length; ) {
		const length = png.readUInt32BE(at);
		if (png.toString('ascii', at + 4, at + 8) === 'IDAT')
			chunks.push(png.subarray(at + 8, at + 8 + length));
		at += 12 + length;
	}
	const raw = inflateSync(Buffer.concat(chunks));
	const stride = width * 4;
	const out = new Uint8ClampedArray(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		for (let x = 0; x < stride; x++) {
			const a = x >= 4 ? out[y * stride + x - 4] : 0;
			const b = y > 0 ? out[(y - 1) * stride + x] : 0;
			const c = x >= 4 && y > 0 ? out[(y - 1) * stride + x - 4] : 0;
			const p = a + b - c;
			const pred =
				filter === 1
					? a
					: filter === 2
						? b
						: filter === 3
							? (a + b) >> 1
							: filter === 4
								? Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
									? a
									: Math.abs(p - b) <= Math.abs(p - c)
										? b
										: c
								: 0;
			out[y * stride + x] = (line[x] + pred) & 0xff;
		}
	}
	return new FakeImageData(out, width, height) as unknown as ImageData;
}

async function barcode(bcid: string, text: string): Promise<ImageData> {
	return pngToImage(
		await bwipjs.toBuffer({
			bcid,
			text,
			scale: 3,
			paddingwidth: 10,
			paddingheight: 10,
			backgroundcolor: 'FFFFFF',
		})
	);
}

/** The printed asset tag's symbol, as the printer gets it, with a white quiet zone. */
function printedTagSymbol(tag: number): ImageData {
	const symbol = renderDataMatrix(compactForm(tag), DOTS_PER_MODULE);
	const quiet = 4 * DOTS_PER_MODULE;
	const size = symbol.width + 2 * quiet;
	const data = new Uint8ClampedArray(size * size * 4).fill(255);
	for (let y = 0; y < symbol.height; y++)
		for (let x = 0; x < symbol.width; x++)
			if (symbol.get(x, y)) {
				const i = ((y + quiet) * size + x + quiet) * 4;
				data[i] = data[i + 1] = data[i + 2] = 0;
			}
	return new FakeImageData(data, size, size) as unknown as ImageData;
}

describe('camera code reader', () => {
	let reader: CodeReader;
	let wasm: Buffer;

	beforeAll(async () => {
		vi.stubGlobal('ImageData', FakeImageData);
		vi.stubGlobal('DOMRectReadOnly', class {});
		// In the app the .wasm comes from the companion (locateFile); here straight from disk.
		const path = createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm');
		wasm = await readFile(path);
		reader = await createCodeReader({
			wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength),
		});
	});

	it('self-hosts the very .wasm the ponyfill was built for (bump zxing-wasm with barcode-detector)', () => {
		expect(createHash('sha256').update(wasm).digest('hex')).toBe(ZXING_WASM_SHA256);
	});

	it('asks for exactly the six formats', () => {
		expect([...SCAN_FORMATS].sort()).toEqual(
			['data_matrix', 'ean_13', 'ean_8', 'qr_code', 'upc_a', 'upc_e'].sort()
		);
	});

	it('reads a printed asset tag (Data Matrix)', async () => {
		expect(await reader.read(printedTagSymbol(1281))).toEqual(['a1281']);
	});

	it('reads an EAN-13 product barcode', async () => {
		expect(await reader.read(await barcode('ean13', '4006381333931'))).toEqual(['4006381333931']);
	});

	it('reads EAN-8, UPC-A and UPC-E', async () => {
		expect(await reader.read(await barcode('ean8', '96385074'))).toEqual(['96385074']);
		// zxing reports UPC-A and UPC-E as their GTIN-13, the same one the parser makes of them
		expect(await reader.read(await barcode('upca', '036000291452'))).toEqual(['0036000291452']);
		expect(await reader.read(await barcode('upce', '01234565'))).toEqual(['0012345000065']);
	});

	it('reads a Homebox QR code', async () => {
		const url = 'https://homebox.example/item/5f0c9a3e-8a7b-4c2d-9e1f-0a1b2c3d4e5f';
		expect(await reader.read(await barcode('qrcode', url))).toEqual([url]);
	});

	it('ignores formats it was not asked for (Code 128)', async () => {
		expect(await reader.read(await barcode('code128', 'a1281'))).toEqual([]);
	});
});
