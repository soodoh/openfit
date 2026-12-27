import { createAuthClient } from "better-auth/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
	holdAnswer,
	succeedWith,
} from "@/test/fetch";
import { AuthProvider, useAuth } from "./AuthProvider";

type UseSession =
	typeof import("@/lib/auth-client")["authClient"]["useSession"];

const mockUseSession = vi.fn<UseSession>();

/** What the auth client's `useSession` gives a guest once it has answered. */
const sessionResult = (
	overrides: Partial<ReturnType<UseSession>> = {},
): ReturnType<UseSession> => ({
	data: null,
	error: null,
	isPending: false,
	isRefetching: false,
	refetch: async () => {},
	...overrides,
});

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => mockUseSession(),
		signIn: vi.fn(),
		signUp: vi.fn(),
		signOut: vi.fn(),
	},
}));

function AuthConsumer() {
	const auth = useAuth();

	return (
		<>
			<div data-testid="auth-state">
				{auth.isAuthenticated ? "authenticated" : "anonymous"}-
				{auth.isLoading ? "loading" : "ready"}
				{auth.sessionCheckFailed ? "-check failed" : ""}
				{auth.sessionCheckRetrying ? "-retrying" : ""}
			</div>
			<button type="button" onClick={auth.retrySessionCheck}>
				Retry
			</button>
		</>
	);
}

describe("AuthProvider", () => {
	beforeEach(() => {
		mockUseSession.mockReset();
	});

	it("provides authenticated state when a session is present", async () => {
		const now = new Date();
		mockUseSession.mockReturnValue(
			sessionResult({
				data: {
					session: {
						id: "session-1",
						userId: "user-1",
						token: "token",
						createdAt: now,
						updatedAt: now,
						expiresAt: now,
					},
					user: {
						id: "user-1",
						name: "User",
						email: "user@example.com",
						emailVerified: true,
						createdAt: now,
						updatedAt: now,
					},
				},
			}),
		);

		const screen = await render(
			<AuthProvider>
				<AuthConsumer />
			</AuthProvider>,
		);

		await expect
			.element(screen.getByTestId("auth-state"))
			.toHaveTextContent("authenticated-ready");
		expect(mockUseSession).toHaveBeenCalledTimes(1);
	});

	it("exposes a loading state while the session query is pending", async () => {
		mockUseSession.mockReturnValue(sessionResult({ isPending: true }));

		const screen = await render(
			<AuthProvider>
				<AuthConsumer />
			</AuthProvider>,
		);

		await expect
			.element(screen.getByTestId("auth-state"))
			.toHaveTextContent("anonymous-loading");
	});
});

/** The real auth client over a stubbed `fetch`, so failures look as they do in the app. */
async function renderWithAuthClient(respond: () => Promise<Response>) {
	vi.stubGlobal("fetch", vi.fn(respond));
	const client = createAuthClient({ baseURL: window.location.origin });
	mockUseSession.mockImplementation(client.useSession);
	const screen = await render(
		<AuthProvider>
			<AuthConsumer />
		</AuthProvider>,
	);
	return {
		screen,
		state: screen.getByTestId("auth-state"),
		session: () => client.$store.atoms.session?.get(),
	};
}

const signedInResponse = async () =>
	createJsonSuccessResponse({
		session: { id: "session-1" },
		user: { id: "user-1" },
	});

describe("AuthProvider session check", () => {
	beforeEach(() => {
		mockUseSession.mockReset();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([
		[
			"a server error",
			async () => createJsonErrorResponse("boom", { status: 500 }),
		],
		["a blocked request", async () => Promise.reject(new TypeError("blocked"))],
	])("reports a failed check after %s", async (_, respond) => {
		const { state } = await renderWithAuthClient(respond);

		await expect
			.element(state)
			.toHaveTextContent("anonymous-ready-check failed");
	});

	it.each([
		[
			"a 401",
			async () => createJsonErrorResponse("Unauthorized", { status: 401 }),
		],
		["no session", async () => createJsonSuccessResponse(null)],
	])("reads %s as signed out", async (_, respond) => {
		const { state } = await renderWithAuthClient(respond);

		await expect.element(state).toHaveTextContent("anonymous-ready");
	});

	it("signs the user in when a retry succeeds", async () => {
		let respond = async () => createJsonErrorResponse("boom", { status: 500 });
		const { screen, state } = await renderWithAuthClient(() => respond());
		await expect
			.element(state)
			.toHaveTextContent("anonymous-ready-check failed");

		respond = signedInResponse;
		await screen.getByRole("button", { name: "Retry" }).click();

		await expect.element(state).toHaveTextContent("authenticated-ready");
	});

	it("says a failed check is being made again until it answers", async () => {
		const held = holdAnswer();
		let respond = async () => createJsonErrorResponse("boom", { status: 500 });
		const { screen, state } = await renderWithAuthClient(() => respond());
		await expect
			.element(state)
			.toHaveTextContent("anonymous-ready-check failed");

		respond = () => held(new URL(window.location.origin));
		await screen.getByRole("button", { name: "Retry" }).click();

		await expect.element(state).toHaveTextContent("anonymous-loading-retrying");

		held.release(succeedWith(null));

		await expect.element(state).toHaveTextContent("anonymous-ready");
	});

	it("stays signed in when a later check fails", async () => {
		let respond = signedInResponse;
		const { screen, state, session } = await renderWithAuthClient(() =>
			respond(),
		);
		await expect.element(state).toHaveTextContent("authenticated-ready");

		respond = async () => createJsonErrorResponse("boom", { status: 500 });
		await screen.getByRole("button", { name: "Retry" }).click();

		// Wait for the failure itself: the state reads the same while in flight.
		await vi.waitFor(() => expect(session()?.error?.status).toBe(500));
		await expect.element(state).toHaveTextContent("authenticated-ready");
	});
});
