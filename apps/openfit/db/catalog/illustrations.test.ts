import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readExerciseFiles } from "./build";
import { checkCatalog } from "./checks";
import {
	buildIllustrationManifest,
	checkIllustrations,
	type IllustratedExercise,
	readIllustrationFiles,
} from "./illustrations";

/** Files that libwebp made, so that the checks are tested on real WebP. */
const sample = (name: string) =>
	readFileSync(new URL(`./sample-images/${name}.webp`, import.meta.url));
const MASTER = sample("master-lossy");
const THUMBNAIL = sample("thumb");

/** The file with `size` bytes in total, by adding a chunk that viewers skip. */
function padTo(size: number, file: Buffer): Buffer {
	const padded = Buffer.alloc(size);
	file.copy(padded);
	padded.writeUInt32LE(size - 8, 4);
	padded.write("EXIF", file.length, "latin1");
	padded.writeUInt32LE(size - file.length - 8, file.length + 4);
	return padded;
}

const RUNNING: IllustratedExercise = {
	catalogKey: "running",
	trainingTypeOf: null,
};
const TEMPO_RUN: IllustratedExercise = {
	catalogKey: "tempo-run",
	trainingTypeOf: "running",
};
const PULL_UP: IllustratedExercise = {
	catalogKey: "pull-up",
	trainingTypeOf: null,
};
const EXERCISES = [PULL_UP, RUNNING, TEMPO_RUN];

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "openfit-illustrations-"));
	writeFileSync(join(dir, ".gitkeep"), "");
});

afterEach(() => rmSync(dir, { recursive: true }));

function save(files: Record<string, Buffer>) {
	for (const [path, bytes] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), bytes);
	}
}

const check = (exercises = EXERCISES) =>
	checkIllustrations(readIllustrationFiles(dir), exercises);
const build = (exercises = EXERCISES) =>
	buildIllustrationManifest(readIllustrationFiles(dir), exercises);

it("has valid illustrations in the app", () => {
	const inApp = (path: string) => fileURLToPath(new URL(path, import.meta.url));
	const { exercises } = checkCatalog(readExerciseFiles(inApp("./exercises/")));
	expect(
		checkIllustrations(
			readIllustrationFiles(inApp("../../public/catalog-images/")),
			exercises,
		),
	).toEqual([]);
});

describe("the checks", () => {
	it("accept one or two slides and a thumbnail, lossy or lossless", () => {
		save({
			"running/1.webp": MASTER,
			"running/thumb.webp": THUMBNAIL,
			"pull-up/1.webp": MASTER,
			"pull-up/2.webp": sample("master-lossless"),
			"pull-up/thumb.webp": THUMBNAIL,
		});
		expect(check()).toEqual([]);
	});

	it("accept exercises without files", () => {
		expect(check()).toEqual([]);
	});

	it("accept files at the size limits, and reject one byte more", () => {
		save({
			"running/1.webp": padTo(40 * 1024, MASTER),
			"running/thumb.webp": padTo(10 * 1024, THUMBNAIL),
		});
		expect(check()).toEqual([]);

		save({
			"running/1.webp": padTo(40 * 1024 + 1, MASTER),
			"running/thumb.webp": padTo(10 * 1024 + 1, THUMBNAIL),
		});
		expect(check()).toEqual([
			"running/1.webp: must be at most 40 KB, not 40.1 KB",
			"running/thumb.webp: must be at most 10 KB, not 10.1 KB",
		]);
	});

	it("reject more than 50 MB in total", () => {
		const master = padTo(40 * 1024, MASTER);
		const thumbnail = padTo(10 * 1024, THUMBNAIL);
		// Two slides and a thumbnail are 90 KB, so 568 exercises are 49.9 MB.
		const exercises = Array.from({ length: 569 }, (_, index) => ({
			catalogKey: `exercise-${index}`,
			trainingTypeOf: null,
		}));
		const files = exercises.flatMap(({ catalogKey }) => [
			{ path: `${catalogKey}/1.webp`, bytes: master },
			{ path: `${catalogKey}/2.webp`, bytes: master },
			{ path: `${catalogKey}/thumb.webp`, bytes: thumbnail },
		]);
		expect(checkIllustrations(files.slice(0, 568 * 3), exercises)).toEqual([]);
		expect(checkIllustrations(files, exercises)).toEqual([
			"all files together must be at most 50 MB, not 50.1 MB",
		]);
	});

	it("reject the wrong dimensions", () => {
		save({ "running/1.webp": THUMBNAIL, "running/thumb.webp": MASTER });
		expect(check()).toEqual([
			"running/1.webp: must be 800×450, not 144×144",
			"running/thumb.webp: must be 144×144, not 800×450",
		]);
	});

	it.each(["opaque-lossy", "opaque-lossless"])(
		"reject an image without transparency (%s)",
		(name) => {
			save({ "running/1.webp": sample(name), "running/thumb.webp": THUMBNAIL });
			expect(check()).toEqual(["running/1.webp: must be transparent"]);
		},
	);

	it.each([
		["another format", Buffer.from("\x89PNG\r\n\x1a\n", "latin1")],
		["an empty file", Buffer.alloc(0)],
		["a file that is cut off", MASTER.subarray(0, -40)],
		["an animation", sample("animated")],
	])("reject %s", (_, bytes) => {
		save({ "running/1.webp": bytes, "running/thumb.webp": THUMBNAIL });
		expect(check()).toEqual(["running/1.webp: must be a still WebP image"]);
	});

	it("reject an exercise with only some of its files", () => {
		save({
			"running/1.webp": MASTER,
			"pull-up/2.webp": MASTER,
			"pull-up/thumb.webp": THUMBNAIL,
		});
		expect(check()).toEqual([
			"pull-up/1.webp: is missing",
			"running/thumb.webp: is missing",
		]);
	});

	it("reject files for an unknown key", () => {
		save({ "runing/1.webp": MASTER, "runing/thumb.webp": THUMBNAIL });
		expect(check()).toEqual(['runing: "runing" is not an exercise']);
	});

	it("reject leftover files", () => {
		save({
			"notes.txt": Buffer.from("notes"),
			"running/1.webp": MASTER,
			"running/3.webp": MASTER,
			"running/thumb.png": THUMBNAIL,
			"running/thumb.webp": THUMBNAIL,
			"running/old/1.webp": MASTER,
		});
		expect(check()).toEqual([
			"notes.txt: is not an illustration file",
			"running/3.webp: is not an illustration file",
			"running/old/1.webp: is not an illustration file",
			"running/thumb.png: is not an illustration file",
		]);
	});

	it("accept the files of a retired exercise", () => {
		const { exercises, problems } = checkCatalog([
			{
				file: "running.json",
				text: JSON.stringify({
					catalogKey: "running",
					name: "Running",
					category: "cardio",
					equipment: null,
					aliases: [],
					loadType: "external",
					trainingTypeOf: null,
					watch: null,
					primaryMuscles: ["cardio"],
					secondaryMuscles: [],
					level: "beginner",
					force: null,
					mechanic: null,
					instructions: [],
					noInstructionsReason: "not-needed",
					unassistedVersion: null,
					retired: true,
				}),
			},
		]);
		expect(problems).toEqual([]);
		save({ "running/1.webp": MASTER, "running/thumb.webp": THUMBNAIL });
		expect(check(exercises)).toEqual([]);
	});
});

describe("the manifest", () => {
	it("holds an address with a fingerprint for every file", () => {
		save({
			"pull-up/1.webp": MASTER,
			"pull-up/2.webp": sample("master-lossless"),
			"pull-up/thumb.webp": THUMBNAIL,
		});
		// The first 16 digits that `sha256sum` prints for each file.
		expect(build()).toEqual({
			"pull-up": {
				slides: [
					"/catalog-images/pull-up/1.webp?v=a6a482a5ce4fc79f",
					"/catalog-images/pull-up/2.webp?v=5dfdc9e42ab2f492",
				],
				thumbnail: "/catalog-images/pull-up/thumb.webp?v=f6a1847d2b1f0602",
			},
		});
	});

	it("gives only a changed file a new address", () => {
		save({ "running/1.webp": MASTER, "running/thumb.webp": THUMBNAIL });
		const before = build().running;
		save({ "running/1.webp": sample("master-lossless") });
		const after = build().running;
		expect(after?.slides).not.toEqual(before?.slides);
		expect(after?.thumbnail).toBe(before?.thumbnail);
	});

	it("gives a training type its parent's illustration until it has its own", () => {
		save({ "running/1.webp": MASTER, "running/thumb.webp": THUMBNAIL });
		const shared = build();
		expect(shared["tempo-run"]).toEqual(shared.running);

		save({ "tempo-run/1.webp": MASTER, "tempo-run/thumb.webp": THUMBNAIL });
		const own = build();
		expect(own["tempo-run"]?.thumbnail).toMatch(
			/^\/catalog-images\/tempo-run\/thumb\.webp\?v=/,
		);
		expect(own.running).toEqual(shared.running);
	});

	it("leaves out exercises without files, and is built without any files", () => {
		expect(build()).toEqual({});
		save({ "running/1.webp": MASTER, "running/thumb.webp": THUMBNAIL });
		expect(Object.keys(build())).toEqual(["running", "tempo-run"]);
	});

	it("isn't built from invalid files, and names every problem", () => {
		save({ "running/1.webp": MASTER, "swimming/1.webp": MASTER });
		expect(build).toThrow(
			[
				"The catalog illustrations in public/catalog-images are not valid:",
				"- running/thumb.webp: is missing",
				'- swimming: "swimming" is not an exercise',
			].join("\n"),
		);
	});
});
