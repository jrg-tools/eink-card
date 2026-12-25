import { DEVICES, type DeviceModel, type Orientation } from './types';
import { canvasToDeviceBmp } from './renderer';

/**
 * stretch: fill, ignore aspect. cover: fill, crop overflow. zoom: whole image visible, white bars.
 * original: 1:1 pixels, centred. scaledown: like zoom but never enlarges.
 */
export type ImageFit = 'stretch' | 'cover' | 'zoom' | 'original' | 'scaledown';

function fitScale(sw: number, sh: number, W: number, H: number, fit: ImageFit): number {
	switch (fit) {
		case 'cover':
			return Math.max(W / sw, H / sh);
		case 'original':
			return 1;
		case 'scaledown':
			return Math.min(1, W / sw, H / sh);
		default:
			return Math.min(W / sw, H / sh);
	}
}

/** Extensions listed explicitly because some browsers don't map them to image/*. */
export const IMAGE_ACCEPT = 'image/*,.tif,.tiff,.svg,.heic,.heif,.avif,.webp,.bmp,.ico';

export interface LoadedImage {
	source: CanvasImageSource;
	width: number;
	height: number;
	/** SVG: rasterised directly at the target size, never resampled. */
	vector: boolean;
}

const isSvg = (f: File) => f.type === 'image/svg+xml' || /\.svgz?$/i.test(f.name);
const isTiff = (f: File) => f.type === 'image/tiff' || /\.tiff?$/i.test(f.name);

async function loadSvg(file: File): Promise<LoadedImage> {
	const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
	const svg = doc.documentElement;
	if (svg.nodeName !== 'svg') throw new Error('Invalid SVG file.');
	// Without explicit width/height browsers guess a size (300×150 or 0): take it from the viewBox.
	const vb = svg
		.getAttribute('viewBox')
		?.split(/[\s,]+/)
		.map(Number);
	let w = parseFloat(svg.getAttribute('width') ?? '');
	let h = parseFloat(svg.getAttribute('height') ?? '');
	if (!(w > 0 && h > 0) && vb?.length === 4) [w, h] = [vb[2], vb[3]];
	if (!(w > 0 && h > 0)) [w, h] = [1000, 1000];
	svg.setAttribute('width', String(w));
	svg.setAttribute('height', String(h));
	svg.setAttribute('preserveAspectRatio', 'none'); // we control aspect ourselves

	const url = URL.createObjectURL(
		new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })
	);
	try {
		const img = new Image();
		img.src = url;
		await img.decode();
		return { source: img, width: w, height: h, vector: true };
	} finally {
		URL.revokeObjectURL(url);
	}
}

async function loadTiff(file: File): Promise<LoadedImage> {
	const UTIF = await import('utif2');
	const buf = await file.arrayBuffer();
	const ifds = UTIF.decode(buf);
	// Multi-page TIFFs: use the largest page (thumbnails are often stored alongside).
	const ifd = ifds.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
	UTIF.decodeImage(buf, ifd);
	const rgba = new Uint8ClampedArray(UTIF.toRGBA8(ifd));
	const bmp = await createImageBitmap(new ImageData(rgba, ifd.width, ifd.height));
	return { source: bmp, width: bmp.width, height: bmp.height, vector: false };
}

/** Decode any image the browser understands, plus TIFF everywhere. EXIF rotation is applied. */
export async function loadImage(file: File): Promise<LoadedImage> {
	if (isSvg(file)) return loadSvg(file);
	try {
		const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
		return { source: bmp, width: bmp.width, height: bmp.height, vector: false };
	} catch (err) {
		if (isTiff(file)) return loadTiff(file); // Safari decodes TIFF natively; others land here
		throw new Error(
			`This browser can't decode "${file.name}". Try JPEG, PNG, WebP, AVIF, GIF, BMP, TIFF or SVG.`,
			{ cause: err }
		);
	}
}

/**
 * Halve repeatedly until within 2× of the target: a single large downscale in
 * canvas samples too few source pixels and aliases (moiré, jagged edges).
 */
function stepDown(img: LoadedImage, tw: number, th: number): CanvasImageSource {
	let src = img.source;
	let [w, h] = [img.width, img.height];
	while (w >= tw * 2 || h >= th * 2) {
		const nw = Math.max(Math.ceil(tw), Math.round(w / 2));
		const nh = Math.max(Math.ceil(th), Math.round(h / 2));
		const c = document.createElement('canvas');
		c.width = nw;
		c.height = nh;
		const ctx = c.getContext('2d')!;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(src, 0, 0, nw, nh);
		[src, w, h] = [c, nw, nh];
	}
	return src;
}

/** Destination rect of an sw×sh image fitted into W×H. Exported for the self-check. */
export function fitRect(sw: number, sh: number, W: number, H: number, fit: ImageFit) {
	if (fit === 'stretch') return { x: 0, y: 0, w: W, h: H };
	const s = fitScale(sw, sh, W, H, fit);
	const w = sw * s;
	const h = sh * s;
	// Whole-pixel offset: at 1:1 a half-pixel shift would blur every pixel.
	return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}

/** Draw the image at the device's native resolution (dimensions swapped for landscape). */
export function renderImageToCanvas(
	img: LoadedImage,
	fit: ImageFit,
	device: DeviceModel,
	orientation: Orientation,
	canvas: HTMLCanvasElement
): void {
	const spec = DEVICES[device] ?? DEVICES.X3;
	const landscape = orientation === 'landscape';
	const W = (canvas.width = landscape ? spec.height : spec.width);
	const H = (canvas.height = landscape ? spec.width : spec.height);

	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('Canvas 2D context unavailable');
	ctx.fillStyle = '#ffffff'; // transparent areas and zoom bars show as paper
	ctx.fillRect(0, 0, W, H);

	const r = fitRect(img.width, img.height, W, H, fit);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(img.vector ? img.source : stepDown(img, r.w, r.h), r.x, r.y, r.w, r.h);
}

/** Render the image fitted to the device and encode it as the device-ready BMP. */
export function renderImageBmp(
	img: LoadedImage,
	fit: ImageFit,
	device: DeviceModel,
	orientation: Orientation
): Blob {
	const canvas = document.createElement('canvas');
	renderImageToCanvas(img, fit, device, orientation, canvas);
	return canvasToDeviceBmp(canvas, device, orientation);
}
