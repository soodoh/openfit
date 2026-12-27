import { describe, expect, it, vi } from "vitest";
import { infiniteQueryResult, queryResult } from "./query-result";

const flags = (result: ReturnType<typeof queryResult.loading>) => ({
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
		expect({
			status: result.status,
			fetchStatus: result.fetchStatus,
			isPending: result.isPending,
			isLoading: result.isLoading,
			isError: result.isError,
			dataUpdatedAt: result.dataUpdatedAt,
			errorUpdateCount: result.errorUpdateCount,
		}).toEqual(expected);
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
