import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
	CatalogExercise,
	CatalogIllustration,
	IllustrationManifest,
} from "./format";
import { CATALOG_IMAGE_URL_PREFIX } from "./image-url";

/** A file of `public/catalog-images/`, with its path in there. */
export type IllustrationFile = { path: string; bytes: Buffer };

/** What the illustrations need to know about an exercise. */
export type IllustratedExercise = Pick<
	CatalogExercise,
	"catalogKey" | "trainingTypeOf"
>;

const KB = 1024;
const MB = 1024 * KB;
const MAX_TOTAL_BYTES = 50 * MB;

type FileRules = { width: number; height: number; maxBytes: number };

const MASTER: FileRules = { width: 800, height: 450, maxBytes: 40 * KB };
const THUMBNAIL: FileRules = { width: 144, height: 144, maxBytes: 10 * KB };

const START_SLIDE = "1.webp";
const END_SLIDE = "2.webp";
const THUMBNAIL_FILE = "thumb.webp";

/** The files an exercise can have. Only the end slide may be left out. */
const FILES: ReadonlyMap<string, FileRules> = new Map([
	[START_SLIDE, MASTER],
	[END_SLIDE, MASTER],
	[THUMBNAIL_FILE, THUMBNAIL],
]);

/** Every file in the folder, except the ones that aren't content. */
export function readIllustrationFiles(dir: string): IllustrationFile[] {
	const read = (folder: string): IllustrationFile[] =>
		readdirSync(join(dir, folder), { withFileTypes: true }).flatMap((entry) => {
			const path = `${folder}${entry.name}`;
			if (path === ".gitkeep" || entry.name === ".DS_Store") {
				return [];
			}
			return entry.isDirectory()
				? read(`${path}/`)
				: [{ path, bytes: readFileSync(join(dir, path)) }];
		});
	return read("");
}

type WebpImage = { width: number; height: number; transparent: boolean };

/**
 * Reads the headers of a still WebP image, or returns undefined for anything
 * else, also a file that is cut off. Encoders leave the transparency out of an
 * image that is opaque throughout.
 *
 * https://developers.google.com/speed/webp/docs/riff_container
 */
function readWebp(bytes: Buffer): WebpImage | undefined {
	const tag = (offset: number) => bytes.toString("latin1", offset, offset + 4);
	if (
		bytes.length < 12 ||
		tag(0) !== "RIFF" ||
		tag(8) !== "WEBP" ||
		bytes.readUInt32LE(4) + 8 !== bytes.length
	) {
		return undefined;
	}
	let hasAlphaChunk = false;
	for (let offset = 12; offset + 8 <= bytes.length; ) {
		const start = offset + 8;
		const size = bytes.readUInt32LE(offset + 4);
		if (start + size > bytes.length) {
			return undefined;
		}
		switch (tag(offset)) {
			case "ALPH":
				hasAlphaChunk = true;
				break;
			// Lossy. The dimensions follow a frame tag and a start code.
			case "VP8 ":
				return size < 10
					? undefined
					: {
							width: bytes.readUInt16LE(start + 6) & 0x3fff,
							height: bytes.readUInt16LE(start + 8) & 0x3fff,
							transparent: hasAlphaChunk,
						};
			// Lossless. A signature byte, then 14 bits for each dimension less one,
			// then whether transparency is used.
			case "VP8L": {
				if (size < 5) {
					return undefined;
				}
				const header = bytes.readUInt32LE(start + 1);
				return {
					width: (header & 0x3fff) + 1,
					height: ((header >>> 14) & 0x3fff) + 1,
					transparent: ((header >>> 28) & 1) === 1,
				};
			}
			case "ANIM":
			case "ANMF":
				return undefined;
		}
		// Chunks start at even offsets.
		offset = start + size + (size % 2);
	}
	return undefined;
}

/** Rounded up, so that a size over a limit never reads as the limit itself. */
function inUnits(bytes: number, unit: number): number {
	return Math.ceil((bytes / unit) * 10) / 10;
}

function checkFile(bytes: Buffer, rules: FileRules): string[] {
	const problems: string[] = [];
	if (bytes.length > rules.maxBytes) {
		problems.push(
			`must be at most ${rules.maxBytes / KB} KB, not ${inUnits(bytes.length, KB)} KB`,
		);
	}
	const image = readWebp(bytes);
	if (!image) {
		problems.push("must be a still WebP image");
		return problems;
	}
	if (image.width !== rules.width || image.height !== rules.height) {
		problems.push(
			`must be ${rules.width}×${rules.height}, not ${image.width}×${image.height}`,
		);
	}
	if (!image.transparent) {
		problems.push("must be transparent");
	}
	return problems;
}

/** The files by the folder they are in, which is named after the exercise. */
function groupByKey(files: readonly IllustrationFile[]) {
	return Map.groupBy(files, ({ path }) => path.slice(0, path.indexOf("/")));
}

/**
 * Checks the files against the rules in `docs/exercise-catalog.md`. Returns one
 * line per broken rule, starting with the file or folder to change. Exercises
 * without files are fine; `exercises` includes the retired ones, which keep
 * theirs.
 */
export function checkIllustrations(
	files: readonly IllustrationFile[],
	exercises: readonly IllustratedExercise[],
): string[] {
	const problems: string[] = [];
	const keys = new Set(exercises.map(({ catalogKey }) => catalogKey));
	const inFolders = files.filter(({ path }) => {
		if (!path.includes("/")) {
			problems.push(`${path}: is not an illustration file`);
			return false;
		}
		return true;
	});
	for (const [key, own] of groupByKey(inFolders)) {
		if (!keys.has(key)) {
			problems.push(`${key}: "${key}" is not an exercise`);
			continue;
		}
		const names = new Set<string>();
		for (const { path, bytes } of own) {
			const name = path.slice(key.length + 1);
			const rules = FILES.get(name);
			names.add(name);
			problems.push(
				...(rules
					? checkFile(bytes, rules)
					: ["is not an illustration file"]
				).map((problem) => `${path}: ${problem}`),
			);
		}
		for (const name of FILES.keys()) {
			if (name !== END_SLIDE && !names.has(name)) {
				problems.push(`${key}/${name}: is missing`);
			}
		}
	}
	problems.sort();

	const total = files.reduce((sum, { bytes }) => sum + bytes.length, 0);
	if (total > MAX_TOTAL_BYTES) {
		problems.push(
			`all files together must be at most ${MAX_TOTAL_BYTES / MB} MB, not ${inUnits(total, MB)} MB`,
		);
	}
	return problems;
}

/** The file's address. It changes with the content, so it can be cached for good. */
function toAddress({ path, bytes }: IllustrationFile): string {
	const fingerprint = createHash("sha256")
		.update(bytes)
		.digest("hex")
		.slice(0, 16);
	return `${CATALOG_IMAGE_URL_PREFIX}${path}?v=${fingerprint}`;
}

/**
 * The illustration of every exercise that has one, its own or, for a training
 * type without files, its parent's. Throws on invalid files.
 */
export function buildIllustrationManifest(
	files: readonly IllustrationFile[],
	exercises: readonly IllustratedExercise[],
): IllustrationManifest {
	const problems = checkIllustrations(files, exercises);
	if (problems.length > 0) {
		throw new Error(
			[
				"The catalog illustrations in public/catalog-images are not valid:",
				...problems.map((problem) => `- ${problem}`),
			].join("\n"),
		);
	}
	const illustrations = new Map<string, CatalogIllustration>();
	for (const [key, own] of groupByKey(files)) {
		const addressOf = (name: string) =>
			own.filter(({ path }) => path === `${key}/${name}`).map(toAddress);
		const [thumbnail] = addressOf(THUMBNAIL_FILE);
		if (thumbnail) {
			illustrations.set(key, {
				slides: [...addressOf(START_SLIDE), ...addressOf(END_SLIDE)],
				thumbnail,
			});
		}
	}
	return Object.fromEntries(
		exercises.flatMap(({ catalogKey, trainingTypeOf }) => {
			const illustration =
				illustrations.get(catalogKey) ??
				(trainingTypeOf ? illustrations.get(trainingTypeOf) : undefined);
			return illustration ? [[catalogKey, illustration]] : [];
		}),
	);
}
