import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	validateStartup: vi.fn(),
	abortStartup: vi.fn(),
}));
vi.mock("@/lib/startup", () => mocks);

import checkStartup from "@/lib/startup-plugin";

type Plugin = (nitroApp: unknown) => void;

describe("startup plugin", () => {
	afterEach(() => vi.resetAllMocks());

	it("lets a valid configuration start", () => {
		(checkStartup as Plugin)({});
		expect(mocks.validateStartup).toHaveBeenCalledOnce();
		expect(mocks.abortStartup).not.toHaveBeenCalled();
	});

	it("aborts startup on an invalid configuration", () => {
		const error = new Error("Invalid OpenFit configuration");
		mocks.validateStartup.mockImplementation(() => {
			throw error;
		});
		(checkStartup as Plugin)({});
		expect(mocks.abortStartup).toHaveBeenCalledWith(error);
	});
});
