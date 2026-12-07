import { Link, useNavigate } from "@tanstack/react-router";
import { AlertCircle, Info, Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Spotter } from "@/components/ui/Spotter";
import { cn } from "@/lib/utils";
import { useLoginFlow } from "./use-login-flow";

// Provider icons (simple SVG paths for common providers)
const PROVIDER_ICONS: Record<string, React.ReactNode> = {
	oidc: (
		<svg
			className="h-5 w-5"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
			<path d="M7 11V7a5 5 0 0 1 10 0v4" />
		</svg>
	),
	google: (
		<svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
			<path
				fill="currentColor"
				d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
			/>
			<path
				fill="currentColor"
				d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
			/>
			<path
				fill="currentColor"
				d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
			/>
			<path
				fill="currentColor"
				d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
			/>
		</svg>
	),
	github: (
		<svg
			className="h-5 w-5"
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
		</svg>
	),
	discord: (
		<svg
			className="h-5 w-5"
			viewBox="0 0 24 24"
			fill="currentColor"
			aria-hidden="true"
		>
			<path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
		</svg>
	),
};
function Notice({
	title,
	children,
	tone = "info",
	role,
	action,
}: {
	title: string;
	children?: ReactNode;
	tone?: "info" | "warning" | "error";
	/** Applies to the message only; recovery stays outside the live region. */
	role?: "alert";
	action?: ReactNode;
}) {
	const Icon = tone === "info" ? Info : AlertCircle;
	return (
		<div
			className={cn(
				"flex flex-col gap-3 rounded-inset px-3 py-3 text-sm",
				tone === "info" && "bg-accent text-accent-foreground",
				tone === "warning" && "bg-warning-bg text-warning-fg",
				tone === "error" && "bg-destructive-bg text-destructive-fg",
			)}
		>
			<div role={role} className="flex items-start gap-2">
				<Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
				<div className="flex flex-col gap-1">
					<p className="font-semibold">{title}</p>
					{children && <p>{children}</p>}
				</div>
			</div>
			{action}
		</div>
	);
}

function AttemptError({ message }: { message?: string }) {
	return (
		<p
			role="alert"
			className="flex items-start gap-2 rounded-inset bg-destructive-bg px-3 py-2 text-sm text-destructive-fg"
		>
			<AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
			{message}
		</p>
	);
}

export const LoginForm = ({ register }: { register?: boolean }): ReactNode => {
	const navigate = useNavigate();
	const { isAuthenticated, isLoading: authLoading } = useAuth();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const id = useId();
	const emailInput = useRef<HTMLInputElement>(null);
	const passwordInput = useRef<HTMLInputElement>(null);
	const submitButton = useRef<HTMLButtonElement>(null);
	const optionsRegion = useRef<HTMLDivElement>(null);
	const retryButton = useRef<HTMLButtonElement>(null);
	const providerButtons = useRef(new Map<string, HTMLButtonElement>());
	const lastProvider = useRef<string | undefined>(undefined);
	const flow = useLoginFlow({
		register,
		onAuthenticated: () => navigate({ to: "/", replace: true }),
	});
	const { providers, canRegisterWithEmail, providerStatus } = flow;
	const status = providerStatus.state === "ready" ? providerStatus.data : null;
	const bootstrap = status?.bootstrapAvailable === true;
	const showEmailForm = !register || canRegisterWithEmail;
	const registrationClosed =
		register && status !== null && !canRegisterWithEmail;
	const hasProviders = providers.length > 0;

	useEffect(() => {
		if (!authLoading && isAuthenticated && !flow.busy) {
			void navigate({ to: "/", replace: true });
		}
	}, [authLoading, isAuthenticated, flow.busy, navigate]);

	const { emailErrors, passwordErrors } = flow;
	// Each rejected validation submit yields new error lists; idle attempts reuse empty ones.
	useEffect(() => {
		if (emailErrors.length > 0) emailInput.current?.focus();
		else if (passwordErrors.length > 0) passwordInput.current?.focus();
	}, [emailErrors, passwordErrors]);

	const { error: attemptError, errorFor } = flow;
	// Disabled actions can drop focus; return it to the action that failed so retry is one press away.
	useEffect(() => {
		if (!attemptError) return;
		const active = document.activeElement;
		if (active && active !== document.body) return;
		if (errorFor === "email") submitButton.current?.focus();
		else if (lastProvider.current)
			providerButtons.current.get(lastProvider.current)?.focus();
	}, [attemptError, errorFor]);

	// After a retry settles, move focus from the options area to what it offered.
	const settledStatus = providerStatus.state;
	useEffect(() => {
		if (
			settledStatus === "loading" ||
			document.activeElement !== optionsRegion.current
		)
			return;
		const firstProvider = providerButtons.current.values().next().value;
		if (settledStatus === "error") retryButton.current?.focus();
		else (firstProvider ?? emailInput.current)?.focus();
	}, [settledStatus]);

	const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		await flow.submitCredentials({ email, password });
	};

	let heading = "Sign in to OpenFit";
	let intro = "Log your training and see your progress.";
	if (register && bootstrap) {
		heading = "Set up OpenFit";
		intro = "Create the first account on this instance.";
	} else if (register) {
		heading = "Create an account";
		intro = registrationClosed
			? "See the available options for this OpenFit instance."
			: "Create an account on this OpenFit instance.";
	}
	const submitLabel = register ? "Create account" : "Sign in";
	const pendingLabel = register ? "Creating account…" : "Signing in…";

	const optionsContent =
		providerStatus.state === "loading" ? (
			<p
				role="status"
				className="flex items-center gap-2 rounded-inset bg-muted px-3 py-3 text-sm text-muted-foreground"
			>
				<Loader2
					aria-hidden="true"
					className="size-4 shrink-0 motion-safe:animate-spin"
				/>
				Checking sign-in options…
			</p>
		) : providerStatus.state === "error" ? (
			<Notice
				tone="error"
				role="alert"
				title={providerStatus.message}
				action={
					<Button
						ref={retryButton}
						type="button"
						variant="outline"
						className="w-full"
						disabled={flow.busy}
						onClick={() => {
							// The Retry button unmounts; keep focus at the options area.
							optionsRegion.current?.focus();
							flow.retryProviders();
						}}
					>
						Retry sign-in options
					</Button>
				}
			>
				{register
					? "We can’t check which account creation options are available right now."
					: "You can still sign in with email and password."}
			</Notice>
		) : null;
	const optionsStatus = (
		<div
			ref={optionsRegion}
			tabIndex={-1}
			className={cn("rounded-inset outline-none", !optionsContent && "hidden")}
		>
			{optionsContent}
		</div>
	);

	return (
		<main
			aria-labelledby={`${id}-heading`}
			className="flex w-full flex-1 justify-center px-4 py-8 sm:px-6 sm:py-12"
		>
			<div className="flex w-full max-w-sm flex-col items-center gap-6">
				<Spotter />
				<header className="flex flex-col gap-1 text-center">
					<h1 id={`${id}-heading`} className="text-tempo-title">
						{heading}
					</h1>
					<p className="text-sm text-muted-foreground">{intro}</p>
				</header>
				<Card className="flex w-full flex-col gap-4 p-4 sm:p-6">
					{register && optionsStatus}
					{bootstrap && (
						<Notice
							title={
								register ? "First account" : "First account setup is available"
							}
						>
							The first user to set up OpenFit becomes its administrator.
						</Notice>
					)}
					{registrationClosed && (
						<Notice tone="warning" title="Email registration is disabled">
							You can’t create an account with email and password on this
							instance.
						</Notice>
					)}
					{showEmailForm && (
						<form
							className="flex flex-col gap-4"
							noValidate
							onSubmit={handleSubmit}
						>
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${id}-email`}>Email</Label>
								<Input
									ref={emailInput}
									id={`${id}-email`}
									name="email"
									type="email"
									autoComplete="email"
									autoCapitalize="none"
									spellCheck={false}
									value={email}
									aria-invalid={emailErrors.length > 0 || undefined}
									aria-describedby={
										emailErrors.length > 0 ? `${id}-email-error` : undefined
									}
									onChange={(event) => setEmail(event.target.value)}
								/>
								<InlineFeedback
									id={`${id}-email-error`}
									message={emailErrors[0]}
									error
								/>
							</div>
							<div className="flex flex-col gap-2">
								<Label htmlFor={`${id}-password`}>Password</Label>
								<Input
									ref={passwordInput}
									id={`${id}-password`}
									name="password"
									type="password"
									autoComplete={register ? "new-password" : "current-password"}
									value={password}
									aria-invalid={passwordErrors.length > 0 || undefined}
									aria-describedby={
										[
											register && `${id}-password-rules`,
											passwordErrors.length > 0 && `${id}-password-error`,
										]
											.filter(Boolean)
											.join(" ") || undefined
									}
									onChange={(event) => setPassword(event.target.value)}
								/>
								{register && (
									<p
										id={`${id}-password-rules`}
										className="text-sm text-muted-foreground"
									>
										8–64 characters with a letter, a number, and a special
										character.
									</p>
								)}
								<InlineFeedback
									id={`${id}-password-error`}
									message={passwordErrors[0]}
									error
								/>
							</div>
							<Button
								ref={submitButton}
								type="submit"
								disabled={flow.busy}
								className="w-full"
							>
								{flow.emailLoading ? pendingLabel : submitLabel}
							</Button>
							{flow.errorFor === "email" && (
								<AttemptError message={flow.error} />
							)}
						</form>
					)}
					{showEmailForm && hasProviders && (
						<div
							aria-hidden="true"
							className="flex items-center gap-3 text-tempo-caption text-muted-foreground"
						>
							<span className="h-px flex-1 bg-border" />
							Or continue with a provider
							<span className="h-px flex-1 bg-border" />
						</div>
					)}
					{hasProviders && (
						<fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
							<legend className="sr-only">Other sign-in options</legend>
							{providers.map((provider) => {
								const icon =
									PROVIDER_ICONS[provider.id] ??
									(provider.type === "oidc" ? (
										PROVIDER_ICONS.oidc
									) : (
										<span
											aria-hidden="true"
											className="flex size-5 items-center justify-center text-xs font-bold"
										>
											{provider.name.charAt(0)}
										</span>
									));
								// Only OIDC advertises its creation policy; never infer one for social providers.
								let hint: string | undefined;
								if (registrationClosed && provider.type === "oidc") {
									hint = provider.allowAccountCreation
										? "This provider can also create accounts."
										: "For existing accounts only.";
								}
								const hintId = `${id}-provider-${provider.id}-hint`;
								return (
									<div key={provider.id} className="flex flex-col gap-1">
										<Button
											ref={(button) => {
												if (button)
													providerButtons.current.set(provider.id, button);
												else providerButtons.current.delete(provider.id);
											}}
											type="button"
											variant="outline"
											className="w-full"
											disabled={flow.busy}
											aria-describedby={hint ? hintId : undefined}
											onClick={async () => {
												lastProvider.current = provider.id;
												await flow.signInWithProvider(provider.id);
											}}
										>
											{flow.oauthLoading === provider.id ? (
												<Loader2
													aria-hidden="true"
													className="motion-safe:animate-spin"
												/>
											) : (
												icon
											)}
											{flow.oauthLoading === provider.id
												? `Contacting ${provider.name}…`
												: `Continue with ${provider.name}`}
										</Button>
										{hint && (
											<p
												id={hintId}
												className="text-center text-tempo-caption text-muted-foreground"
											>
												{hint}
											</p>
										)}
									</div>
								);
							})}
							{flow.errorFor === "provider" && (
								<AttemptError message={flow.error} />
							)}
						</fieldset>
					)}
					{!register && optionsStatus}
				</Card>
				<nav aria-label="Account" className="text-center text-sm">
					{register ? (
						<Link
							to="/signin"
							className="tempo-focus tempo-touch-target inline-flex items-center rounded-control px-2 font-medium text-primary hover:underline"
						>
							Back to sign in
						</Link>
					) : (
						canRegisterWithEmail && (
							<p className="text-muted-foreground">
								{bootstrap ? "Setting up this instance?" : "New to OpenFit?"}{" "}
								<Link
									to="/register"
									className="tempo-focus tempo-touch-target inline-flex items-center rounded-control px-1 font-medium text-primary hover:underline"
								>
									{bootstrap ? "Set up OpenFit" : "Create an account"}
								</Link>
							</p>
						)
					)}
				</nav>
			</div>
		</main>
	);
};
export default LoginForm;
