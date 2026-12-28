// Upgrade smoke test: starts a published image, adds data through the app, swaps
// in the image under test on the same volume and checks what became of the data.

import { randomBytes } from "node:crypto";
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import {
	Deployment,
	ensureSmokeImage,
	SERVICE,
	SMOKE_ORIGIN,
} from "./deployment";

/** The published releases an instance must survive an upgrade from. */
const UPGRADE_FROM_VERSIONS = ["0.10.0", "0.12.57"];
const PUBLISHED_IMAGE = "ghcr.io/soodoh/openfit";

/** A first start migrates and seeds: 0.10.0 took 51 seconds by hand. */
const START_TIMEOUT_MS = 240_000;

const EMAIL = "upgrade@smoke.invalid";
const WORKOUT_NAME = "Upgrade smoke workout";
const EXERCISE_NAME = "Upgrade smoke curl";
// Whole seconds: the database stores no milliseconds.
const STARTED_AT = Date.UTC(2026, 0, 15, 9, 0, 0);
const ENDED_AT = Date.UTC(2026, 0, 15, 10, 0, 0);

/** A 1x1 PNG. */
const UPLOADED_IMAGE = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);

/**
 * Files named like the exercise photos older versions downloaded,
 * `<21-character id>_<index>.jpg`, with stand-in contents.
 */
const OLD_PHOTOS = [0, 1].map((index) => ({
	name: `V1StGXR8_Z5jdHi6B-myT_${index}.jpg`,
	content: `old exercise photo ${index}`,
}));

let image = "";
const deployments: Deployment[] = [];

beforeAll(async () => {
	image = await ensureSmokeImage();
});

afterEach(async ({ task }) => {
	for (const deployment of deployments.splice(0)) {
		if (task.result?.state === "fail") {
			console.error(await deployment.redactedLogs());
		}
		await deployment.down();
	}
});

interface ApiRequest {
	readonly method?: "GET" | "POST" | "PATCH";
	readonly cookie?: string;
	readonly json?: unknown;
	readonly form?: FormData;
}

/** Calls the app as a browser on its origin would, and fails unless it succeeds. */
async function request(
	deployment: Deployment,
	path: string,
	{ method = "GET", cookie, json, form }: ApiRequest = {},
): Promise<Response> {
	const response = await fetch(`${await deployment.baseUrl()}${path}`, {
		method,
		headers: {
			origin: SMOKE_ORIGIN,
			...(cookie ? { cookie } : {}),
			...(json ? { "content-type": "application/json" } : {}),
		},
		body: json ? JSON.stringify(json) : form,
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		throw new Error(
			`${method} ${path} answered ${response.status}: ${await response.text()}`,
		);
	}
	return response;
}

async function requestJson<T>(
	deployment: Deployment,
	path: string,
	options?: ApiRequest,
): Promise<T> {
	return (await request(deployment, path, options)).json() as Promise<T>;
}

/** Signs up or in, and returns the session's `Cookie` header. */
async function authenticate(
	deployment: Deployment,
	action: "sign-up" | "sign-in",
	password: string,
): Promise<string> {
	const response = await request(deployment, `/api/auth/${action}/email`, {
		method: "POST",
		json: { email: EMAIL, password, name: "Upgrade Smoke" },
	});
	const cookies = response.headers
		.getSetCookie()
		.map((header) => header.split(";")[0] ?? "");
	for (const cookie of cookies) {
		deployment.redact(cookie.slice(cookie.indexOf("=") + 1));
	}
	const header = cookies.join("; ");
	expect(header).toContain("session_token=");
	return header;
}

interface Workout {
	name: string;
	startTime: string;
	endTime: string;
	setGroups: {
		sets: {
			id: string;
			exerciseId: string;
			reps: number;
			weight: number;
			completed: boolean;
		}[];
	}[];
}

function setsOf(workout: Workout) {
	return workout.setGroups.flatMap((group) => group.sets);
}

interface AddedData {
	readonly exerciseId: string;
	readonly muscleId: string;
	readonly sessionId: string;
	readonly uploadPath: string;
}

/** Adds, as the first account: a custom exercise, a finished workout of it, and an image. */
async function addData(
	deployment: Deployment,
	cookie: string,
): Promise<AddedData> {
	const firstId = async (path: string) => {
		const [first] = await requestJson<{ id: string }[]>(deployment, path);
		if (!first) {
			throw new Error(`${path} is empty`);
		}
		return first.id;
	};
	const muscleId = await firstId("/api/lookups/muscle-groups");
	const post = <T>(path: string, json: unknown) =>
		requestJson<T>(deployment, path, { method: "POST", cookie, json });
	const patch = (path: string, json: unknown) =>
		request(deployment, path, { method: "PATCH", cookie, json });

	const exercise = await post<{ id: string }>("/api/exercises", {
		name: EXERCISE_NAME,
		level: "beginner",
		categoryId: await firstId("/api/lookups/categories"),
		primaryMuscleIds: [muscleId],
	});

	const session = await post<{ id: string }>("/api/sessions", {
		name: WORKOUT_NAME,
		startTime: STARTED_AT,
	});
	await post("/api/set-groups", {
		sessionId: session.id,
		exerciseId: exercise.id,
		numSets: 1,
	});
	// What that answers differs between releases; the workout reads the same.
	const [set] = setsOf(
		await requestJson<Workout>(deployment, `/api/sessions/${session.id}`, {
			cookie,
		}),
	);
	await patch(`/api/sets/${set?.id}`, {
		reps: 8,
		weight: 42,
		completed: true,
	});
	await patch(`/api/sessions/${session.id}`, { endTime: ENDED_AT });

	// Only an administrator may upload: the first account is one.
	const form = new FormData();
	form.set(
		"file",
		new File([UPLOADED_IMAGE], "upload.png", { type: "image/png" }),
	);
	const upload = await requestJson<{ path: string }>(
		deployment,
		"/api/upload",
		{
			method: "POST",
			cookie,
			form,
		},
	);

	return {
		exerciseId: exercise.id,
		muscleId,
		sessionId: session.id,
		uploadPath: upload.path,
	};
}

async function stageOldPhotos(deployment: Deployment): Promise<void> {
	for (const photo of OLD_PHOTOS) {
		await deployment.exec(
			["sh", "-euc", 'cat > "/data/uploads/$1"', "stage", photo.name],
			photo.content,
		);
	}
}

async function download(deployment: Deployment, path: string): Promise<Buffer> {
	const response = await request(deployment, path);
	return Buffer.from(await response.arrayBuffer());
}

async function runningImage(deployment: Deployment): Promise<string> {
	const result = await deployment.compose([
		"ps",
		"--format",
		"{{.Image}}",
		SERVICE,
	]);
	return result.stdout.trim();
}

describe("upgrade on a kept volume", () => {
	test.each(UPGRADE_FROM_VERSIONS)(
		"from %s keeps the account, workout, custom exercise and files",
		async (version) => {
			const oldImage = `${PUBLISHED_IMAGE}:${version}`;
			const deployment = await Deployment.create({ image: oldImage });
			deployments.push(deployment);
			const password = randomBytes(24).toString("base64url");
			deployment.redact(password);

			await deployment.up();
			await deployment.waitForProbe("/health/ready", START_TIMEOUT_MS);
			expect(await runningImage(deployment)).toBe(oldImage);
			const added = await addData(
				deployment,
				await authenticate(deployment, "sign-up", password),
			);
			await stageOldPhotos(deployment);

			await deployment.switchImage(image);
			await deployment.waitForProbe("/health/ready", START_TIMEOUT_MS);
			expect(await runningImage(deployment)).toBe(image);

			const cookie = await authenticate(deployment, "sign-in", password);

			const workout = await requestJson<Workout>(
				deployment,
				`/api/sessions/${added.sessionId}`,
				{ cookie },
			);
			expect(workout.name).toBe(WORKOUT_NAME);
			expect(new Date(workout.startTime).getTime()).toBe(STARTED_AT);
			expect(new Date(workout.endTime).getTime()).toBe(ENDED_AT);
			expect(setsOf(workout)).toEqual([
				expect.objectContaining({
					exerciseId: added.exerciseId,
					reps: 8,
					weight: 42,
					completed: true,
				}),
			]);

			expect(
				await requestJson(deployment, `/api/exercises/${added.exerciseId}`, {
					cookie,
				}),
			).toMatchObject({
				name: EXERCISE_NAME,
				primaryMuscleIds: [added.muscleId],
			});

			expect(await download(deployment, added.uploadPath)).toEqual(
				UPLOADED_IMAGE,
			);
			for (const photo of OLD_PHOTOS) {
				expect(
					(await download(deployment, `/api/uploads/${photo.name}`)).toString(),
				).toBe(photo.content);
			}
		},
		900_000,
	);
});
