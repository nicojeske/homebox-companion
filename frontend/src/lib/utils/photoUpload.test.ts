import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from '$lib/api/client';
import { clipboardImages, imageFiles, uploadErrorMessage } from './photoUpload';

const file = (name: string, type: string) => new File(['x'], name, { type });

describe('imageFiles', () => {
	it('keeps the images and counts what is not one', () => {
		const photo = file('drill.jpg', 'image/jpeg');
		const shot = file('screen.png', 'image/png');
		const result = imageFiles([photo, file('manual.pdf', 'application/pdf'), shot]);
		expect(result.images).toEqual([photo, shot]);
		expect(result.skipped).toBe(1);
	});

	it('takes a phone photo the browser gives no type by its extension', () => {
		const heic = file('IMG_0042.HEIC', '');
		expect(imageFiles([heic]).images).toEqual([heic]);
		expect(imageFiles([file('notes', '')]).skipped).toBe(1);
	});
});

describe('uploadErrorMessage', () => {
	it("shows the server's reason for a refused photo", () => {
		const tooLarge = new ApiError(413, 'File too large. Maximum size is 20MB');
		expect(uploadErrorMessage(tooLarge)).toBe('File too large. Maximum size is 20MB');
	});

	it('says to try again when the server or the network failed', () => {
		expect(uploadErrorMessage(new ApiError(502, 'Bad gateway'))).toBe(
			'Could not add the photo. Try again.'
		);
		expect(uploadErrorMessage(new NetworkError('Failed to fetch', new Error('offline')))).toBe(
			'Could not add the photo. Try again.'
		);
	});
});

describe('clipboardImages', () => {
	const entry = (kind: string, got: File | null) => ({ kind, getAsFile: () => got });

	it('takes the images off a clipboard and ignores text', () => {
		const shot = file('image.png', 'image/png');
		const items = [
			entry('string', null),
			entry('file', shot),
			entry('file', file('a.txt', 'text/plain')),
		];
		expect(clipboardImages({ items } as unknown as DataTransfer)).toEqual([shot]);
	});

	it('is empty for a clipboard of text or none', () => {
		expect(clipboardImages({ items: [entry('string', null)] } as unknown as DataTransfer)).toEqual(
			[]
		);
		expect(clipboardImages(null)).toEqual([]);
	});
});
