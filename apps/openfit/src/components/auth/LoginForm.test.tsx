import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { AuthProviderStatus } from "@/lib/auth-provider-status";
import { createAuthState } from "@/test/fixtures";
import { LoginForm } from "./LoginForm";

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	signIn: vi.fn(),
	signUp: vi.fn(),
	provider: vi.fn(),
	getSession: vi.fn(),
	useAuth:
		vi.fn<typeof import("@/components/providers/AuthProvider").useAuth>(),
	fetch: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
	useNavigate: () => mocks.navigate,
}));
vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => mocks.useAuth(),
}));
vi.mock("@/lib/auth-client", () => ({
	signIn: { email: mocks.signIn, social: mocks.provider },
	signUp: { email: mocks.signUp },
	getSession: mocks.getSession,
}));

const openStatus: AuthProviderStatus = {
	emailPassword: { signInEnabled: true, registrationEnabled: true },
	bootstrapAvailable: false,
	providers: [],
};
const google = {
	id: "google",
	name: "Google",
	type: "social" as const,
	requestSignUp: false,
};
const closedStatus: AuthProviderStatus = {
	...openStatus,
	emailPassword: { signInEnabled: true, registrationEnabled: false },
};

function expectInDocumentOrder(elements: Element[]) {
	for (const [index, element] of elements.slice(1).entries()) {
		expect(
			elements[index].compareDocumentPosition(element) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	}
}

describe("login presentation with the real login-flow module", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.stubGlobal("fetch", mocks.fetch);
		mocks.fetch.mockResolvedValue(Response.json(openStatus));
		mocks.useAuth.mockReturnValue(createAuthState());
		mocks.signIn.mockResolvedValue({ error: null });
		mocks.signUp.mockResolvedValue({ error: null });
		mocks.provider.mockResolvedValue({ error: null });
		mocks.getSession.mockResolvedValue({
			data: { session: { id: "session" }, user: { id: "user" } },
		});
	});
	afterEach(() => vi.unstubAllGlobals());

	it("redirects an already authenticated user", async () => {
		mocks.useAuth.mockReturnValue(createAuthState({ isAuthenticated: true }));
		await render(<LoginForm />);
		await vi.waitFor(() =>
			expect(mocks.navigate).toHaveBeenCalledWith({ to: "/", replace: true }),
		);
	});

	it("renders email login and completes through the flow", async () => {
		const screen = await render(<LoginForm />);
		await screen.getByLabelText("Email").fill("person@example.com");
		await screen.getByLabelText("Password").fill("Password1!");
		await userEvent.click(
			screen.getByRole("button", { name: "Sign in", exact: true }),
		);
		await vi.waitFor(() =>
			expect(mocks.navigate).toHaveBeenCalledWith({ to: "/", replace: true }),
		);
		expect(mocks.signIn).toHaveBeenCalledWith({
			email: "person@example.com",
			password: "Password1!",
		});
	});

	it("presents Sign in as one Spotter card with a labeled email form and account link", async () => {
		const screen = await render(<LoginForm />);
		await expect
			.element(screen.getByRole("heading", { level: 1 }))
			.toHaveTextContent("Sign in to OpenFit");
		await expect
			.element(screen.getByText("OpenFit", { exact: true }))
			.toBeVisible();
		await expect
			.element(screen.getByLabelText("Email"))
			.toHaveAttribute("type", "email");
		await expect
			.element(screen.getByLabelText("Password"))
			.toHaveAttribute("type", "password");
		await expect
			.element(screen.getByRole("link", { name: "Create an account" }))
			.toHaveAttribute("href", "/register");
		await expect
			.element(screen.getByText("Or continue with a provider"))
			.not.toBeInTheDocument();
	});

	it("names configured providers in order below the email form", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({
				...openStatus,
				providers: [
					{
						id: "github",
						name: "GitHub",
						type: "social",
						requestSignUp: false,
					},
					{
						id: "company",
						name: "Company",
						type: "oidc",
						requestSignUp: false,
					},
					{
						id: "google",
						name: "Google",
						type: "social",
						requestSignUp: false,
					},
				],
			}),
		);
		const screen = await render(<LoginForm />);
		const providers = screen.getByRole("group", {
			name: "Other sign-in options",
		});
		await expect.element(providers).toBeVisible();
		expectInDocumentOrder(
			["GitHub", "Company", "Google"].map((name) =>
				providers
					.getByRole("button", { name: `Continue with ${name}` })
					.element(),
			),
		);
		expect(providers.getByRole("button").elements()).toHaveLength(3);
		await expect
			.element(screen.getByText("Or continue with a provider"))
			.toBeVisible();
		expectInDocumentOrder([
			screen.getByLabelText("Email").element(),
			providers.element(),
		]);
	});

	it.each([false, true])(
		"explains confirmed First-user bootstrap before the form (register=%s)",
		async (register) => {
			mocks.fetch.mockResolvedValueOnce(
				Response.json({ ...openStatus, bootstrapAvailable: true }),
			);
			const screen = await render(<LoginForm register={register} />);
			const notice = screen.getByText(
				"The first user to set up OpenFit becomes its administrator.",
			);
			await expect.element(notice).toBeVisible();
			expectInDocumentOrder([
				notice.element(),
				screen.getByLabelText("Email").element(),
			]);
			if (register) {
				await expect
					.element(screen.getByRole("heading", { level: 1 }))
					.toHaveTextContent("Set up OpenFit");
				await expect
					.element(screen.getByRole("button", { name: "Create account" }))
					.toBeEnabled();
			} else {
				await expect
					.element(screen.getByRole("link", { name: "Set up OpenFit" }))
					.toHaveAttribute("href", "/register");
				await expect
					.element(screen.getByRole("link", { name: "Create an account" }))
					.not.toBeInTheDocument();
			}
		},
	);

	it("renders registration when the server grants it", async () => {
		const screen = await render(<LoginForm register />);
		await screen.getByLabelText("Email").fill("new@example.com");
		await screen.getByLabelText("Password").fill("Password1!");
		await userEvent.click(
			screen.getByRole("button", { name: "Create account", exact: true }),
		);
		await vi.waitFor(() =>
			expect(mocks.signUp).toHaveBeenCalledWith({
				email: "new@example.com",
				password: "Password1!",
				name: "new",
			}),
		);
	});

	it("distinguishes loading from disabled registration", async () => {
		mocks.fetch.mockReturnValue(new Promise<Response>(() => {}));
		const screen = await render(<LoginForm register />);
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Checking sign-in options…");
		await expect
			.element(screen.getByText("Email registration is disabled"))
			.not.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("button", { name: "Create account", exact: true }),
			)
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByLabelText("Email"))
			.not.toBeInTheDocument();
	});

	it.each([false, true])(
		"keeps email registration closed after discovery failure and offers retry (register=%s)",
		async (register) => {
			mocks.fetch
				.mockResolvedValueOnce(new Response(null, { status: 503 }))
				.mockResolvedValueOnce(Response.json(openStatus));
			const screen = await render(<LoginForm register={register} />);
			await expect
				.element(
					screen.getByText("Could not load sign-in options. Please try again."),
				)
				.toBeInTheDocument();
			await expect
				.element(screen.getByRole("link", { name: "Create an account" }))
				.not.toBeInTheDocument();
			if (register)
				await expect
					.element(screen.getByLabelText("Email"))
					.not.toBeInTheDocument();
			else
				await expect
					.element(screen.getByLabelText("Email"))
					.toBeInTheDocument();
			await userEvent.click(
				screen.getByRole("button", { name: "Retry sign-in options" }),
			);
			if (register)
				await expect
					.element(
						screen.getByRole("button", { name: "Create account", exact: true }),
					)
					.toBeInTheDocument();
			else
				await expect
					.element(screen.getByRole("link", { name: "Create an account" }))
					.toBeInTheDocument();
			expect(mocks.fetch).toHaveBeenCalledTimes(2);
		},
	);

	it.each([
		{},
		{
			...openStatus,
			bootstrapAvailable: true,
			emailPassword: { signInEnabled: true, registrationEnabled: false },
		},
	])(
		"treats invalid provider status as unavailable, not permission (%j)",
		async (payload) => {
			mocks.fetch.mockResolvedValueOnce(Response.json(payload));
			const screen = await render(<LoginForm register />);
			await expect
				.element(screen.getByRole("button", { name: "Retry sign-in options" }))
				.toBeInTheDocument();
			await expect
				.element(
					screen.getByRole("button", { name: "Create account", exact: true }),
				)
				.not.toBeInTheDocument();
		},
	);

	it("shows disabled registration only after valid closed status arrives", async () => {
		mocks.fetch.mockResolvedValueOnce(Response.json(closedStatus));
		const screen = await render(<LoginForm register />);
		await expect
			.element(screen.getByText("Email registration is disabled"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Retry sign-in options" }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("link", { name: "Back to sign in" }))
			.toBeInTheDocument();
	});

	it("explains closed email registration without implying every provider creates accounts", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({
				...closedStatus,
				providers: [
					google,
					{
						id: "club",
						name: "Club SSO",
						type: "oidc",
						allowAccountCreation: true,
						requestSignUp: false,
					},
					{
						id: "staff",
						name: "Staff SSO",
						type: "oidc",
						allowAccountCreation: false,
						requestSignUp: false,
					},
				],
			}),
		);
		const screen = await render(<LoginForm register />);
		await expect
			.element(screen.getByText("Email registration is disabled"))
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Continue with Club SSO" }))
			.toHaveAccessibleDescription("This provider can also create accounts.");
		await expect
			.element(screen.getByRole("button", { name: "Continue with Staff SSO" }))
			.toHaveAccessibleDescription("For existing accounts only.");
		await expect
			.element(screen.getByRole("button", { name: "Continue with Google" }))
			.toHaveAccessibleDescription("");
		await expect
			.element(screen.getByText("Or continue with a provider"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByLabelText("Email"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("link", { name: "Back to sign in" }))
			.toHaveAttribute("href", "/signin");
	});

	it("offers no account link on Sign in when email registration is confirmed closed", async () => {
		mocks.fetch.mockResolvedValueOnce(Response.json(closedStatus));
		const screen = await render(<LoginForm />);
		await expect
			.element(screen.getByRole("button", { name: "Sign in", exact: true }))
			.toBeEnabled();
		await expect
			.element(screen.getByRole("link", { name: "Create an account" }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByText("Email registration is disabled"))
			.not.toBeInTheDocument();
	});

	it("keeps OIDC visible with email registration closed and displays returned OAuth errors", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({
				...closedStatus,
				providers: [
					{
						id: "company",
						name: "Company",
						type: "oidc",
						allowAccountCreation: true,
						requestSignUp: false,
					},
				],
			}),
		);
		mocks.provider.mockResolvedValueOnce({
			error: { message: "OIDC unavailable" },
		});
		const screen = await render(<LoginForm register />);
		await userEvent.click(
			screen.getByRole("button", { name: "Continue with Company" }),
		);
		await expect
			.element(screen.getByRole("alert"))
			.toHaveTextContent("OIDC unavailable");
		await expect
			.element(screen.getByRole("button", { name: "Continue with Company" }))
			.toBeEnabled();
		expect(mocks.provider).toHaveBeenCalledWith({
			provider: "company",
			callbackURL: "/",
		});
	});

	it("keeps a rejected email attempt by its action with the draft intact and retryable", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({ ...openStatus, providers: [google] }),
		);
		mocks.signIn.mockResolvedValueOnce({
			error: { message: "Invalid email or password" },
		});
		const screen = await render(<LoginForm />);
		const email = screen.getByLabelText("Email");
		const password = screen.getByLabelText("Password");
		const submit = screen.getByRole("button", { name: "Sign in", exact: true });
		await email.fill("person@example.com");
		await password.fill("Password1!");
		await userEvent.click(submit);
		const alert = screen.getByRole("alert");
		await expect.element(alert).toHaveTextContent("Invalid email or password");
		expectInDocumentOrder([
			submit.element(),
			alert.element(),
			screen.getByRole("group", { name: "Other sign-in options" }).element(),
		]);
		await expect.element(email).toHaveValue("person@example.com");
		await expect.element(password).toHaveValue("Password1!");
		await expect.element(email).not.toHaveAttribute("aria-invalid");
		await expect.element(submit).toBeEnabled();
		await expect.element(submit).toHaveFocus();
		await userEvent.click(submit);
		await vi.waitFor(() => expect(mocks.signIn).toHaveBeenCalledTimes(2));
	});

	it("shows which attempt is pending without moving the form", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({ ...openStatus, providers: [google] }),
		);
		mocks.signIn.mockReturnValueOnce(new Promise(() => {}));
		const screen = await render(<LoginForm />);
		const provider = screen.getByRole("button", {
			name: "Continue with Google",
		});
		await expect.element(provider).toBeVisible();
		const before = provider.element().getBoundingClientRect();
		await screen.getByLabelText("Email").fill("person@example.com");
		await screen.getByLabelText("Password").fill("Password1!");
		await userEvent.click(
			screen.getByRole("button", { name: "Sign in", exact: true }),
		);
		await expect
			.element(screen.getByRole("button", { name: "Signing in…" }))
			.toBeDisabled();
		await expect.element(provider).toBeDisabled();
		const after = provider.element().getBoundingClientRect();
		expect([after.top, after.height]).toEqual([before.top, before.height]);
	});

	it("shows a pending provider by name and its failure beside the providers", async () => {
		mocks.fetch.mockResolvedValueOnce(
			Response.json({ ...openStatus, providers: [google] }),
		);
		let reject!: (value: unknown) => void;
		mocks.provider.mockReturnValueOnce(
			new Promise((resolve) => {
				reject = resolve;
			}),
		);
		const screen = await render(<LoginForm />);
		await screen.getByLabelText("Email").fill("person@example.com");
		await userEvent.click(
			screen.getByRole("button", { name: "Continue with Google" }),
		);
		const pending = screen.getByRole("button", { name: "Contacting Google…" });
		await expect.element(pending).toBeDisabled();
		await expect
			.element(screen.getByRole("button", { name: "Sign in", exact: true }))
			.toBeDisabled();
		reject({ error: { message: "Google is unavailable" } });
		const providers = screen.getByRole("group", {
			name: "Other sign-in options",
		});
		await expect
			.element(providers.getByRole("alert"))
			.toHaveTextContent("Google is unavailable");
		const retry = screen.getByRole("button", { name: "Continue with Google" });
		await expect.element(retry).toBeEnabled();
		await expect.element(retry).toHaveFocus();
		await expect
			.element(screen.getByLabelText("Email"))
			.toHaveValue("person@example.com");
	});

	it("reports unavailable options below the form and retries with the draft and focus kept", async () => {
		let release!: () => void;
		const pending = new Promise<void>((resolve) => {
			release = resolve;
		});
		mocks.fetch
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockImplementationOnce(async () => {
				await pending;
				return Response.json({ ...openStatus, providers: [google] });
			});
		const screen = await render(<LoginForm />);
		const alert = screen.getByRole("alert");
		await expect.element(alert).toBeVisible();
		await expect
			.element(alert)
			.toMatchTextContent("You can still sign in with email and password.");
		expectInDocumentOrder([
			screen.getByRole("button", { name: "Sign in", exact: true }).element(),
			alert.element(),
		]);
		await screen.getByLabelText("Email").fill("draft@example.com");
		await screen.getByLabelText("Password").fill("Draft1!pass");
		await userEvent.click(
			screen.getByRole("button", { name: "Retry sign-in options" }),
		);
		const status = screen
			.getByRole("status")
			.filter({ hasText: "Checking sign-in options…" });
		await expect.element(status).toBeVisible();
		expect(document.activeElement?.contains(status.element())).toBe(true);
		release();
		await expect
			.element(screen.getByRole("button", { name: "Continue with Google" }))
			.toHaveFocus();
		await expect
			.element(screen.getByLabelText("Email"))
			.toHaveValue("draft@example.com");
		await expect
			.element(screen.getByLabelText("Password"))
			.toHaveValue("Draft1!pass");
	});

	it("associates field errors and focuses the first invalid field, keeping the draft", async () => {
		const screen = await render(<LoginForm />);
		const email = screen.getByLabelText("Email");
		const password = screen.getByLabelText("Password");
		await email.fill("invalid");
		await password.fill("abc");
		await userEvent.click(
			screen.getByRole("button", { name: "Sign in", exact: true }),
		);
		await expect.element(email).toHaveFocus();
		await expect.element(email).toHaveAttribute("aria-invalid", "true");
		await expect.element(email).toHaveAccessibleDescription("Invalid email");
		await expect
			.element(password)
			.toHaveAccessibleDescription("Be at least 8 characters long");
		await expect.element(password).toHaveValue("abc");
		expect(mocks.signIn).not.toHaveBeenCalled();

		await email.fill("person@example.com");
		await userEvent.click(
			screen.getByRole("button", { name: "Sign in", exact: true }),
		);
		await expect.element(password).toHaveFocus();
		await expect.element(email).not.toHaveAttribute("aria-invalid");
		await expect.element(email).toHaveValue("person@example.com");
		expect(mocks.signIn).not.toHaveBeenCalled();
	});

	it("shows the current password rules on Register", async () => {
		const screen = await render(<LoginForm register />);
		await expect
			.element(screen.getByLabelText("Password"))
			.toHaveAccessibleDescription(
				"8–64 characters with a letter, a number, and a special character.",
			);
	});
});
