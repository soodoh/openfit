import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { hasFailedWithoutData } from "@/hooks/use-inline-retry";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createTestQueryWrapper } from "@/test/query-client";

describe("hasFailedWithoutData", () => {
	const failure = async () =>
		createJsonErrorResponse("Failed", { status: 500 });
	/** A successful "no workout", which the hook selects to `undefined`. */
	const noWorkout = async () => createJsonSuccessResponse(null);

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("reports a query that has only ever failed, also while it is refetched", async () => {
		const fetchMock = vi.fn(failure);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper();
		const { result } = await renderHook(() => useCurrentSession(), { wrapper });
		await vi.waitFor(() => expect(result.current.isError).toBe(true));
		expect(hasFailedWithoutData(result.current)).toBe(true);

		fetchMock.mockReturnValue(new Promise(() => {}));
		void result.current.refetch();

		await vi.waitFor(() => expect(result.current.isPending).toBe(true));
		expect(hasFailedWithoutData(result.current)).toBe(true);
	});

	it("does not report a query whose successful response is selected to undefined as never loaded", async () => {
		const fetchMock = vi.fn(noWorkout);
		vi.stubGlobal("fetch", fetchMock);
		const { wrapper } = createTestQueryWrapper({
			defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
		});
		const { result } = await renderHook(() => useCurrentSession(), { wrapper });
		await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));

		fetchMock.mockImplementation(failure);
		await result.current.refetch();

		await vi.waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.data).toBeUndefined();
		expect(hasFailedWithoutData(result.current)).toBe(false);
	});
});
