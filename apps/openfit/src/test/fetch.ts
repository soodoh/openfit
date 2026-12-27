import { vi } from "vitest";

export function createJsonSuccessResponse<T>(
	body: T,
	init?: ResponseInit,
): Response {
	return Response.json(body, init);
}

export function createJsonErrorResponse(
	error: string,
	init?: ResponseInit,
): Response {
	return Response.json(
		{ error },
		{
			status: 400,
			...init,
		},
	);
}

export function mockJsonSuccess<T>(body: T, init?: ResponseInit) {
	return vi.fn(() => Promise.resolve(createJsonSuccessResponse(body, init)));
}

export function mockJsonError(error: string, init?: ResponseInit) {
	return vi.fn(() => Promise.resolve(createJsonErrorResponse(error, init)));
}

/** Answers one request. It gets the URL, for answers that depend on the query. */
export type FetchAnswer = (url: URL) => Response | Promise<Response>;

export function succeedWith(body: unknown): FetchAnswer {
	return () => createJsonSuccessResponse(body);
}

export function failWith(status = 500): FetchAnswer {
	return () => createJsonErrorResponse("Failed", { status });
}

/**
 * An answer that stays pending until `release` says what it is. Leave it
 * unreleased to keep requests pending. One release answers every request that is
 * waiting, and any made later.
 */
export function holdAnswer() {
	const released = Promise.withResolvers<FetchAnswer>();
	const held = async (url: URL) => (await released.promise)(url);
	return Object.assign(held, { release: released.resolve });
}

/**
 * Stubs `fetch` with answers keyed by API path, without the query string. Undo
 * it with `vi.unstubAllGlobals()`.
 */
export function stubFetch(answers: Record<string, FetchAnswer> = {}) {
	const queues = new Map(
		Object.entries(answers).map(([path, answer]) => [path, [answer]]),
	);
	const requests: URL[] = [];

	vi.stubGlobal("fetch", async (input: string) => {
		const url = new URL(input, "http://openfit.test");
		requests.push(url);
		const queue = queues.get(url.pathname) ?? [];
		const answer = queue.length > 1 ? queue.shift() : queue[0];
		if (!answer) throw new Error(`Unexpected request: ${input}`);
		return answer(url);
	});

	return {
		/**
		 * Replaces the answers for a path. They are given in order, and the last
		 * one repeats.
		 */
		answer(path: string, ...next: [FetchAnswer, ...FetchAnswer[]]) {
			queues.set(path, next);
		},
		/** The URLs requested so far, of one path or of all of them. */
		calls: (path?: string) =>
			requests.filter((url) => path === undefined || url.pathname === path),
	};
}
