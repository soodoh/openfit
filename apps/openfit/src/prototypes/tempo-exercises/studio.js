// Three Tempo Exercises layouts on /exercises/, switchable via ?variant=A|B|C.
import {
	categories,
	equipment,
	freshCatalog,
	gyms,
	illustration,
	levels,
	muscles,
} from "./catalog.js";
import { paintHistory, renderHistory } from "./signal.js";

const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
	String(value).replace(
		/[&<>"']/g,
		(c) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				c
			],
	);
const variants = ["A", "B", "C"];
const names = { A: "Gallery", B: "Quick scan", C: "Muscle index" };
const url = new URL(location.href);
const root = document.documentElement;
const system = matchMedia("(prefers-color-scheme: dark)");
const d = $("#dialog");
const params = url.searchParams;
const state = {
	variant: variants.includes(params.get("variant"))
		? params.get("variant")
		: "A",
	persona: params.get("as") === "guest" ? "guest" : "member",
	theme: ["light", "dark"].includes(params.get("theme"))
		? params.get("theme")
		: "system",
	catalog: freshCatalog(),
	search: "",
	filters: {},
};
let modal,
	returnFocus,
	nextId = 1,
	announcementTimeout;
const member = () => state.persona === "member";
const filterDefs = [
	["gym", "Gym", "All gyms", Object.keys(gyms)],
	["gear", "Equipment", "All equipment", equipment],
	["primary", "Muscle", "All muscles", muscles],
	["category", "Category", "All categories", categories],
	["level", "Level", "All levels", levels],
];
const selectedFilters = () =>
	filterDefs.filter(
		([key]) => state.filters[key] && (key !== "gym" || member()),
	);

const glyph = {
	dumbbell:
		'<path d="M6.5 6.5v11m-3-8v5m14-8v11m3-8v5m-14-2.5h11M1.5 12h2m17 0h2"/>',
	dashboard:
		'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
	routines:
		'<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 5h6"/>',
	logs: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
	search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
	sliders:
		'<path d="M4 7h16M4 17h16"/><circle fill="var(--card)" cx="9" cy="7" r="2.5"/><circle fill="var(--card)" cx="15" cy="17" r="2.5"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	close: '<path d="m6 6 12 12M18 6 6 18"/>',
	chevron: '<path d="m9 6 6 6-6 6"/>',
	more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>',
};
const icon = (name) =>
	`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyph[name]}</svg>`;
const thumb = (item, pose = 0) =>
	`<span class="thumb">${illustration(item.art, pose) ?? icon("dumbbell")}</span>`;
const badge = (item) =>
	item.custom ? '<span class="badge">Custom</span>' : "";
const action = (name, label, cls = "", extra = "") =>
	`<button type="button" class="${cls}" data-action="${name}" ${extra}>${label}</button>`;

function savePreview() {
	for (const [key, value] of Object.entries({
		variant: state.variant,
		as: state.persona,
		theme: state.theme,
	}))
		params.set(key, value);
	history.replaceState(null, "", url);
}
function setTheme() {
	root.classList.toggle(
		"is-dark",
		state.theme === "dark" || (state.theme === "system" && system.matches),
	);
	savePreview();
}
function header() {
	const nav = [
		["Dashboard", "dashboard"],
		["Routines", "routines"],
		["Exercises", "dumbbell"],
		["Logs", "logs"],
	]
		.map(
			([name, mark]) =>
				`<span class="nav-item" ${name === "Exercises" ? 'aria-current="page"' : ""}>${icon(mark)}${name}</span>`,
		)
		.join("");
	$("#shell").innerHTML =
		`<div class="shell-inner spread"><span class="brand row">${icon("dumbbell")}OpenFit</span>${member() ? `<nav class="row desktop-nav" aria-label="Primary (sample)">${nav}</nav><span class="account row"><span class="avatar" aria-hidden="true">JD</span><span>Account</span></span>` : '<span class="account">Sign in</span>'}</div>`;
	$("#tabs").hidden = !member();
	$("#tabs").innerHTML = member() ? nav : "";
	$("#intro").innerHTML =
		`<div class="spread"><div><p class="kicker">Movement library</p><h1>Exercises</h1><p class="subtle">Find an exercise for your next workout.</p></div>${member() && state.variant !== "C" ? `<div class="intro-actions">${newButton(state.variant === "A" ? "primary" : "")}</div>` : ""}</div>`;
}
function newButton(style) {
	return action(
		"new",
		`${icon("plus")}<span>New exercise</span>`,
		`with-icon ${style}`,
		'id="create-trigger"',
	);
}
function select(name, label, empty, options, value, attrs = "", error = "") {
	return `<label class="field"><span>${label}</span><select name="${name}" ${attrs}><option value="">${empty}</option>${options.map((item) => `<option${item === value ? " selected" : ""}>${esc(item)}</option>`).join("")}</select>${error}</label>`;
}
function filterFields(filters) {
	return filterDefs
		.filter(([key]) => key !== "gym" || member())
		.map(([key, label, empty, items]) =>
			select(key, label, empty, items, filters[key]),
		)
		.join("");
}
function buildBrowser() {
	$("#browser").innerHTML = `<div class="searchbar row">
    <div class="search-field grow"><label class="sr-only" for="search">Search exercises</label>${icon("search")}<input id="search" type="text" placeholder="Search exercises…" value="${esc(state.search)}" autocomplete="off">${action("clear-search", icon("close"), "ghost icon-only", 'aria-label="Clear search" id="clear-search"')}</div>
    <div class="filter-button-slot">${action("filters", `${icon("sliders")}Filters<span id="filter-count"></span>`, "filters-toggle with-icon", 'id="filter-trigger"')}</div></div>
    <section class="wrap filters-inline" aria-label="Filters">${filterFields(state.filters)}</section>
    <div class="browser-content">
      <aside class="rail" aria-labelledby="filters-heading"><div class="spread"><h2 id="filters-heading">Filters</h2>${action("clear-filters", "Clear", "ghost", 'id="rail-clear"')}</div>${filterFields(state.filters)}</aside>
      <section class="results-area"><div id="muscle-picker"></div><div id="applied" class="wrap applied" aria-label="Applied filters"></div><div id="result-head" class="result-head spread"></div><p id="results-announce" class="sr-only" role="status"></p><div id="results"></div></section>
    </div>`;
	renderResults();
}
function matches() {
	const query = state.search.trim().toLowerCase();
	return state.catalog.filter((item) => {
		if (item.custom && !member()) return false;
		if (!item.name.toLowerCase().includes(query)) return false;
		return selectedFilters().every(([key]) => {
			const value = state.filters[key];
			if (key === "gym") return gyms[value].includes(item.gear || "Bodyweight");
			if (key === "primary") return item.primary.includes(value);
			return (item[key] || (key === "gear" ? "Bodyweight" : "")) === value;
		});
	});
}
function cards(items) {
	return `<div class="grid">${items.map((e) => `<button type="button" id="entry-${e.id}" class="tile" data-action="detail" data-id="${e.id}">${thumb(e)}<span class="tile-copy"><strong class="item-name">${esc(e.name)}</strong><span class="meta">${esc(e.primary.join(", "))} · ${esc(e.gear || "Bodyweight")}</span><span class="meta">${esc(e.category)} · ${esc(e.level)}</span>${badge(e)}</span></button>`).join("")}</div>`;
}
function rows(items, quickHistory) {
	return `<div class="result-list">${items.map((e) => `<div class="result-row"><button type="button" class="entry row" id="entry-${e.id}" data-action="detail" data-id="${e.id}">${thumb(e)}<span class="grow result-copy"><strong class="item-name">${esc(e.name)}</strong><span class="meta">${esc(quickHistory ? `${e.primary[0]} · ` : "")}${esc(e.gear || "Bodyweight")} · ${esc(e.level)}</span>${badge(e)}</span>${!quickHistory || !member() ? icon("chevron") : ""}</button>${quickHistory && member() ? action("history", "History", "history-action ghost", `id="history-${e.id}" data-id="${e.id}" aria-label="History for ${esc(e.name)}"`) : ""}</div>`).join("")}</div>`;
}
function grouped(items) {
	return `<div class="groups">${muscles
		.map((muscle) => {
			const group = items.filter((item) => item.primary[0] === muscle);
			return group.length
				? `<section class="group"><h3 class="group-heading">${muscle}</h3>${rows(group, false)}</section>`
				: "";
		})
		.join("")}</div>`;
}
function renderResults() {
	const active = selectedFilters();
	$("#filter-count").textContent = active.length ? `(${active.length})` : "";
	$("#rail-clear").hidden = !active.length;
	$("#clear-search").hidden = !state.search;
	for (const field of all(".filters-inline select, .rail select"))
		field.value = state.filters[field.name] ?? "";
	$("#applied").hidden = !active.length;
	$("#applied").innerHTML =
		active
			.map(([key, label]) =>
				action(
					"remove-filter",
					`${esc(state.filters[key])} ${icon("close")}`,
					"chip with-icon",
					`id="applied-${key}" data-key="${key}" aria-label="Remove ${label} filter: ${esc(state.filters[key])}"`,
				),
			)
			.join("") +
		(active.length ? action("clear-filters", "Clear filters", "ghost") : "");
	const subset = ["", ...muscles.slice(0, 5)];
	$("#muscle-picker").innerHTML =
		state.variant === "C"
			? `<section class="muscle-picker" aria-label="Browse by primary muscle"><p class="meta">Browse by primary muscle</p><div class="wrap">${subset
					.map((value, i) => {
						const active = (state.filters.primary ?? "") === value;
						return action(
							"muscle",
							`${active ? '<span aria-hidden="true">✓</span> ' : ""}${value || "All muscles"}`,
							`chip ${active ? "selected" : ""}`,
							`id="muscle-${i}" data-value="${value}" aria-pressed="${active}"`,
						);
					})
					.join("")}</div></section>`
			: "";
	const items = matches();
	const count = `${items.length} ${items.length === 1 ? "exercise" : "exercises"}`;
	$("#results-announce").textContent = count;
	$("#result-head").innerHTML =
		`<h2>${count}</h2>${member() && state.variant === "C" ? newButton("") : ""}`;
	if (!items.length) {
		$("#results").innerHTML =
			`<div class="empty">${icon("search")}<strong>No matching exercises</strong><p class="subtle">${state.search.trim() ? `No results for “${esc(state.search.trim())}” with these settings.` : "Try a different filter or clear your selection."}</p><div class="wrap">${state.search ? action("clear-search", "Clear search") : ""}${active.length ? action("clear-filters", "Clear filters") : ""}</div></div>`;
		return;
	}
	$("#results").innerHTML =
		state.variant === "A"
			? cards(items)
			: state.variant === "B"
				? rows(items, true)
				: grouped(items);
}
function render() {
	root.dataset.variant = state.variant;
	$("#variant").textContent = `${state.variant} · ${names[state.variant]}`;
	header();
	buildBrowser();
	savePreview();
}

const closeButton = action(
	"close",
	icon("close"),
	"ghost icon-only",
	'aria-label="Close"',
);
function dialogHead(kicker, title, extra = closeButton) {
	return `<header class="dialog-head row"><div class="grow"><p class="kicker">${kicker}</p><h2 id="dialog-title" tabindex="-1">${esc(title)}</h2></div>${extra}</header>`;
}
function foot(left, right = "") {
	return `<footer class="dialog-foot spread"><div class="wrap">${left}</div><div class="wrap">${right}</div></footer>`;
}
function focusTitle() {
	$("#dialog-title", d)?.focus({ preventScroll: true });
}
function renderModal() {
	d.dataset.mode = modal.kind;
	if (modal.kind === "filters") renderFilterModal();
	if (modal.kind === "detail") renderDetail();
	if (modal.kind === "form") renderForm();
	if (modal.kind === "confirm") renderConfirm();
}
function openModal(next, trigger) {
	if (trigger) returnFocus = trigger.id || "search";
	modal = next;
	renderModal();
	if (!d.open) d.showModal();
	focusTitle();
}
function finishModal(fallback) {
	observer.disconnect();
	modal = undefined;
	d.close();
	(
		document.getElementById(returnFocus) ??
		document.getElementById(fallback ?? "search")
	)?.focus({ preventScroll: true });
}
function renderFilterModal() {
	d.innerHTML = `${dialogHead("Exercise library", "Filters")}<form id="filter-form" class="dialog-body filter-form">${filterFields(modal.filters)}</form>${foot(action("reset-filter-draft", "Clear all", "ghost"), '<button type="submit" class="primary" form="filter-form">Apply filters</button>')}`;
}
function tabButton(current, value) {
	const active = current === value;
	return action(
		"view",
		value === "overview" ? "Overview" : "History",
		"ghost",
		`role="tab" id="tab-${value}" aria-selected="${active}" aria-controls="exercise-view" tabindex="${active ? 0 : -1}" data-view="${value}"`,
	);
}
function overview(item) {
	const facts = [
		["Category", item.category],
		["Equipment", item.gear || "Bodyweight"],
		["Level", item.level],
		["Force", item.force],
		["Mechanic", item.mechanic],
	].filter(([, value]) => value);
	return `<div class="detail-hero"><figure>${thumb(item, modal.pose)}${item.art ? `<figcaption>${action("image", "←", "ghost icon-only", 'id="prior-image" aria-label="Previous image"')}<span class="meta">Image ${modal.pose + 1} of 2</span>${action("image", "→", "ghost icon-only", 'id="next-image" aria-label="Next image"')}</figcaption>` : ""}</figure><dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>
    <section class="section"><div><h3>Primary muscles</h3><p class="subtle">${esc(item.primary.join(", "))}</p></div>${item.secondary.length ? `<div><h3>Secondary muscles</h3><p class="subtle">${esc(item.secondary.join(", "))}</p></div>` : ""}</section>
    <section class="section"><h3>Instructions</h3>${item.steps.length ? `<ol class="instructions">${item.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : '<p class="subtle">No instructions added.</p>'}</section>`;
}
function editDelete() {
	return (
		action(
			"edit",
			"Edit exercise",
			state.variant === "C" ? "ghost" : "",
			'id="edit-exercise"',
		) + action("delete", "Delete", "ghost danger", 'id="delete-exercise"')
	);
}
function renderDetail() {
	observer.disconnect();
	const item = modal.item;
	const owner = member() && item.custom;
	const continuous = member() && state.variant === "C";
	const tabs = member() && !continuous;
	const history = () => renderHistory(item.history);
	const controls = continuous
		? `<div class="dialog-nav" aria-label="Jump to section">${action("jump", "Overview", "ghost", 'data-section="overview"')}${action("jump", "History ↓", "ghost", 'data-section="history"')}</div>`
		: tabs
			? `<div class="dialog-nav" role="tablist" aria-label="Exercise views">${tabButton(modal.view, "overview")}${tabButton(modal.view, "history")}</div>`
			: "";
	const content = continuous
		? `<h3 id="jump-overview" tabindex="-1">Overview</h3>${overview(item)}<h3 id="jump-history" tabindex="-1">History</h3>${history()}`
		: modal.view === "history"
			? history()
			: overview(item);
	const actions = !owner
		? ""
		: state.variant === "C"
			? `<details class="action-menu"><summary class="pick" aria-label="Exercise actions">${icon("more")}</summary><div>${editDelete()}</div></details>`
			: editDelete();
	d.innerHTML = `${dialogHead(item.custom ? "Custom exercise" : "Exercise details", item.name)}${controls}<div class="dialog-body" id="exercise-view" ${tabs ? `role="tabpanel" aria-labelledby="tab-${modal.view}" tabindex="0"` : ""}>${content}</div>${foot(actions, action("close", "Close", "ghost"))}`;
	const plot = $(".plot", d);
	if (plot) observer.observe(plot);
}
const observer = new ResizeObserver((entries) => {
	for (const { target, contentRect } of entries)
		if (modal?.item && target.isConnected)
			paintHistory(target, modal.item.history, Math.floor(contentRect.width));
});

function newDraft() {
	return {
		name: "",
		gear: "",
		primary: [],
		secondary: [],
		category: "",
		level: "Beginner",
		force: "",
		mechanic: "",
		steps: [""],
	};
}
function openForm(item, trigger) {
	const previous = item ? modal : undefined;
	const draft = item
		? {
				...item,
				primary: [...item.primary],
				secondary: [...item.secondary],
				steps: item.steps.length ? [...item.steps] : [""],
			}
		: newDraft();
	openModal(
		{ kind: "form", item, previous, draft, dirty: false, openOptional: false },
		previous ? undefined : trigger,
	);
}
function muscleFields(key, label) {
	return `<fieldset id="${key}-group"><legend>${label}</legend><div class="wrap">${muscles.map((m) => `<label class="pick"><input type="checkbox" name="${key}" value="${m}" ${modal.draft[key].includes(m) ? "checked" : ""}/><span class="check" aria-hidden="true">✓</span>${m}</label>`).join("")}</div>${key === "primary" ? '<span class="field-error" id="primary-error" hidden>Select at least one primary muscle.</span>' : ""}</fieldset>`;
}
function stepRows() {
	return modal.draft.steps
		.map(
			(step, i) =>
				`<div class="row"><textarea id="step-${i}" data-step="${i}" rows="2" aria-label="Instruction step ${i + 1}" placeholder="Step ${i + 1}">${esc(step)}</textarea>${modal.draft.steps.length > 1 ? action("remove-step", icon("close"), "ghost icon-only", `data-index="${i}" aria-label="Remove step ${i + 1}"`) : ""}</div>`,
		)
		.join("");
}
function renderForm() {
	const draft = modal.draft;
	const title = modal.item ? "Edit custom exercise" : "New custom exercise";
	const gear = select(
		"gear",
		"Equipment",
		"None / Bodyweight",
		equipment,
		draft.gear,
	);
	const extras = `<div class="fields">${select("force", "Force", "None", ["Push", "Pull", "Static"], draft.force)}${select("mechanic", "Mechanic", "None", ["Compound", "Isolation"], draft.mechanic)}</div>${muscleFields("secondary", "Secondary muscles")}`;
	const instructions = `<section><div class="spread"><h3 class="group-heading">Instructions <span class="meta">(optional)</span></h3>${action("add-step", `${icon("plus")} Add step`, "ghost with-icon", 'id="add-step"')}</div><div class="instruction-list">${stepRows()}</div></section>`;
	const a = state.variant === "A",
		c = state.variant === "C";
	const essential = `<label class="field"><span>Name (required)</span><input name="name" placeholder="e.g. Landmine press" value="${esc(draft.name)}" aria-required="true" aria-describedby="name-error"><span class="field-error" id="name-error" hidden>Enter a name.</span></label><div class="fields">${select("category", "Category (required)", "Select category", categories, draft.category, 'aria-required="true" aria-describedby="category-error"', '<span class="field-error" id="category-error" hidden>Select a category.</span>')}${select("level", "Level", "Select level", levels, draft.level, 'aria-required="true" aria-describedby="level-error"', '<span class="field-error" id="level-error" hidden>Select a level.</span>')}</div>`;
	d.innerHTML = `${dialogHead("Exercise library", title, "")}<form id="custom-form" class="dialog-body form-stack" novalidate>${essential}
    ${a ? gear + extras + muscleFields("primary", "Primary muscles (required)") + instructions : gear + muscleFields("primary", "Primary muscles (required)") + (c ? `<section class="section"><h3>Additional details</h3>${extras}</section>${instructions}` : `<details class="disclosure" id="optional-details" ${modal.openOptional || modal.item ? "open" : ""}><summary>Optional details and instructions</summary><div class="form-stack">${extras}${instructions}</div></details>`)}
    </form>${foot(action("cancel-form", "Cancel", "ghost"), `<button type="submit" form="custom-form" class="primary">${modal.item ? "Save changes" : "Create exercise"}</button>`)}`;
}
function renderConfirm() {
	d.innerHTML = `${dialogHead("Custom exercise", "Delete exercise?", "")}<div class="dialog-body"><p><strong>${esc(modal.item.name)}</strong> will be removed from your sample library.</p></div>${foot(action("cancel-delete", "Cancel"), action("confirm-delete", "Delete exercise", "danger-solid"))}`;
}
function notify(message) {
	const notice = $("#notice");
	clearTimeout(announcementTimeout);
	notice.hidden = false;
	notice.textContent = message;
	announcementTimeout = setTimeout(() => {
		notice.hidden = true;
	}, 2500);
}
function detailsAgain() {
	const previous = modal.previous;
	if (!previous) return finishModal();
	const control = modal.kind === "form" ? "#edit-exercise" : "#delete-exercise";
	openModal(previous);
	if (state.variant === "C") {
		$(".action-menu summary", d).focus();
	} else {
		$(control, d).focus();
	}
}
function close() {
	if (!modal) return;
	if (modal.kind === "confirm" || modal.kind === "form") return detailsAgain();
	finishModal();
}
function clearFilterResult(trigger) {
	state.filters = {};
	renderResults();
	if (!trigger.isConnected || trigger.hidden) $("#search").focus();
}
function findItem(trigger) {
	return state.catalog.find((e) => e.id === trigger.dataset.id);
}
function changeVariant(delta) {
	const current = variants.indexOf(state.variant);
	state.variant =
		variants[(current + delta + variants.length) % variants.length];
	render();
}

const actions = {
	next: () => changeVariant(1),
	prev: () => changeVariant(-1),
	reset: () => {
		state.search = "";
		state.filters = {};
		state.catalog = freshCatalog();
		$("#settings").open = false;
		render();
		$("#search").focus();
	},
	"clear-search": () => {
		state.search = "";
		$("#search").value = "";
		renderResults();
		$("#search").focus();
	},
	"clear-filters": clearFilterResult,
	"remove-filter": (trigger) => {
		delete state.filters[trigger.dataset.key];
		renderResults();
		($("#applied button") ?? $("#search")).focus();
	},
	muscle: (trigger) => {
		state.filters.primary = trigger.dataset.value;
		renderResults();
		document.getElementById(trigger.id)?.focus();
	},
	filters: (trigger) =>
		openModal({ kind: "filters", filters: { ...state.filters } }, trigger),
	"reset-filter-draft": () => {
		for (const field of all("#filter-form select", d)) field.value = "";
	},
	detail: (trigger) =>
		openModal(
			{ kind: "detail", item: findItem(trigger), view: "overview", pose: 0 },
			trigger,
		),
	history: (trigger) =>
		openModal(
			{ kind: "detail", item: findItem(trigger), view: "history", pose: 0 },
			trigger,
		),
	view: (trigger) => {
		modal.view = trigger.dataset.view;
		renderDetail();
		$(`#tab-${modal.view}`, d).focus();
	},
	jump: (trigger) => {
		const section = $(`#jump-${trigger.dataset.section}`, d);
		section.focus({ preventScroll: true });
		section.scrollIntoView({ block: "start", behavior: "instant" });
	},
	image: (trigger) => {
		const scroll = $("#exercise-view", d).scrollTop;
		modal.pose = 1 - modal.pose;
		renderDetail();
		$("#exercise-view", d).scrollTop = scroll;
		document.getElementById(trigger.id)?.focus({ preventScroll: true });
	},
	new: (trigger) => openForm(undefined, trigger),
	edit: () => openForm(modal.item),
	delete: () =>
		openModal({ kind: "confirm", item: modal.item, previous: modal }),
	"cancel-delete": detailsAgain,
	"confirm-delete": () => {
		state.catalog = state.catalog.filter((e) => e.id !== modal.item.id);
		renderResults();
		finishModal();
		notify("Custom exercise deleted from the sample.");
	},
	"cancel-form": detailsAgain,
	"add-step": () => {
		modal.dirty = true;
		modal.draft.steps.push("");
		$(".instruction-list", d).innerHTML = stepRows();
		$(`#step-${modal.draft.steps.length - 1}`, d).focus();
	},
	"remove-step": (trigger) => {
		const index = Number(trigger.dataset.index);
		modal.dirty = true;
		modal.draft.steps.splice(index, 1);
		$(".instruction-list", d).innerHTML = stepRows();
		$(`#step-${Math.min(index, modal.draft.steps.length - 1)}`, d).focus();
	},
	close,
};

document.addEventListener("click", (event) => {
	const trigger = event.target.closest("button[data-action]");
	if (trigger && !trigger.disabled) actions[trigger.dataset.action]?.(trigger);
	const settings = $("#settings");
	if (settings.open && !event.target.closest("#settings"))
		settings.open = false;
});
d.addEventListener("click", (event) => {
	if (
		event.target !== d ||
		modal.kind === "confirm" ||
		(modal.kind === "form" && modal.dirty)
	)
		return;
	const { left, right, top, bottom } = d.getBoundingClientRect();
	if (
		event.clientX < left ||
		event.clientX > right ||
		event.clientY < top ||
		event.clientY > bottom
	)
		close();
});
d.addEventListener("cancel", (event) => {
	event.preventDefault();
	const menu = $(".action-menu[open]", d);
	if (menu) {
		menu.open = false;
		$("summary", menu).focus();
	} else if (!(modal.kind === "form" && modal.dirty)) close();
});

document.addEventListener("keydown", (event) => {
	if (
		event.defaultPrevented ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey
	)
		return;
	if (event.key === "Escape" && $("#settings").open && !d.open) {
		$("#settings").open = false;
		$("#settings summary").focus();
		return;
	}
	const delta =
		event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
	if (
		!delta ||
		event.target.closest("input, select, textarea, [contenteditable], summary")
	)
		return;
	if (d.open) {
		if (!event.target.closest('[role="tab"]')) return;
		event.preventDefault();
		const next = modal.view === "overview" ? "history" : "overview";
		$(`#tab-${next}`, d).click();
	} else {
		event.preventDefault();
		changeVariant(delta);
	}
});

document.addEventListener("input", (event) => {
	const el = event.target;
	if (el.id === "search") {
		state.search = el.value;
		renderResults();
	} else if (
		el.closest("#custom-form") &&
		el.matches('input[type="text"], input:not([type]), textarea')
	) {
		modal.dirty = true;
		if (el.matches("textarea"))
			modal.draft.steps[Number(el.dataset.step)] = el.value;
		else modal.draft[el.name] = el.value;
	}
});
document.addEventListener("change", (event) => {
	const el = event.target;
	if (el.id === "theme") {
		state.theme = el.value;
		setTheme();
	} else if (el.id === "persona") {
		state.persona = el.value;
		if (!member()) delete state.filters.gym;
		render();
	} else if (el.matches(".filters-inline select, .rail select")) {
		state.filters[el.name] = el.value;
		renderResults();
	} else if (
		el.closest("#custom-form") &&
		el.matches('select, input[type="checkbox"]')
	) {
		modal.dirty = true;
		if (el.matches("select")) modal.draft[el.name] = el.value;
		else {
			const other = el.name === "primary" ? "secondary" : "primary";
			modal.draft[el.name] = all(`input[name="${el.name}"]:checked`, d).map(
				(input) => input.value,
			);
			if (el.checked) {
				$(`input[name="${other}"][value="${el.value}"]`, d).checked = false;
				modal.draft[other] = modal.draft[other].filter((v) => v !== el.value);
			}
		}
	}
});

d.addEventListener("submit", (event) => {
	event.preventDefault();
	if (event.target.id === "filter-form") {
		state.filters = Object.fromEntries(new FormData(event.target));
		renderResults();
		finishModal();
		return;
	}
	const draft = modal.draft;
	let invalid;
	for (const [key, missing] of [
		["name", !draft.name.trim()],
		["category", !draft.category],
		["level", !draft.level],
		["primary", !draft.primary.length],
	]) {
		const field = $(`[name="${key}"]`, d);
		const message = $(`#${key}-error`, d);
		message.hidden = !missing;
		if (key === "primary") {
			const group = $("#primary-group", d);
			if (missing) group.setAttribute("aria-describedby", message.id);
			else group.removeAttribute("aria-describedby");
		} else {
			if (missing) field.setAttribute("aria-invalid", "true");
			else field.removeAttribute("aria-invalid");
		}
		if (missing) invalid ??= field;
	}
	if (invalid) return invalid.focus();
	const item = {
		id: `custom-${nextId++}`,
		art: "",
		history: [],
		custom: true,
		...draft,
		name: draft.name.trim(),
		steps: draft.steps.map((v) => v.trim()).filter(Boolean),
	};
	const editing = Boolean(modal.item);
	if (editing)
		state.catalog = state.catalog.map((e) => (e.id === item.id ? item : e));
	else state.catalog = [item, ...state.catalog];
	renderResults();
	if (editing) {
		modal.previous.item = item;
		detailsAgain();
	} else finishModal();
	notify(
		editing
			? "Custom exercise updated in the sample."
			: "Custom exercise created in the sample.",
	);
});

$("#persona").value = state.persona;
$("#theme").value = state.theme;
system.addEventListener("change", setTheme);
setTheme();
render();
