// Three throwaway layouts for /signin and /register; no app, API, or real auth.
const layouts = { A: "Email first", B: "Side by side", C: "Choose a method" };
const keys = Object.keys(layouts);
const google = { id: "google", name: "Google", icon: "google" };
const sso = { id: "sso", name: "Training Club SSO", icon: "lock", oidc: true };
const standard = {
	status: "ready",
	emailRegistration: true,
	providers: [google, sso],
};
const scenarios = {
	ready: standard,
	email: { ...standard, providers: [] },
	loading: { status: "loading", providers: [] },
	unavailable: { status: "error", providers: [] },
	closed: { ...standard, emailRegistration: false },
	oidc: {
		...standard,
		emailRegistration: false,
		providers: [google, { ...sso, createsAccounts: true }],
	},
	bootstrap: { ...standard, bootstrap: true },
	rejected: { ...standard, rejection: true },
	"provider-error": { ...standard, providerError: true },
};
const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const choose = (value, allowed, fallback) =>
	allowed.includes(value) ? value : fallback;
let variant = choose(params.get("variant"), keys, "A");
let scenario = choose(params.get("scenario"), Object.keys(scenarios), "ready");
let theme = choose(params.get("theme"), ["light", "dark", "system"], "system");
const registering = location.pathname === "/register";
let methodOpen = false;
let retrying = false;
let recoveryTimer;
let renderId = 0;

const mark = `<div class="brand"><svg aria-hidden="true" viewBox="0 0 48 48" fill="currentColor"><path d="M13 24h22" stroke="currentColor" stroke-width="4"/><rect x="8" y="14" width="10" height="20" rx="4"/><rect x="30" y="14" width="10" height="20" rx="4"/></svg>OpenFit</div>`;
const icons = {
	mail: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`,
	lock: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
	google: `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.93 3.28-4.74 3.28-8.09zM12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23zM5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18a11 11 0 0 0 0 9.86zM12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"/></svg>`,
};
const notice = (title, copy, tone = "", extra = "", attrs = "") =>
	`<div class="notice ${tone}" ${attrs}><strong>${title}</strong><p>${copy}</p>${extra}</div>`;
const intro = (status) =>
	`${mark}<header class="intro"><h1>${registering ? (status.bootstrap ? "Set up OpenFit" : "Create an account") : "Sign in to OpenFit"}</h1><p>${registering ? (status.bootstrap ? "Create the first account on this instance." : status.emailRegistration ? "Create an account on this OpenFit instance." : "See the available options for this OpenFit instance.") : "Log your training and see your progress."}</p></header>`;
const query = () => `?variant=${variant}&scenario=${scenario}&theme=${theme}`;
const footer = (status) =>
	registering
		? `<footer class="footer"><a href="/signin${query()}">Back to sign in</a></footer>`
		: status.emailRegistration
			? `<footer class="footer">${status.bootstrap ? "Setting up this instance?" : "New to OpenFit?"} <a href="/register${query()}">${status.bootstrap ? "Set up OpenFit" : "Create an account"}</a></footer>`
			: "";
const divider = (label) => `<div class="divider">${label}</div>`;
const result = (id) =>
	`<div id="${id}-error" class="notice error" role="alert" hidden></div><p class="copy" id="${id}-result" role="status"></p>`;

function providerButtons(list, choice = false, showPolicy = false) {
	return `<div class="providers ${choice ? "method-list" : ""}">${list
		.map((provider) => {
			const hint =
				showPolicy && provider.oidc
					? provider.createsAccounts
						? "This provider can also create accounts."
						: "For existing accounts only."
					: "";
			const text = `Continue with ${provider.name}`;
			return `<div class="provider-row"><button class="action provider-action" type="button" data-provider="${provider.id}" ${hint ? `aria-describedby="hint-${provider.id}"` : ""}>${icons[provider.icon]}<span>${text}</span>${choice ? '<span aria-hidden="true">→</span>' : ""}</button>${hint ? `<p id="hint-${provider.id}" class="provider-hint">${hint}</p>` : ""}</div>`;
		})
		.join("")}</div>${result("provider")}`;
}

function creds() {
	return `<form id="credentials" class="stack" autocomplete="off" novalidate>
    <div class="field"><label for="email">Email</label><input id="email" type="email" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false"><p id="email-error" class="field-error" hidden></p></div>
    <div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="off" ${registering ? 'aria-describedby="password-hint"' : ""}>${registering ? '<p id="password-hint">8–64 characters with a letter, a number, and a special character.</p>' : ""}<p id="password-error" class="field-error" hidden></p></div>
    <button type="submit" class="action primary" id="submit-email">${registering ? "Create account" : "Sign in"}</button>
    ${result("credentials")}
  </form>`;
}

function stateNotice(status) {
	if (status.status === "loading")
		return `<div class="notice" role="status" tabindex="-1" id="loading-options">Checking sign-in options…</div>`;
	if (status.status === "error")
		return notice(
			"Couldn’t load sign-in options",
			registering
				? "We can’t check which account creation options are available right now."
				: "You can still sign in with email and password.",
			"error",
			'<button type="button" id="retry" class="action">Retry sign-in options</button>',
			'role="group" aria-label="Sign-in options unavailable"',
		);
	if (status.bootstrap)
		return registering
			? notice(
					"First account",
					"The first user to set up OpenFit becomes its administrator.",
				)
			: notice(
					"First account setup is available",
					"The first user to set up OpenFit becomes its administrator.",
				);
	return "";
}

const registrationClosed = () =>
	notice(
		"Email registration is disabled",
		"You can’t create an account with email and password on this instance.",
		"warning",
	);
const group = (title, copy = "") =>
	`<div class="group-title"><h2>${title}</h2>${copy ? `<p class="copy">${copy}</p>` : ""}</div>`;

function render({ email = "", password = "" } = {}) {
	renderId += 1;
	const status = retrying ? scenarios.loading : scenarios[scenario];
	const showEmail = !registering || status.emailRegistration;
	const closed = registering && status.status === "ready" && !showEmail;
	const hasProviders = status.providers.length > 0;
	const banner = stateNotice(status);
	const provider = (choice = false) =>
		providerButtons(status.providers, choice, closed);
	let layout;
	if (variant === "A") {
		layout = `<section class="shell">${intro(status)}<div class="card stack">
      ${status.bootstrap || registering ? banner : ""}${closed ? registrationClosed() : ""}
      ${showEmail ? creds() : ""}
      ${showEmail && hasProviders ? divider("Or continue with a provider") : ""}
      ${hasProviders ? provider() : ""}${!status.bootstrap && !registering ? banner : ""}
    </div>${footer(status)}</section>`;
	} else if (variant === "B") {
		const identity = hasProviders || (showEmail && banner && !status.bootstrap);
		const emailPanel = showEmail || closed || !identity;
		layout = `<section class="shell wide ${identity && emailPanel ? "" : "single"}">${intro(status)}${status.bootstrap ? banner : ""}<div class="split">
      ${identity ? `<section class="card stack identity provider">${group("Use a provider", hasProviders ? "Continue with a configured sign-in option." : "")}${hasProviders ? provider() : banner}</section>` : ""}
      ${emailPanel ? `<section class="card stack">${showEmail ? group("Use email and password") + creds() : closed ? registrationClosed() : banner}</section>` : ""}
    </div>${footer(status)}</section>`;
	} else {
		const chooseEmail = showEmail && hasProviders;
		layout = `<section class="shell choice-shell">${intro(status)}<div class="card stack">
      ${banner}${closed ? registrationClosed() : ""}
      ${hasProviders ? group(showEmail ? "Choose how to continue" : "Provider options") : ""}
      ${chooseEmail ? `<div class="method-list"><button class="action" id="choose-email" aria-expanded="${methodOpen}" aria-controls="email-panel" type="button">${icons.mail}<span class="method">Use email and password</span><span aria-hidden="true">${methodOpen ? "−" : "+"}</span></button></div>` : ""}
      ${showEmail ? `<div id="email-panel"${chooseEmail ? ` class="form-wrap" ${methodOpen ? "" : "hidden"}` : ""}>${creds()}</div>` : ""}
      ${hasProviders ? provider(true) : ""}
    </div>${footer(status)}</section>`;
	}
	$("#study").innerHTML = layout;
	if (showEmail) {
		$("#email").value = email;
		$("#password").value = password;
	}
	$("#layout").value = `${variant} · ${layouts[variant]}`;
	$("#scenario").value = scenario;
	$("#theme").value = theme;
	$("#page").value = registering ? "register" : "signin";
	document.documentElement.dataset.theme = theme;
	document.title = `${registering ? "Register" : "Sign in"} · Tempo Login study`;
}

function updateUrl() {
	history.replaceState(null, "", location.pathname + query());
}
function cycle(delta) {
	const draft = { email: $("#email")?.value, password: $("#password")?.value };
	if (document.activeElement === $("#retry"))
		$(delta > 0 ? "#next" : "#previous").focus();
	variant = keys[(keys.indexOf(variant) + delta + keys.length) % keys.length];
	updateUrl();
	render(draft);
}
$("#previous").onclick = () => cycle(-1);
$("#next").onclick = () => cycle(1);
$("#theme").onchange = (event) => {
	theme = event.target.value;
	document.documentElement.dataset.theme = theme;
	updateUrl();
	const link = $(".footer a");
	if (link) link.search = query();
};
$("#scenario").onchange = (event) => {
	clearTimeout(recoveryTimer);
	retrying = false;
	scenario = event.target.value;
	methodOpen = false;
	updateUrl();
	render();
};
$("#page").onchange = (event) => {
	location.href = `/${event.target.value}${query()}`;
};
window.addEventListener("keydown", (event) => {
	if (
		event.defaultPrevented ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey ||
		event.repeat ||
		event.target.closest?.("input, textarea, select, [contenteditable]")
	)
		return;
	if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
	event.preventDefault();
	cycle(event.key === "ArrowRight" ? 1 : -1);
});

$("#study").addEventListener("click", (event) => {
	if (event.target.closest("#choose-email")) {
		methodOpen = !methodOpen;
		$("#email-panel").hidden = !methodOpen;
		$("#choose-email").setAttribute("aria-expanded", methodOpen);
		$("#choose-email").lastElementChild.textContent = methodOpen ? "−" : "+";
		return;
	}
	if (event.target.closest("#retry")) {
		const draft = {
			email: $("#email")?.value,
			password: $("#password")?.value,
		};
		retrying = true;
		render(draft);
		$("#loading-options").focus();
		recoveryTimer = setTimeout(() => {
			const moveFocus = document.activeElement === $("#loading-options");
			const latest = {
				email: $("#email")?.value,
				password: $("#password")?.value,
			};
			const focusId = document.activeElement?.id;
			retrying = false;
			scenario = "ready";
			updateUrl();
			render(latest);
			if (moveFocus) $("#choose-email, .provider-action")?.focus();
			else if (focusId === "email" || focusId === "password") {
				if (variant === "C") $("#choose-email")?.click();
				document.getElementById(focusId)?.focus();
			}
		}, 650);
		return;
	}
	const providerButton = event.target.closest("[data-provider]");
	if (providerButton) {
		const fixture = scenarios[scenario];
		const provider = fixture.providers.find(
			({ id }) => id === providerButton.dataset.provider,
		);
		void attempt(
			"provider",
			providerButton,
			fixture.providerError
				? `Couldn’t start sign-in with ${provider.name}. Try again or use another sign-in option.`
				: `Demo only: would continue to ${provider.name}. No redirect started.`,
			fixture.providerError,
		);
	}
});

function paintField(name, message) {
	const field = $(`#${name}`);
	const error = $(`#${name}-error`);
	if (message) field.setAttribute("aria-invalid", "true");
	else field.removeAttribute("aria-invalid");
	const descriptions = [
		name === "password" && registering ? "password-hint" : "",
		message ? `${name}-error` : "",
	].filter(Boolean);
	if (descriptions.length)
		field.setAttribute("aria-describedby", descriptions.join(" "));
	else field.removeAttribute("aria-describedby");
	error.textContent = message;
	error.hidden = !message;
}

$("#study").addEventListener("submit", (event) => {
	event.preventDefault();
	const password = $("#password").value;
	const emailError =
		!$("#email").value || $("#email").validity.typeMismatch
			? "Enter a valid email address."
			: "";
	const passwordError = !password
		? "Enter your password."
		: password.length < 8
			? "Use at least 8 characters."
			: password.length > 64
				? "Use at most 64 characters."
				: !/[a-zA-Z]/.test(password)
					? "Include at least one letter."
					: !/[0-9]/.test(password)
						? "Include at least one number."
						: !/[^a-zA-Z0-9]/.test(password)
							? "Include at least one special character."
							: "";
	if ($("#submit-email").disabled) return;
	clearAttemptFeedback();
	paintField("email", emailError);
	paintField("password", passwordError);
	if (emailError || passwordError) {
		$(emailError ? "#email" : "#password").focus();
		return;
	}
	const rejected = !registering && scenarios[scenario].rejection;
	void attempt(
		"credentials",
		$("#submit-email"),
		rejected
			? "Couldn’t sign in with those details. Check your email and password and try again."
			: `Demo only: ${registering ? "account creation" : "sign-in"} would be submitted. No data was sent.`,
		rejected,
	);
});

function clearAttemptFeedback() {
	for (const id of ["credentials", "provider"]) {
		const error = $(`#${id}-error`);
		if (error) {
			error.hidden = true;
			error.textContent = "";
		}
		const result = $(`#${id}-result`);
		if (result) result.textContent = "";
	}
}

async function attempt(kind, button, message, failure) {
	const stamp = renderId;
	clearAttemptFeedback();
	if (kind === "provider" && $("#credentials")) {
		paintField("email", "");
		paintField("password", "");
	}
	const actions = [
		...document.querySelectorAll("#retry, #submit-email, .provider-action"),
	];
	for (const action of actions) action.disabled = true;
	const result = $(`#${kind}-result`);
	result.textContent =
		kind === "provider"
			? "Contacting provider…"
			: registering
				? "Creating account…"
				: "Signing in…";
	await new Promise((resolve) => setTimeout(resolve, 425));
	if (stamp !== renderId) return;
	for (const action of actions) action.disabled = false;
	if (document.activeElement === document.body) button.focus();
	if (failure) {
		result.textContent = "";
		const alert = $(`#${kind}-error`);
		alert.hidden = false;
		alert.textContent = message;
	} else {
		result.textContent = message;
	}
}
render();
