import { describe, expect, it, vi } from "vitest";
import type { useCurrentSession, useRoutines, useUserProfile } from "@/hooks";
import { createRoutine } from "./fixtures";
import { infiniteQueryResult, queryResult } from "./query-result";

type Result =
	| ReturnType<typeof queryResult.loading>
	| ReturnType<typeof infiniteQueryResult.loading>;

const flags = (result: Result) => ({
	status: result.status,
	fetchStatus: result.fetchStatus,
	isPending: result.isPending,
	isLoading: result.isLoading,
	isError: result.isError,
	dataUpdatedAt: result.dataUpdatedAt,
	errorUpdateCount: result.errorUpdateCount,
});

const firstLoad = {
	status: "pending",
	isPending: true,
	isError: false,
	dataUpdatedAt: 0,
	errorUpdateCount: 0,
};
const loading = { ...firstLoad, fetchStatus: "fetching", isLoading: true };
const paused = { ...firstLoad, fetchStatus: "paused", isLoading: false };
const disabled = { ...firstLoad, fetchStatus: "idle", isLoading: false };
const loaded = {
	status: "success",
	fetchStatus: "idle",
	isPending: false,
	isLoading: false,
	isError: false,
	dataUpdatedAt: 1,
	errorUpdateCount: 0,
};
const failed = {
	status: "error",
	fetchStatus: "idle",
	isPending: false,
	isLoading: false,
	isError: true,
	dataUpdatedAt: 0,
	errorUpdateCount: 1,
};
const refetchingFailed = { ...loading, errorUpdateCount: 1 };
const refetchFailed = { ...failed, dataUpdatedAt: 1 };

describe("queryResult", () => {
	it.each([
		["loading", queryResult.loading(), loading, undefined],
		["paused", queryResult.paused(), paused, undefined],
		["disabled", queryResult.disabled(), disabled, undefined],
		["loaded", queryResult.loaded("data"), loaded, "data"],
		["loaded with undefined", queryResult.loaded(undefined), loaded, undefined],
		["failed", queryResult.failed(), failed, undefined],
		[
			"refetching a failure",
			queryResult.refetchingFailed(),
			refetchingFailed,
			undefined,
		],
		[
			"loaded with a failed refetch",
			queryResult.refetchFailed("data"),
			refetchFailed,
			"data",
		],
	])("describes a %s query", (_, result, expected, data) => {
		expect(flags(result)).toEqual(expected);
		expect(result.data).toBe(data);
	});

	it("shows placeholder data as loaded while the first load is under way", () => {
		const result = queryResult.placeholder("data");

		expect(flags(result)).toEqual({
			...loaded,
			fetchStatus: "fetching",
			dataUpdatedAt: 0,
		});
		expect(result.isPlaceholderData).toBe(true);
		expect(result.data).toBe("data");
	});

	it("is enabled unless the query is disabled", () => {
		expect(queryResult.loaded("data").isEnabled).toBe(true);
		expect(queryResult.disabled().isEnabled).toBe(false);
	});

	it("keeps the loaded data's identity", () => {
		const data = [{ id: "a" }];

		expect(queryResult.loaded(data).data).toBe(data);
	});

	it("takes the caller's refetch", () => {
		const refetch = vi.fn();

		expect(queryResult.failed({ refetch }).refetch).toBe(refetch);
	});

	it("resolves a refetch with the same state by default", async () => {
		const result = queryResult.failed();

		await expect(result.refetch()).resolves.toBe(result);
	});
});

describe("infiniteQueryResult", () => {
	const pages = [{ page: ["a"] }];

	it.each([
		["loading", infiniteQueryResult.loading(), loading, undefined],
		["paused", infiniteQueryResult.paused(), paused, undefined],
		["disabled", infiniteQueryResult.disabled(), disabled, undefined],
		["loaded", infiniteQueryResult.loaded(pages), loaded, pages],
		["failed", infiniteQueryResult.failed(), failed, undefined],
		[
			"refetching a failure",
			infiniteQueryResult.refetchingFailed(),
			refetchingFailed,
			undefined,
		],
		[
			"loaded with a failed refetch",
			infiniteQueryResult.refetchFailed(pages),
			refetchFailed,
			pages,
		],
	])("describes a %s list", (_, result, expected, loadedPages) => {
		expect(flags(result)).toEqual(expected);
		expect(result.data?.pages).toBe(loadedPages);
		expect(result.hasNextPage).toBe(false);
		expect(result.isFetchingNextPage).toBe(false);
		expect(result.isFetchNextPageError).toBe(false);
	});

	it.each([
		["loaded", infiniteQueryResult.loaded(pages, { hasNextPage: true })],
		[
			"refetch-failed",
			infiniteQueryResult.refetchFailed(pages, { hasNextPage: true }),
		],
	])("says a %s list has a further page", (_, result) => {
		expect(result.hasNextPage).toBe(true);
	});

	it("takes the caller's refetch and fetchNextPage", () => {
		const refetch = vi.fn();
		const fetchNextPage = vi.fn();

		const result = infiniteQueryResult.loaded(pages, {
			refetch,
			fetchNextPage,
		});

		expect(result.refetch).toBe(refetch);
		expect(result.fetchNextPage).toBe(fetchNextPage);
	});

	it("resolves its functions with the same state by default", async () => {
		const result = infiniteQueryResult.loaded(pages);

		await expect(result.refetch()).resolves.toBe(result);
		await expect(result.fetchNextPage()).resolves.toBe(result);
	});
});

// Typecheck fails on an unused `@ts-expect-error`, so it pins what a typed mock rejects
describe("a mock typed as its hook", () => {
	it("rejects data that the hook's select turns into undefined", () => {
		const mockUseCurrentSession = vi.fn<typeof useCurrentSession>();

		// @ts-expect-error `useCurrentSession` gives undefined for no session, never null
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(null));
		mockUseCurrentSession.mockReturnValue(queryResult.loaded(undefined));
		mockUseCurrentSession.mockReturnValue(queryResult.loading());

		expect(mockUseCurrentSession().isPending).toBe(true);
	});

	it("takes null, not undefined, for a user with no profile", () => {
		const mockUseUserProfile = vi.fn<typeof useUserProfile>();

		// @ts-expect-error `GET /api/user-profile` answers null for no profile
		mockUseUserProfile.mockReturnValue(queryResult.loaded(undefined));
		mockUseUserProfile.mockReturnValue(queryResult.loaded(null));

		expect(mockUseUserProfile().data).toBeNull();
	});

	it("rejects a hand-written partial result", () => {
		const mockUseCurrentSession = vi.fn<typeof useCurrentSession>();

		// @ts-expect-error a component may read any of the missing fields
		mockUseCurrentSession.mockReturnValue({ data: undefined });

		expect(mockUseCurrentSession().data).toBeUndefined();
	});

	it("takes a paged list's results", () => {
		const mockUseRoutines = vi.fn<typeof useRoutines>();
		const page = {
			page: [createRoutine()],
			isDone: false,
			continueCursor: "next",
		};

		mockUseRoutines.mockReturnValue(infiniteQueryResult.loading());
		expect(mockUseRoutines().isPending).toBe(true);

		mockUseRoutines.mockReturnValue(
			infiniteQueryResult.loaded([page], { hasNextPage: true }),
		);
		expect(mockUseRoutines().data?.pages).toEqual([page]);

		// @ts-expect-error a page also says whether it is the last one
		mockUseRoutines.mockReturnValue(infiniteQueryResult.loaded([{ page: [] }]));
	});
});
