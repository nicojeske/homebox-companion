import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	submit: vi.fn(() => Promise.resolve()),
	read: vi.fn<(image: unknown) => Promise<string[]>>(),
	loadCodeReader: vi.fn(),
	stop: vi.fn(),
	getUserMedia: vi.fn(),
}));

vi.mock('$lib/scan/scanRouter.svelte', () => ({ scanRouter: { submit: mocks.submit } }));
vi.mock('$lib/scan/camera/codeReader', () => ({ loadCodeReader: mocks.loadCodeReader }));

import CameraStrip from './CameraStrip.svelte';

function fakeStream() {
	const track = { stop: mocks.stop, getCapabilities: () => ({}), applyConstraints: vi.fn() };
	return { getTracks: () => [track], getVideoTracks: () => [track] };
}

describe('CameraStrip', () => {
	beforeEach(() => {
		mocks.submit.mockClear();
		mocks.stop.mockClear();
		mocks.read.mockReset().mockResolvedValue([]);
		mocks.loadCodeReader.mockReset().mockResolvedValue({ read: mocks.read });
		mocks.getUserMedia.mockReset().mockImplementation(async () => fakeStream());
		vi.stubGlobal('isSecureContext', true);
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: mocks.getUserMedia },
		});
		vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
		vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1080);
		vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1920);
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
			drawImage: vi.fn(),
			getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height }),
		} as never);
		vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
			setTimeout(() => cb(0), 5)
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('reads continuously and hands each new code to the scan router once while it stays in view', async () => {
		mocks.read.mockResolvedValue(['a1281']);
		render(CameraStrip, { queued: 0, onclose: () => {} });
		await waitFor(() => expect(mocks.read.mock.calls.length).toBeGreaterThan(3));
		expect(mocks.submit.mock.calls).toEqual([['a1281']]);
		mocks.read.mockResolvedValue(['4006381333931']);
		await waitFor(() => expect(mocks.submit).toHaveBeenCalledWith('4006381333931'));
	});

	it('shows how many scans are queued, and nothing when none are', async () => {
		const { rerender } = render(CameraStrip, { queued: 0, onclose: () => {} });
		expect(screen.queryByText(/queued/)).not.toBeInTheDocument();
		await rerender({ queued: 3, onclose: () => {} });
		expect(screen.getByText('3 queued')).toBeInTheDocument();
	});

	it('releases the camera when closed and when the page goes', async () => {
		const onclose = vi.fn();
		const { unmount } = render(CameraStrip, { queued: 0, onclose });
		await waitFor(() => expect(mocks.read).toHaveBeenCalled());
		await fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
		expect(onclose).toHaveBeenCalled();
		unmount();
		expect(mocks.stop).toHaveBeenCalled();
	});

	it('does not touch the history', async () => {
		const push = vi.spyOn(history, 'pushState');
		render(CameraStrip, { queued: 0, onclose: () => {} });
		await waitFor(() => expect(mocks.read).toHaveBeenCalled());
		expect(push).not.toHaveBeenCalled();
	});

	it('says so when the camera cannot start', async () => {
		mocks.getUserMedia.mockRejectedValue(
			Object.assign(new Error('x'), { name: 'NotAllowedError' })
		);
		render(CameraStrip, { queued: 0, onclose: () => {} });
		expect(await screen.findByRole('alert')).toHaveTextContent(/permission denied/i);
	});
});
