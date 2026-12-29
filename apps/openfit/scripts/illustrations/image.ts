import sharp from "sharp";

const WEBP = { quality: 82, smartSubsample: true, effort: 6 };
const TRANSPARENT = "#0000";
const MASTER = { width: 800, height: 450 };
const THUMBNAIL = 144;

type Pixels = { data: Buffer; width: number; height: number };
type Box = { left: number; top: number; width: number; height: number };
/** An RGBA image without its green background. */
export type CutOut = Pixels & { subject: Box; problems: string[] };

const clamp = (value: number, max = 1) => Math.min(max, Math.max(0, value));

async function readPixels(image: string | Buffer): Promise<Pixels> {
	const { data, info } = await sharp(image)
		.toColourspace("srgb")
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height };
}

/** How much greener a pixel is than it is red or blue. */
function greenness(data: Buffer, pixel: number): number {
	const at = pixel * 3;
	return data[at + 1] - Math.max(data[at], data[at + 2]);
}

/** The median colour along the top and bottom edges. */
function backgroundColour({ data, width, height }: Pixels): number[] {
	return [0, 1, 2].map((channel) => {
		const values: number[] = [];
		for (let x = 4; x < width; x += 16) {
			for (const y of [5, height - 6]) {
				values.push(data[(y * width + x) * 3 + channel]);
			}
		}
		return values.sort((a, b) => a - b)[values.length >> 1];
	});
}

/** For each pixel, whether any (or every) pixel within `radius` is set. */
function spread(
	source: Uint8Array,
	{ width, height }: Pixels,
	radius: number,
	match: "any" | "every",
): Uint8Array {
	const pass = (
		from: Uint8Array,
		length: number,
		lines: number,
		step: number,
		lineStep: number,
	) => {
		const to = new Uint8Array(from.length);
		for (let line = 0; line < lines; line++) {
			const at = (i: number) =>
				i < 0 || i >= length ? 0 : from[line * lineStep + i * step];
			let sum = 0;
			for (let i = 0; i < radius; i++) {
				sum += at(i);
			}
			for (let i = 0; i < length; i++) {
				sum += at(i + radius);
				const set = match === "any" ? sum > 0 : sum === 2 * radius + 1;
				to[line * lineStep + i * step] = set ? 1 : 0;
				sum -= at(i - radius);
			}
		}
		return to;
	};
	return pass(pass(source, width, height, 1, width), height, width, width, 1);
}

/** Replaces the green background with transparency, and checks the image. */
export async function cutOut(image: string | Buffer): Promise<CutOut> {
	const pixels = await readPixels(image);
	const { data, width, height } = pixels;
	const count = width * height;
	const problems: string[] = [];
	const green = backgroundColour(pixels);
	const range = green[1] - Math.max(green[0], green[2]);
	if (range < 150) {
		problems.push(`the background is not green (${green.join(", ")})`);
	}
	if (Math.abs(width / height - 16 / 9) > 0.02) {
		problems.push(`it is not 16:9 (${width}x${height})`);
	}

	/** How much of a pixel is subject, from 0 to 1. */
	const cover = (pixel: number) =>
		clamp(1 - greenness(data, pixel) / Math.max(1, range));
	const solid = Uint8Array.from({ length: count }, (_, pixel) =>
		cover(pixel) > 0.9 ? 1 : 0,
	);
	// Near anything at least 7 pixels thick, which cables and ropes are not.
	const nearShape = spread(spread(solid, pixels, 3, "every"), pixels, 8, "any");

	const out = Buffer.alloc(count * 4);
	let [left, top, right, bottom] = [width, height, -1, -1];
	let [opaque, faint] = [0, 0];
	for (let pixel = 0; pixel < count; pixel++) {
		const mix = cover(pixel);
		// Edited images have a soft halo around shapes, so the faintest half of
		// their edge is cut away. Thin lines keep theirs, or they would vanish.
		const alpha = clamp(
			nearShape[pixel] ? (mix - 0.5) / 0.4 : (mix - 0.15) / 0.45,
		);
		const [r, g, b] = green.map((background, channel) =>
			mix > 0.1
				? clamp((data[pixel * 3 + channel] - (1 - mix) * background) / mix, 255)
				: 0,
		);
		// Green is the weakest channel of every colour in the palette, so any more
		// of it is leftover background, which tints thin cables.
		out.set([r, Math.min(g, r, b), b, Math.round(alpha * 255)], pixel * 4);
		if (alpha > 0.05 && alpha < 0.95) {
			faint++;
		}
		if (alpha > 0.5) {
			opaque++;
			const [x, y] = [pixel % width, Math.floor(pixel / width)];
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
	}
	if (opaque === 0) {
		throw new Error("There is nothing in the image but background");
	}
	const margin = Math.min(left, top, width - 1 - right, height - 1 - bottom);
	if (margin < height * 0.01) {
		problems.push("the subject touches the edge");
	}
	if (faint / opaque > 0.15) {
		problems.push(
			`${Math.round((100 * faint) / opaque)}% of it is half-transparent, which can be a shadow or leftover background`,
		);
	}
	return {
		data: out,
		width,
		height,
		subject: { left, top, width: right - left + 1, height: bottom - top + 1 },
		problems,
	};
}

const rgba = ({ data, width, height }: Pixels) =>
	sharp(data, { raw: { width, height, channels: 4 } });

export function renderMaster(image: CutOut): Promise<Buffer> {
	return rgba(image)
		.resize({ ...MASTER, fit: "contain", background: TRANSPARENT })
		.webp(WEBP)
		.toBuffer();
}

/** A square around the subject, whatever the shape of the image. */
export async function renderThumbnail(image: CutOut): Promise<Buffer> {
	const { subject } = image;
	const side = Math.ceil(Math.max(subject.width, subject.height) * 1.08);
	const left = (side - subject.width) >> 1;
	const top = (side - subject.height) >> 1;
	const square = await rgba(image)
		.extract(subject)
		.extend({
			left,
			top,
			right: side - subject.width - left,
			bottom: side - subject.height - top,
			background: TRANSPARENT,
		})
		.png()
		.toBuffer();
	return sharp(square).resize(THUMBNAIL, THUMBNAIL).webp(WEBP).toBuffer();
}

/**
 * Shrinks a start image towards the bottom of its canvas, so that a taller end
 * pose fits above it at the same size.
 */
export async function makeRoom(
	image: string | Buffer,
	scale: number,
): Promise<Buffer> {
	const pixels = await readPixels(image);
	const { data, width, height } = pixels;
	let bottom = 0;
	for (let pixel = 0; pixel < width * height; pixel++) {
		if (greenness(data, pixel) < 100) {
			bottom = Math.floor(pixel / width);
		}
	}
	const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
	const top = Math.min(height - h, Math.round(height * 0.95 - bottom * scale));
	const [r, g, b] = backgroundColour(pixels);
	return sharp({
		create: { width, height, channels: 3, background: { r, g, b } },
	})
		.composite([
			{
				input: await sharp(image).resize(w, h).png().toBuffer(),
				left: (width - w) >> 1,
				top: Math.max(0, top),
			},
		])
		.jpeg({ quality: 97, chromaSubsampling: "4:4:4" })
		.toBuffer();
}

/**
 * Slides an end image sideways, so that a foot that stays planted is where it
 * was in the start image. `distance` is in pixels, to the right.
 */
export async function shift(
	image: string | Buffer,
	distance: number,
): Promise<Buffer> {
	const pixels = await readPixels(image);
	const { width, height } = pixels;
	if (!Number.isInteger(distance) || Math.abs(distance) >= width) {
		throw new Error(
			`shift distance must be an integer between ${-(width - 1)} and ${width - 1} (got ${distance})`,
		);
	}
	const [r, g, b] = backgroundColour(pixels);
	return sharp({
		create: { width, height, channels: 3, background: { r, g, b } },
	})
		.composite([
			{
				input: await sharp(image)
					.extract({
						left: Math.max(0, -distance),
						top: 0,
						width: width - Math.abs(distance),
						height,
					})
					.png()
					.toBuffer(),
				left: Math.max(0, distance),
				top: 0,
			},
		])
		.jpeg({ quality: 97, chromaSubsampling: "4:4:4" })
		.toBuffer();
}
