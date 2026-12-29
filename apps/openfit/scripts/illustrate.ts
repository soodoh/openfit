// Prepares and finishes the Exercise catalog illustrations. The images
// themselves are made by an image model: see docs/catalog-illustrations.md.
//
//   bun scripts/illustrate.ts prompt <catalogKey> <1|2> [correction]
//   bun scripts/illustrate.ts make-room <start image> <output> <scale>
//   bun scripts/illustrate.ts shift <end image> <output> <pixels to the right>
//   bun scripts/illustrate.ts finish <catalogKey> <start image> [end image] [--out <directory>]
//
// `finish` removes the background and writes 1.webp, 2.webp and thumb.webp. It
// exits 1 when an image needs a closer look.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkIllustrations } from "@/db/catalog/illustrations";
import poses from "../illustrations/poses.json";
import {
	cutOut,
	makeRoom,
	renderMaster,
	renderThumbnail,
	shift,
} from "./illustrations/image";
import { buildPrompt, type Pose } from "./illustrations/prompt";

const IMAGES = join(import.meta.dirname, "../public/catalog-images");

function findPose(catalogKey: string): Pose {
	const pose = (poses as Pose[]).find((one) => one.catalogKey === catalogKey);
	if (!pose) {
		throw new Error(`illustrations/poses.json has no "${catalogKey}"`);
	}
	return pose;
}

async function finish(catalogKey: string, images: string[], out: string) {
	const expected = findPose(catalogKey).end ? 2 : 1;
	if (images.length !== expected) {
		throw new Error(`${catalogKey} needs ${expected} image(s)`);
	}
	const slides = await Promise.all(images.map((image) => cutOut(image)));
	const files = await Promise.all(slides.map(renderMaster));
	const thumbnail = await renderThumbnail(slides[slides.length - 1]);
	const directory = join(out, catalogKey);
	rmSync(directory, { recursive: true, force: true });
	mkdirSync(directory, { recursive: true });
	const written = [
		...files.map((bytes, index) => ({ name: `${index + 1}.webp`, bytes })),
		{ name: "thumb.webp", bytes: thumbnail },
	];
	for (const { name, bytes } of written) {
		writeFileSync(join(directory, name), bytes);
	}
	return [
		...slides.flatMap(({ problems }, index) =>
			problems.map(
				(problem) => `${catalogKey}, image ${index + 1}: ${problem}`,
			),
		),
		// The size limits and the rest of what CI checks.
		...checkIllustrations(
			written.map(({ name, bytes }) => ({
				path: `${catalogKey}/${name}`,
				bytes,
			})),
			[{ catalogKey, trainingTypeOf: null }],
		),
	];
}

try {
	const [command, ...rest] = process.argv.slice(2);
	// Only `finish` takes options; the other commands accept raw positionals
	// such as negative pixel offsets for `shift` or hyphenated corrections.
	const finishArgs =
		command === "finish"
			? parseArgs({
					args: rest,
					allowPositionals: true,
					options: { out: { type: "string", default: IMAGES } },
				})
			: null;
	const args = finishArgs?.positionals ?? rest;
	if (command === "prompt" && (args[1] === "1" || args[1] === "2")) {
		const slide = args[1] === "1" ? 1 : 2;
		// The correction also works without quotes.
		console.log(buildPrompt(findPose(args[0]), slide, args.slice(2).join(" ")));
	} else if (command === "make-room" && args.length === 3) {
		writeFileSync(args[1], await makeRoom(args[0], Number(args[2])));
	} else if (command === "shift" && args.length === 3) {
		const distance = /^-?\d+$/.test(args[2]) ? Number(args[2]) : Number.NaN;
		writeFileSync(args[1], await shift(args[0], distance));
	} else if (finishArgs && args.length > 1) {
		const problems = await finish(
			args[0],
			args.slice(1),
			finishArgs.values.out,
		);
		if (problems.length > 0) {
			console.error(problems.join("\n"));
			process.exitCode = 1;
		}
	} else {
		console.error(
			"Usage: bun scripts/illustrate.ts prompt|make-room|shift|finish … (see the top of this file)",
		);
		process.exitCode = 2;
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
