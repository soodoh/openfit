import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
	cutOut,
	makeRoom,
	renderMaster,
	renderThumbnail,
	shift,
} from "./image";

const GREEN = "#00ff00";
const GREY = "#a79db8";

function draw(shapes: string, width = 640, height = 360): Promise<Buffer> {
	return sharp(
		Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${GREEN}"/>${shapes}</svg>`,
		),
	)
		.png()
		.toBuffer();
}

const FIGURE = `<rect x="280" y="100" width="80" height="200" fill="${GREY}"/>`;
const alphaAt = (
	{ data, width }: { data: Buffer; width: number },
	x: number,
	y: number,
) => data[(y * width + x) * 4 + 3];

describe("cutOut", () => {
	it("keeps the subject and makes the background transparent", async () => {
		const image = await cutOut(await draw(FIGURE));

		expect(image.problems).toEqual([]);
		expect(image.subject).toEqual({
			left: 280,
			top: 100,
			width: 80,
			height: 200,
		});
		expect(alphaAt(image, 320, 200)).toBe(255);
		expect(alphaAt(image, 20, 20)).toBe(0);
	});

	it("keeps a faint thin line away from shapes, but not a halo around one", async () => {
		// Each is a little more green than grey.
		const image = await cutOut(
			await draw(
				`<rect x="60" y="200" width="150" height="1" fill="${GREY}" opacity="0.4"/>` +
					`<rect x="277" y="97" width="86" height="206" fill="${GREY}" opacity="0.4"/>${FIGURE}`,
			),
		);

		expect(alphaAt(image, 100, 200)).toBeGreaterThan(100);
		expect(alphaAt(image, 278, 200)).toBeLessThan(20);
	});

	it("removes the green tint that the background leaves on thin lines", async () => {
		const { data, width } = await cutOut(
			await draw(
				`<rect x="60" y="200" width="150" height="2" fill="#6b7b70"/>${FIGURE}`,
			),
		);

		const [r, g, b, alpha] = data.subarray((200 * width + 100) * 4);
		expect(alpha).toBeGreaterThan(0);
		expect(g).toBeLessThanOrEqual(Math.min(r, b));
	});

	it.each([
		[
			"the subject touches the edge",
			`<rect y="100" width="80" height="200" fill="${GREY}"/>`,
		],
		[
			"half-transparent",
			`${FIGURE}<rect x="100" y="310" width="440" height="30" fill="#000" opacity="0.3"/>`,
		],
	])("reports that %s", async (problem, shapes) => {
		const { problems } = await cutOut(await draw(shapes));

		expect(problems.join()).toContain(problem);
	});

	it("reports the wrong background and shape", async () => {
		const image = await sharp({
			create: { width: 400, height: 400, channels: 3, background: "#fff" },
		})
			.png()
			.toBuffer();

		const { problems } = await cutOut(image);

		expect(problems.join()).toContain("not green");
		expect(problems.join()).toContain("not 16:9");
	});

	it("rejects an image with nothing in it", async () => {
		await expect(cutOut(await draw(""))).rejects.toThrow("nothing");
	});
});

describe("rendering", () => {
	it("makes the sizes that the catalog checks ask for", async () => {
		const image = await cutOut(await draw(FIGURE));

		const master = await sharp(await renderMaster(image)).metadata();
		const thumbnail = await sharp(await renderThumbnail(image)).metadata();

		expect(master).toMatchObject({
			format: "webp",
			width: 800,
			height: 450,
			hasAlpha: true,
		});
		expect(thumbnail).toMatchObject({
			format: "webp",
			width: 144,
			height: 144,
			hasAlpha: true,
		});
	});
});

describe("makeRoom", () => {
	it("shrinks the subject and keeps it near the bottom", async () => {
		const smaller = await cutOut(await makeRoom(await draw(FIGURE), 0.5));

		expect(smaller.problems).toEqual([]);
		expect(smaller).toMatchObject({ width: 640, height: 360 });
		expect(smaller.subject.height).toBeCloseTo(100, -1);
		expect(smaller.subject.top).toBeGreaterThan(200);
	});
});

describe("shift", () => {
	it.each([50, 0, -50])("moves the subject %i pixels sideways", async (by) => {
		const moved = await cutOut(await shift(await draw(FIGURE), by));

		expect(moved.problems).toEqual([]);
		expect(moved).toMatchObject({ width: 640, height: 360 });
		expect(moved.subject.left).toBeCloseTo(280 + by, -1);
		expect(moved.subject.top).toBeCloseTo(100, -1);
	});

	it.each([12.5, Number.NaN, Number.POSITIVE_INFINITY, 640, -640])(
		"rejects invalid distance %s",
		async (by) => {
			await expect(shift(await draw(FIGURE), by)).rejects.toThrow(
				"shift distance must be an integer between -639 and 639",
			);
		},
	);
});
