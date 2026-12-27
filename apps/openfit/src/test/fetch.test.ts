import { afterEach, describe, expect, it, vi } from "vitest";
import { failWith, holdAnswer, stubFetch, succeedWith } from "@/test/fetch";

async function read(path: string) {
	const response = await fetch(path);
	return { status: response.status, body: await response.json() };
}

const ok = (body: unknown) => ({ status: 200, body });
const failed = (status: number) => ({ status, body: { error: "Failed" } });

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("stubFetch", () => {
	it("answers each path from its own queue, whose last answer repeats", async () => {
		const api = stubFetch({ "/api/gyms": succeedWith(["club"]) });
		api.answer("/api/user-profile", succeedWith(1), succeedWith(2));

		expect(await read("/api/user-profile")).toEqual(ok(1));
		expect(await read("/api/gyms")).toEqual(ok(["club"]));
		expect(await read("/api/user-profile")).toEqual(ok(2));
		expect(await read("/api/user-profile")).toEqual(ok(2));
		expect(await read("/api/gyms")).toEqual(ok(["club"]));
	});

	it("replaces the answers of a path midway", async () => {
		const api = stubFetch();
		api.answer("/api/gyms", succeedWith("first"), succeedWith("unused"));
		expect(await read("/api/gyms")).toEqual(ok("first"));

		api.answer("/api/gyms", succeedWith("second"));

		expect(await read("/api/gyms")).toEqual(ok("second"));
		expect(await read("/api/gyms")).toEqual(ok("second"));
	});

	it("answers with a failure, of status 500 unless told otherwise", async () => {
		stubFetch({ "/api/gyms": failWith(), "/api/gyms/club": failWith(404) });

		expect(await read("/api/gyms")).toEqual(failed(500));
		expect(await read("/api/gyms/club")).toEqual(failed(404));
	});

	it("holds requests pending until released, then answers each of them", async () => {
		const held = holdAnswer();
		stubFetch({ "/api/gyms": held });
		let settled = 0;
		const requests = [read("/api/gyms"), read("/api/gyms")].map((request) =>
			request.finally(() => settled++),
		);
		await new Promise((resolve) => setTimeout(resolve));
		expect(settled).toBe(0);

		held.release(succeedWith("late"));

		expect(await Promise.all(requests)).toEqual([ok("late"), ok("late")]);
		expect(await read("/api/gyms")).toEqual(ok("late"));
	});

	it("passes the request URL to the answer", async () => {
		const byCursor = (url: URL) =>
			succeedWith(url.searchParams.get("cursor"))(url);
		stubFetch({ "/api/exercises": byCursor });

		expect(await read("/api/exercises?cursor=second")).toEqual(ok("second"));
		expect(await read("/api/exercises")).toEqual(ok(null));
	});

	it("lists the calls made, per path and in all", async () => {
		const api = stubFetch({
			"/api/exercises": succeedWith([]),
			"/api/gyms": succeedWith([]),
		});
		expect(api.calls()).toEqual([]);

		await read("/api/exercises?cursor=second");
		await read("/api/gyms");
		await read("/api/exercises");

		expect(api.calls("/api/exercises").map((url) => url.search)).toEqual([
			"?cursor=second",
			"",
		]);
		expect(api.calls().map((url) => url.pathname)).toEqual([
			"/api/exercises",
			"/api/gyms",
			"/api/exercises",
		]);
		expect(api.calls("/api/gyms/club")).toEqual([]);
	});

	it("throws, naming the URL, for a request no answer covers", async () => {
		const api = stubFetch({ "/api/gyms": succeedWith([]) });

		await expect(fetch("/api/gyms/club?full=1")).rejects.toThrow(
			"Unexpected request: /api/gyms/club?full=1",
		);
		expect(api.calls("/api/gyms/club")).toHaveLength(1);
	});
});
