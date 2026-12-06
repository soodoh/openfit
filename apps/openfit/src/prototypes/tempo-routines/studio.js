// Throwaway: three layouts on /routines/, same in-memory fixtures and no app APIs.
const $ = (selector, root = document) => root.querySelector(selector);
const panel = $("#panel");
const formPanel = $("#form-panel");
const study = $("#study");
const names = { A: "Cards", B: "Quick start", C: "Day stack" };
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const catalog = [
	"Barbell back squat",
	"Romanian deadlift",
	"Walking lunge",
	"Leg curl",
	"Standing calf raise",
	"Flat dumbbell press",
	"Lat pulldown",
	"Chest-supported row",
	"Overhead press",
];
const esc = (value) =>
	String(value ?? "").replace(
		/[&<>"']/g,
		(c) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				c
			],
	);
let nextId = 0;
const uid = () => `s${++nextId}`;
const set = (reps = 10, kg = 0) => ({ id: uid(), reps, kg });
const group = (name, sets = [set(8, 30), set(10, 25), set(12, 20)]) => ({
	id: uid(),
	name,
	sets,
});
const day = (name, schedule, groups = []) => ({
	id: uid(),
	name,
	schedule,
	groups,
});
const routine = (name, description, updated, days = []) => ({
	id: uid(),
	name,
	description,
	updated,
	days,
});
function samples() {
	return [
		routine(
			"Strength foundations",
			"A four-day rotation for simple, repeatable strength work.",
			"Today",
			[
				day(
					"Upper body · Push + pull",
					[0],
					[group(catalog[5]), group(catalog[6]), group(catalog[7])],
				),
				day(
					"Lower body · Squat focus",
					[1],
					[
						group(catalog[0], [set(5, 80), set(5, 85), set(8, 70)]),
						group(catalog[1], [set(8, 60), set(10, 55), set(10, 50)]),
						group(catalog[2]),
						group("Leg extension + standing calf raise", [
							{ ...set(12, 25), label: "Leg extension" },
							{ ...set(10, 35), label: "Standing calf raise" },
						]),
						group(catalog[3]),
						group(catalog[4]),
					],
				),
				day(
					"Upper body · Shoulders + back",
					[3],
					[group(catalog[8]), group(catalog[7])],
				),
				day(
					"Lower body · Hinge and unilateral work",
					[5],
					[group(catalog[1]), group(catalog[2])],
				),
			],
		),
		routine(
			"Hotel gym essentials",
			"A short session with dumbbells.",
			"2 days ago",
			[day("Full body", [], [group(catalog[5]), group(catalog[2])])],
		),
		routine(
			"Off-season accessories and mobility",
			"A lighter option for a busy week.",
			"1 week ago",
			[
				day("Accessories", [2, 5], [group(catalog[3])]),
				day("Mobility", [], [group(catalog[2])]),
			],
		),
		routine("Next block draft", "", "2 weeks ago"),
	];
}
let routines = samples();
const readVariant = () => {
	const value = new URLSearchParams(location.search)
		.get("variant")
		?.toUpperCase();
	return Object.hasOwn(names, value) ? value : "A";
};
let variant = readVariant();
let currentRoutine = "";
let currentDay = "";
let openMenu = "";
const expanded = new Set();
const ordering = new Set();
let active = "";
let notice = "";
let lastTrigger;
let form;
const scrolls = new Map();
const getRoutine = () => routines.find((r) => r.id === currentRoutine);
const getDay = () => getRoutine()?.days.find((d) => d.id === currentDay);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const schedule = (d) =>
	d.schedule.length
		? d.schedule.map((i) => weekdays[i]).join(" · ")
		: "Unscheduled";
const ref = (action, id = "") => `${action}:${id}`;
const button = (
	label,
	action,
	id = "",
	{ cls = "", title = "", aria = "", disabled = false } = {},
) =>
	`<button type="button" class="${cls}" data-action="${action}" data-id="${id}" data-key="${ref(action, id)}"${title ? ` aria-label="${esc(title)}"` : ""}${aria ? ` ${aria}` : ""}${disabled ? " disabled" : ""}>${esc(label)}</button>`;
const more = (id, label) =>
	button("⋯", "menu", id, {
		cls: "ghost more",
		title: `${label} actions`,
		aria: `aria-expanded="${openMenu === id}"`,
	});
const header = (title, subtitle) =>
	`<div><p class="eyebrow">ROUTINE BUILDER</p><h2 id="panel-title">${esc(title)}</h2><p class="meta">${esc(subtitle)}</p></div>`;
const start = (d, full = false, filled = false) =>
	button(full ? "Start workout" : "Start", "start", d.id, {
		cls: filled ? "primary" : "",
		title: `Start ${d.name}`,
		disabled: Boolean(active),
	});
function announce(message) {
	notice = message;
	$("#feedback").textContent = message;
	const line = $(".notice", panel);
	if (line)
		line.textContent =
			active && variant !== "B"
				? `Workout in progress: ${active}. Resume from Routines.`
				: message;
}
function renderLibrary() {
	const query = $("#search").value.trim().toLowerCase();
	const visible = routines.filter((r) =>
		`${r.name} ${r.description}`.toLowerCase().includes(query),
	);
	$("#count").textContent = plural(visible.length, "routine");
	$("#resume").hidden = !active;
	$("#blocked").hidden = !active;
	$(".variant", study).textContent = `${variant} · ${names[variant]}`;
	if (!visible.length) {
		$("#library").innerHTML =
			`<section class="sheet stack"><h2>${query ? "No routines found" : "No routines yet"}</h2><p class="soft">${query ? "Try another search." : "Create a routine, then add your first workout day."}</p></section>`;
		return;
	}
	const title = (r) => `<h2>${esc(r.name)}</h2>`;
	const desc = (r) =>
		r.description ? `<p class="description">${esc(r.description)}</p>` : "";
	const meta = (r) =>
		`<p class="meta"><span>${plural(r.days.length, "day")}</span><span>· Updated ${esc(r.updated.toLowerCase())}</span></p>`;
	const browse = (r, label, cls = "") =>
		button(label, "open", r.id, { cls, title: `${label}: ${r.name}` });
	const wrappers = { A: "grid", B: "start", C: "index" };
	$("#library").innerHTML = `<div class="library-${wrappers[variant]}">${visible
		.map((r) => {
			if (variant === "A")
				return `<article class="routine"><span class="mark" aria-hidden="true">◇</span>${title(r)}${desc(r)}${meta(r)}<div class="wrap">${browse(r, r.days.length ? "View days" : "Set up routine")}</div></article>`;
			if (variant === "B")
				return `<article class="routine start-card"><header class="spread"><div class="grow">${title(r)}${desc(r)}${meta(r)}</div>${browse(r, r.days.length ? "Build routine" : "Set up routine")}</header>${r.days.map((d, n) => `<div class="launch-row"><div><strong>${n + 1}. ${esc(d.name)}</strong><p class="meta">${esc(schedule(d))}</p></div>${start(d)}</div>`).join("")}${r.days.length ? "" : '<p class="launch-row soft">No workout days yet</p>'}</article>`;
			return `<article class="index-row"><div>${title(r)}${desc(r)}</div>${meta(r)}${browse(r, "Open")}</article>`;
		})
		.join("")}</div>`;
}

function scopedActions(id, buttons) {
	return openMenu === id ? `<div class="wrap actions">${buttons}</div>` : "";
}
function dayRow(d, n, accordion = false) {
	const selected = d.id === currentDay;
	const action = accordion ? "accordion-day" : "select-day";
	const sign = accordion ? (selected ? "⌃" : "⌄") : "›";
	const select = `<button type="button" class="ghost day-row-title" data-action="${action}" data-id="${d.id}" data-key="${ref(action, d.id)}"${accordion ? ` aria-expanded="${selected}"` : ""}><strong>${n + 1}. <span data-day-name>${esc(d.name)}</span> <span aria-hidden="true">${sign}</span></strong><span class="meta" data-day-schedule>${esc(schedule(d))}</span></button>`;
	if (variant === "B") return `<div class="day-row edit-only">${select}</div>`;
	return `<div class="day-row">${select}${start(d)}${more(d.id, d.name)}</div>${scopedActions(d.id, button("Edit day details", "edit-day", d.id) + button("Delete day", "delete-day", d.id, { cls: "destructive-text" }))}`;
}
function overview(r) {
	return `<div class="sheet stack"><h3>Workout days</h3>${variant !== "B" && r.description ? `<p class="soft">${esc(r.description)}</p>` : ""}${r.days.length ? "" : '<p class="soft">No workout days yet. Add a day to get started.</p>'}${r.days.map((d, i) => dayRow(d, i)).join("")}</div>`;
}
function moves(scope, id, index, length, label) {
	return `<div class="row">${button("↑", `up-${scope}`, id, { title: `Move ${label} up`, disabled: index === 0 })}${button("↓", `down-${scope}`, id, { title: `Move ${label} down`, disabled: index === length - 1 })}</div>`;
}
function handle(scope, item, label, length) {
	return button("⠿", `place-${scope}`, item.id, {
		cls: "ghost grip",
		title: `Move ${label}`,
		aria: 'aria-describedby="drag-help"',
		disabled: length < 2,
	});
}
function directGroup(g, i, d) {
	const isExpanded = expanded.has(g.id);
	const label = `${i + 1}. ${g.name} · ${plural(g.sets.length, "set")}${g.sets.some((s) => s.label) ? " · Superset" : ""}`;
	const trash = `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>`;
	const remove = `<button type="button" class="ghost destructive-text trash" data-action="delete-group" data-id="${g.id}" data-key="${ref("delete-group", g.id)}" aria-label="Delete set group: ${esc(g.name)}">${trash}</button>`;
	return `<article class="group" data-drag-item="${g.id}"><div class="group-head">${handle("group", g, g.name, d.groups.length)}${button(`${label} ${isExpanded ? "⌃" : "⌄"}`, "toggle-group", g.id, { cls: "ghost group-toggle", aria: `aria-expanded="${isExpanded}"` })}${remove}</div>${isExpanded ? `<div class="sets" data-sort-scope="${g.id}">${g.sets.map((s, n) => `<div class="set-row direct-set" data-drag-item="${s.id}"><div class="set-move">${handle("set", s, `set ${n + 1} in ${g.name}`, g.sets.length)}<strong class="meta">Set ${n + 1}${s.label ? `<br>${esc(s.label)}` : ""}</strong></div><label>kg<input data-key="kg:${s.id}" data-value="kg" data-set="${s.id}" type="number" min="0" step="0.5" value="${s.kg}"></label><label>Reps<input data-key="reps:${s.id}" data-value="reps" data-set="${s.id}" type="number" min="1" value="${s.reps}"></label><div class="row">${button("−", "delete-set", s.id, { title: `Remove set ${n + 1}`, disabled: g.sets.length < 2 })}</div></div>`).join("")}<div class="set-footer">${button("+ Add set", "add-set", g.id)}</div></div>` : ""}</article>`;
}
function editGroup(g, i, d) {
	if (variant === "B") return directGroup(g, i, d);
	const isExpanded = expanded.has(g.id);
	const reordering = ordering.has(d.id);
	const setOrder = ordering.has(g.id);
	const menu =
		button(
			setOrder ? "Done reordering sets" : "Reorder sets",
			"order-sets",
			g.id,
			{ disabled: g.sets.length < 2 },
		) +
		(variant === "C"
			? button("Move up", "up-group", g.id, { disabled: i === 0 }) +
				button("Move down", "down-group", g.id, {
					disabled: i === d.groups.length - 1,
				})
			: "") +
		button("Delete set group", "delete-group", g.id, {
			cls: "destructive-text",
		});
	return `<article class="group" data-anchor="${g.id}"><div class="group-head">${button(`${i + 1}. ${g.name} · ${plural(g.sets.length, "set")}${g.sets.some((s) => s.label) ? " · Superset" : ""} ${isExpanded && !reordering ? "⌃" : "⌄"}`, "toggle-group", g.id, { cls: "ghost group-toggle", aria: `aria-expanded="${isExpanded && !reordering}"`, disabled: reordering })}${reordering ? moves("group", g.id, i, d.groups.length, g.name) : more(g.id, g.name)}</div>${scopedActions(g.id, menu)}${!reordering && isExpanded ? `<div class="sets">${g.sets.map((s, n) => (setOrder ? `<div class="set-row reps-order"><strong class="meta number">${n + 1}. ${s.label ? `${esc(s.label)} · ` : ""}${s.kg} kg × ${s.reps}</strong>${moves("set", s.id, n, g.sets.length, `set ${n + 1}`)}</div>` : `<div class="set-row"><strong class="meta number">Set ${n + 1}${s.label ? `<br>${esc(s.label)}` : ""}</strong><label>kg<input data-key="kg:${s.id}" data-value="kg" data-set="${s.id}" type="number" min="0" step="0.5" value="${s.kg}"></label><label>Reps<input data-key="reps:${s.id}" data-value="reps" data-set="${s.id}" type="number" min="1" value="${s.reps}"></label><div class="row">${button("−", "delete-set", s.id, { title: `Remove set ${n + 1}`, disabled: g.sets.length < 2 })}</div></div>`)).join("")}<div class="spread set-footer">${setOrder ? button("Done", "order-sets", g.id) : button("+ Add set", "add-set", g.id)}</div></div>` : ""}</article>`;
}
const fieldLabels = {
	"routine-name": "Routine name",
	description: "Routine description",
	"day-name": "Day name",
};
const pencil = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 5 5M5 14 16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L10 19l-6 1z"/></svg>`;
function inlineField(field, value) {
	const description = field === "description";
	const tag = description ? "p" : field === "routine-name" ? "h2" : "h3";
	const label = fieldLabels[field];
	const input = description
		? `<textarea data-inline-input maxlength="160" rows="2">${esc(value)}</textarea>`
		: `<input data-inline-input maxlength="100" enterkeyhint="done" value="${esc(value)}">`;
	return `<div class="inline-field" data-field="${field}"><div class="inline-display"><${tag} data-inline-value${description ? ' class="soft inline-description"' : field === "routine-name" ? ' id="panel-title"' : ""}>${esc(value || "Add a description")}</${tag}><button type="button" data-action="inline-edit" data-key="inline:${field}" class="ghost pencil" aria-label="Edit ${label.toLowerCase()}">${pencil}</button></div><label class="inline-input" hidden><span class="sr-only">${label}</span>${input}</label></div>`;
}
function inlineDayHeader(d) {
	return `<header class="day-context stack"><div class="inline-day-title">${inlineField("day-name", d.name)}${button("Delete day", "delete-day", d.id, { cls: "ghost destructive-text nowrap" })}</div><fieldset class="inline-schedule"><legend>Schedule <span class="soft">(optional)</span></legend><div class="days">${weekdays.map((w, i) => `<label><input type="checkbox" data-weekday="${i}"${d.schedule.includes(i) ? " checked" : ""}>${w}</label>`).join("")}</div></fieldset></header>`;
}
function dayEditor(d, { showHeader = true } = {}) {
	const reordering = ordering.has(d.id);
	const dayHeader = !showHeader
		? ""
		: variant === "B"
			? inlineDayHeader(d)
			: `<header class="stack day-context"><div class="spread"><div class="grow"><p class="eyebrow">${esc(schedule(d))}</p><h3>${esc(d.name)}</h3></div><div class="wrap">${start(d, true, true)}${more(d.id, d.name)}</div></div>${scopedActions(d.id, button("Edit day details", "edit-day", d.id) + button("Delete day", "delete-day", d.id, { cls: "destructive-text" }))}</header>`;
	return `<div class="stack">${dayHeader}<div class="spread"><strong>${plural(d.groups.length, "exercise group")}</strong>${variant === "A" ? button(reordering ? "Done reordering" : "Reorder exercises", "order-groups", d.id, { disabled: d.groups.length < 2 }) : ""}</div>${variant === "B" ? `<p class="meta" id="drag-help">Drag a grip to move it, or tap to choose a position.</p>${button("+ Add exercise", "add-exercise", d.id)}` : ""}${d.groups.length ? "" : '<p class="soft">No exercises yet. Add an exercise to this day.</p>'}<div class="groups" data-sort-scope="${d.id}">${d.groups.map((g, i) => editGroup(g, i, d)).join("")}</div>${variant !== "B" && !reordering ? button("+ Add exercise", "add-exercise", d.id) : ""}</div>`;
}
function renderPanel(focusKey) {
	const r = getRoutine();
	if (!r) return;
	const focused = document.activeElement?.dataset?.key;
	const saved = Object.fromEntries(
		[...panel.querySelectorAll("[data-scroll]")]
			.filter((el) => el.clientHeight)
			.map((el) => [el.dataset.scroll, el.scrollTop]),
	);
	const d = getDay();
	const caption = `${plural(r.days.length, "workout day")} · ${d && variant !== "C" ? `Day ${r.days.indexOf(d) + 1} of ${r.days.length}` : names[variant]}`;
	const quickHeader = variant === "B";
	const routineHead = quickHeader
		? `<div class="inline-routine-title"><p class="eyebrow">ROUTINE BUILDER</p>${inlineField("routine-name", r.name)}</div><div class="inline-routine-description">${inlineField("description", r.description)}</div><div class="builder-tools">${d ? button("‹ All days", "overview", "", { cls: "back-days" }) : ""}${button("Delete routine", "delete-routine", r.id, { cls: "ghost destructive-text nowrap" })}</div>${button("Close", "close", "", { cls: "close-builder" })}`
		: `${header(r.name, caption)}<div class="row">${more(r.id, r.name)}${button("Close", "close")}</div>`;
	const top = `<header class="panel-top"><div class="panel-title-row${quickHeader ? " quick-title" : ""}">${routineHead}</div>${variant !== "B" ? scopedActions(r.id, button("Edit routine details", "edit-routine", r.id) + button("Delete routine", "delete-routine", r.id, { cls: "destructive-text" })) : ""}${variant === "A" ? `<div class="picker-bar"><label class="sr-only" for="day-picker">Choose workout day</label><select id="day-picker" data-key="day-picker"><option value="">Overview · all days</option>${r.days.map((item, i) => `<option value="${item.id}"${item.id === currentDay ? " selected" : ""}>${i + 1}. ${esc(item.name)}</option>`).join("")}</select>${button("+ Add day", "add-day", r.id)}</div>` : ""}</header>`;
	let body;
	if (variant === "A")
		body = `<div class="body-scroll" data-scroll="${d?.id || "overview"}">${d ? dayEditor(d) : overview(r)}</div>`;
	if (variant === "B")
		body = `<div class="builder-grid ${d ? "has-day" : ""}"><div class="body-scroll rail stack" data-scroll="rail"><h3>Workout days</h3><div class="rail-desktop stack">${button("Overview", "overview", "", { cls: "left", aria: `aria-current="${!d}"` })}${r.days.map((item, i) => `<button type="button" class="left" data-action="select-day" data-id="${item.id}" data-key="${ref("select-day", item.id)}" aria-current="${item.id === currentDay}">${i + 1}. <span data-day-name>${esc(item.name)}</span> · <span data-day-schedule>${esc(schedule(item))}</span></button>`).join("")}</div><div class="rail-mobile">${r.days.map((item, i) => dayRow(item, i)).join("")}</div>${r.days.length ? "" : '<p class="soft">No workout days yet.</p>'}${button("+ Add day", "add-day", r.id, { cls: "primary" })}</div><div class="body-scroll workspace" data-scroll="${d?.id || "overview"}">${d ? dayEditor(d) : overview(r)}</div></div>`;
	if (variant === "C")
		body = `<div class="body-scroll stack" data-scroll="accordion"><div class="spread"><h3>Workout days</h3>${button("+ Add day", "add-day", r.id, { cls: "primary" })}</div>${r.description ? `<p class="soft">${esc(r.description)}</p>` : ""}${r.days.length ? "" : '<p class="soft">No workout days yet.</p>'}${r.days.map((item, i) => `<section class="accordion-item" data-selected="${item.id === currentDay}">${dayRow(item, i, true)}${item.id === currentDay ? `<div class="accordion-body">${dayEditor(item, { showHeader: false })}</div>` : ""}</section>`).join("")}</div>`;
	panel.innerHTML = `<div class="frame">${top}${body}<footer class="panel-bottom"><p class="notice" role="status"></p><div id="study-slot"></div></footer></div>`;
	parkStudy();
	for (const el of panel.querySelectorAll("[data-scroll]"))
		el.scrollTop =
			saved[el.dataset.scroll] ?? scrolls.get(el.dataset.scroll) ?? 0;
	const target = focusKey ?? focused;
	if (target)
		[...panel.querySelectorAll(`[data-key="${CSS.escape(target)}"]`)]
			.find((el) => el.getClientRects().length)
			?.focus({ preventScroll: true });
	announce(notice);
}
function findKey(key, root = document) {
	return $(`[data-key="${CSS.escape(key)}"]`, root);
}
function parkStudy() {
	const slot = $("#study-slot", panel);
	if (panel.open && slot) slot.append(study);
	else document.body.append(study);
	study.classList.toggle("inline", panel.open);
}
function remember() {
	for (const el of panel.querySelectorAll("[data-scroll]")) {
		if (el.clientHeight) scrolls.set(el.dataset.scroll, el.scrollTop);
	}
}
function openBuilder(id, trigger) {
	currentRoutine = id;
	currentDay = openMenu = notice = "";
	expanded.clear();
	ordering.clear();
	scrolls.clear();
	lastTrigger = trigger.dataset.key;
	renderPanel();
	panel.showModal();
	parkStudy();
	findKey("close:", panel)?.focus();
}
function selectDay(id) {
	const previous = currentDay;
	remember();
	currentDay = id;
	openMenu = "";
	const mobile = matchMedia("(max-width:699px)").matches;
	const target =
		variant === "A"
			? "day-picker"
			: variant === "B"
				? mobile
					? id
						? ref("overview")
						: ref("select-day", previous)
					: id
						? ref("select-day", id)
						: ref("overview")
				: ref("accordion-day", id || previous);
	renderPanel(target);
	if (variant === "C")
		findKey(target, panel)?.scrollIntoView({ block: "nearest" });
}
function updateDayLabels(d) {
	for (const row of panel.querySelectorAll(
		`[data-action="select-day"][data-id="${d.id}"]`,
	)) {
		$("[data-day-name]", row).textContent = d.name;
		$("[data-day-schedule]", row).textContent = schedule(d);
	}
}
function beginInline(trigger) {
	const field = trigger.closest(".inline-field");
	$(".inline-display", field).hidden = true;
	$(".inline-input", field).hidden = false;
	const input = $("[data-inline-input]", field);
	input.focus();
	if (input.tagName === "INPUT") input.select();
}
let pointerDown = false;
let settleField;
document.addEventListener(
	"pointerdown",
	() => {
		pointerDown = true;
	},
	true,
);
function releaseField() {
	pointerDown = false;
	// Finish the visual swap after the click that took focus away from the input.
	if (settleField) setTimeout(settleField, 0);
	settleField = undefined;
}
document.addEventListener("pointerup", releaseField, true);
document.addEventListener("pointercancel", releaseField, true);
function finishInline(input, { save = true, restoreFocus = false } = {}) {
	const field = input.closest(".inline-field");
	const label = $(".inline-input", field);
	if (label.hidden || field.dataset.closing) return;
	field.dataset.closing = "true";
	const kind = field.dataset.field;
	const key = kind === "description" ? "description" : "name";
	const item = kind === "day-name" ? getDay() : getRoutine();
	const proposed = input.value.trim();
	const invalid = save && key === "name" && !proposed;
	const changed = save && !invalid && proposed !== item[key];
	if (changed) {
		item[key] = proposed;
		getRoutine().updated = "Today";
	}
	const repaint = () => {
		if (changed) renderLibrary();
		if (!field.isConnected) return;
		if (kind === "day-name") updateDayLabels(item);
		input.value = item[key];
		$("[data-inline-value]", field).textContent =
			item[key] || "Add a description";
		$(".inline-display", field).hidden = false;
		label.hidden = true;
		delete field.dataset.closing;
		if (restoreFocus)
			$("[data-action=inline-edit]", field).focus({ preventScroll: true });
		if (changed) announce(`${fieldLabels[kind]} updated.`);
		else if (invalid) announce("Name unchanged. Enter a name to rename it.");
	};
	if (pointerDown && !restoreFocus) settleField = repaint;
	else repaint();
}
panel.addEventListener("focusout", (event) => {
	if (event.target.matches("[data-inline-input]")) finishInline(event.target);
});
panel.addEventListener("keydown", (event) => {
	const input = event.target;
	if (!input.matches("[data-inline-input]") || event.isComposing) return;
	const cancelEdit = event.key === "Escape";
	const confirm =
		event.key === "Enter" &&
		(input.tagName === "INPUT" || event.metaKey || event.ctrlKey);
	if (!cancelEdit && !confirm) return;
	event.preventDefault();
	finishInline(input, { save: !cancelEdit, restoreFocus: true });
});
function doStart(id) {
	if (active) return;
	const d = routines.flatMap((r) => r.days).find((d) => d.id === id);
	if (!d) return;
	active = d.name;
	renderLibrary();
	if (panel.open) {
		renderPanel(ref("close"));
	}
	announce(`Started ${active} in the prototype.`);
	if (!panel.open) $(".resume button").focus();
}
function showForm(action, item, d, trigger) {
	const isDelete = action.startsWith("delete-");
	const type = action.split("-").at(-1);
	const label = {
		day: "day",
		routine: "routine",
		group: "set group",
		set: "set",
		exercise: "exercise",
	}[type];
	const title = `${isDelete ? "Delete" : action.startsWith("edit-") ? "Edit" : type === "routine" ? "New" : "Add"} ${label}`;
	const detail = type === "set" ? "this set" : `“${item?.name || ""}”`;
	let fields = isDelete
		? `<p>Delete ${esc(detail)}${type === "day" || type === "routine" ? " and its contents" : ""} from this sample?</p>`
		: `<label>${type === "day" ? "Day name" : "Routine name"}<input required name="name" maxlength="100" value="${esc(item?.name)}"></label>`;
	if (!isDelete && type === "routine")
		fields += `<label>Description<input name="description" maxlength="160" value="${esc(item?.description)}"></label>`;
	if (!isDelete && type === "day")
		fields += `<p class="meta">Schedule (optional)</p><div class="days">${weekdays.map((w, i) => `<label><input type="checkbox" name="schedule" value="${i}"${item?.schedule.includes(i) ? " checked" : ""}>${w}</label>`).join("")}</div>`;
	if (type === "exercise")
		fields = `<label>Exercise<select name="exercise">${catalog.map((e) => `<option>${esc(e)}</option>`).join("")}</select></label><label>Sets<input type="number" name="sets" min="1" max="12" value="3" required></label>`;
	form = { action, item, d, trigger, restoreKey: trigger?.dataset.key };
	formPanel.innerHTML = `<form class="form-body stack"><h2 id="form-title">${title}</h2>${fields}<div class="spread"><button type="button" data-action="cancel" ${isDelete ? "autofocus" : ""}>Cancel</button><button class="${isDelete ? "danger" : "primary"}" type="submit">${isDelete ? title : type === "exercise" ? "Add exercise" : "Save"}</button></div></form>`;
	formPanel.showModal();
}
function closeForm(restore = true) {
	const key = form?.restoreKey;
	form = null;
	formPanel.close();
	if (restore && key) findKey(key)?.focus({ preventScroll: true });
}
function finishForm(event) {
	event.preventDefault();
	if (!form) return;
	const { action, item, d, restoreKey } = form;
	const data = new FormData(event.target);
	if (action.startsWith("place-")) {
		closeForm(false);
		applyPlacement(item, Number(data.get("position")), restoreKey);
		return;
	}
	const name = data.get("name")?.trim();
	if (data.has("name") && !name) return;
	const r = getRoutine();
	remember();
	closeForm(false);
	let focusKey = restoreKey;
	if (action === "new-routine")
		routines.unshift(routine(name, data.get("description"), "Today"));
	if (action === "edit-routine")
		Object.assign(item, {
			name,
			description: data.get("description"),
			updated: "Today",
		});
	if (action === "delete-routine") {
		routines = routines.filter((r) => r !== item);
		panel.close();
	}
	if (action === "add-day" || action === "edit-day") {
		const days = data.getAll("schedule").map(Number);
		if (action === "add-day") {
			const added = day(name, days);
			r.days.push(added);
			currentDay = added.id;
			focusKey =
				variant === "A"
					? "day-picker"
					: variant === "B" && matchMedia("(max-width:699px)").matches
						? ref("overview")
						: ref(variant === "C" ? "accordion-day" : "select-day", added.id);
		} else {
			Object.assign(item, { name, schedule: days });
			focusKey = ref("menu", item.id);
		}
	}
	if (action === "delete-day") {
		r.days = r.days.filter((day) => day !== item);
		if (currentDay === item.id) currentDay = "";
		focusKey = ref("add-day", r.id);
	}
	if (action === "add-exercise")
		d.groups.push(
			group(
				data.get("exercise"),
				Array.from({ length: Number(data.get("sets")) }, () => set()),
			),
		);
	if (action === "delete-group") {
		const index = d.groups.indexOf(item);
		d.groups.splice(index, 1);
		const neighbor = d.groups[Math.min(index, d.groups.length - 1)];
		focusKey = neighbor
			? ref("toggle-group", neighbor.id)
			: ref("add-exercise", d.id);
	}
	if (action === "delete-set") {
		const g = d.groups.find((group) => group.sets.includes(item));
		const index = g.sets.indexOf(item);
		g.sets.splice(index, 1);
		focusKey = ref("kg", g.sets[Math.min(index, g.sets.length - 1)].id);
	}
	if (action === "edit-routine") focusKey = ref("menu", r.id);
	openMenu = "";
	renderLibrary();
	if (panel.open) {
		renderPanel(focusKey);
		if (action === "add-day")
			findKey(focusKey, panel)?.scrollIntoView({ block: "nearest" });
		if (action === "add-exercise") {
			const newGroup = d.groups.at(-1);
			const added = findKey(ref("toggle-group", newGroup.id), panel);
			added?.focus({ preventScroll: true });
			added?.scrollIntoView({ block: "nearest" });
		}
	} else if (action === "new-routine") {
		findKey(ref("open", routines[0].id))?.focus();
	}
	announce(
		action.startsWith("delete-")
			? "Removed from the sample."
			: "Updated the sample.",
	);
}

function writeVariant(next) {
	if (!Object.hasOwn(names, next) || drag?.moving) return;
	const control = study.contains(document.activeElement)
		? document.activeElement
		: null;
	remember();
	variant = next;
	openMenu = "";
	ordering.clear();
	const url = new URL(location.href);
	url.searchParams.set("variant", next);
	history.replaceState(null, "", url);
	renderLibrary();
	if (panel.open) {
		renderPanel();
		(control || findKey(ref("close"), panel))?.focus({ preventScroll: true });
	}
}
function cycle(step) {
	const variants = Object.keys(names);
	writeVariant(
		variants[
			(variants.indexOf(variant) + step + variants.length) % variants.length
		],
	);
}
function placeContext(handle) {
	const { action, id } = handle.dataset;
	const d = getDay();
	if (!d) return;
	const list =
		action === "place-group"
			? d.groups
			: d.groups.find((g) => g.sets.some((s) => s.id === id))?.sets;
	const from = list?.findIndex((item) => item.id === id);
	if (from === undefined || from < 0) return;
	return { id, list, from };
}
function applyPlacement(context, to, key) {
	const { list, from } = context;
	if (to !== from && Number.isInteger(to) && to >= 0 && to < list.length) {
		list.splice(to, 0, list.splice(from, 1)[0]);
		announce(`Moved to position ${to + 1} of ${list.length}.`);
	}
	renderPanel(key);
	findKey(key, panel)?.scrollIntoView({ block: "nearest" });
}
function choosePosition(trigger) {
	const context = placeContext(trigger);
	if (!context) return;
	const title = trigger.getAttribute("aria-label");
	form = {
		action: trigger.dataset.action,
		item: context,
		restoreKey: trigger.dataset.key,
	};
	formPanel.innerHTML = `<form class="form-body stack"><h2 id="form-title">${esc(title)}</h2><label>New position<select name="position">${context.list.map((item, i) => `<option value="${i}"${i === context.from ? " selected" : ""}>${i + 1}${item.name ? ` · ${esc(item.name)}` : ` · ${item.kg} kg × ${item.reps}`}${i === context.from ? " (current)" : ""}</option>`).join("")}</select></label><div class="spread"><button type="button" data-action="cancel">Cancel</button><button type="submit" class="primary">Move</button></div></form>`;
	formPanel.showModal();
}
let drag;
let suppressClickUntil = 0;
function lift(state) {
	const { row, scope, trigger } = state;
	const bounds = row.getBoundingClientRect();
	const proxy = document.createElement("div");
	const placeholder = document.createElement("div");
	proxy.className = "drag-preview";
	proxy.inert = true;
	proxy.setAttribute("aria-hidden", "true");
	proxy.style.width = `${bounds.width}px`;
	proxy.style.left = `${bounds.left}px`;
	// An expanded group lifts as its header, so it can't obscure the entire day.
	const contents = row.cloneNode(true);
	if (trigger.dataset.action === "place-group") $(".sets", contents)?.remove();
	proxy.append(contents);
	panel.append(proxy);
	const height = proxy.getBoundingClientRect().height;
	state.offset = Math.min(state.origin - bounds.top, height / 2);
	placeholder.className = "drag-placeholder";
	placeholder.setAttribute("aria-hidden", "true");
	placeholder.style.height = `${height}px`;
	state.proxy = proxy;
	state.placeholder = placeholder;
	state.peers = state.rows.filter((item) => item !== row);
	state.tail = state.rows.at(-1).nextElementSibling;
	state.animations = new Map();
	state.to = state.from;
	state.moving = true;
	scope.insertBefore(placeholder, row);
	row.dataset.dragging = "true";
	updateDrag();
}
function previewOrder(state, next) {
	const { peers, animations, scope, placeholder, tail } = state;
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const before = reduced
		? []
		: peers.map((row) => row.getBoundingClientRect().top);
	for (const animation of animations.values()) animation.cancel();
	animations.clear();
	scope.insertBefore(placeholder, peers[next] ?? tail);
	state.to = next;
	if (!reduced) {
		const after = peers.map((row) => row.getBoundingClientRect().top);
		peers.forEach((row, i) => {
			const delta = before[i] - after[i];
			if (delta)
				animations.set(
					row,
					row.animate(
						[{ transform: `translateY(${delta}px)` }, { transform: "none" }],
						{ duration: 165, easing: "cubic-bezier(.2,.75,.25,1)" },
					),
				);
		});
	}
}
function updateDrag() {
	if (!drag?.moving) return;
	const { scroller, y, scope, peers, offset, proxy } = drag;
	const bounds = scroller.getBoundingClientRect();
	if (y < bounds.top + 32) scroller.scrollTop -= 9;
	else if (y > bounds.bottom - 32) scroller.scrollTop += 9;
	const pos = Math.max(bounds.top + 1, Math.min(y, bounds.bottom - 1));
	proxy.style.transform = `translateY(${pos - offset}px)`;
	// Read layout positions, not animated positions, to keep the drop target stable.
	const top = scope.getBoundingClientRect().top + scope.clientTop;
	const next = peers.findIndex(
		(row) => pos < top + row.offsetTop + row.offsetHeight / 2,
	);
	const target = next < 0 ? peers.length : next;
	if (target !== drag.to) previewOrder(drag, target);
	drag.frame = requestAnimationFrame(updateDrag);
}
panel.addEventListener("pointerdown", (event) => {
	const trigger = event.target.closest(".grip");
	if (
		drag ||
		!trigger ||
		trigger.disabled ||
		!event.isPrimary ||
		event.button !== 0
	)
		return;
	const context = placeContext(trigger);
	if (!context) return;
	suppressClickUntil = 0;
	const row = trigger.closest("[data-drag-item]");
	const scope = row.parentElement;
	drag = {
		...context,
		trigger,
		row,
		scope,
		rows: [...scope.querySelectorAll(":scope > [data-drag-item]")],
		scroller: row.closest("[data-scroll]"),
		y: event.clientY,
		origin: event.clientY,
		pointer: event.pointerId,
	};
	trigger.setPointerCapture(event.pointerId);
});
panel.addEventListener("pointermove", (event) => {
	if (!drag || drag.pointer !== event.pointerId) return;
	drag.y = event.clientY;
	if (!drag.moving && Math.abs(drag.y - drag.origin) > 6) lift(drag);
});
function endDrag(event) {
	if (
		!drag ||
		(event.pointerId !== undefined && drag.pointer !== event.pointerId)
	)
		return;
	const state = drag;
	drag = null;
	if (!state.moving) return;
	cancelAnimationFrame(state.frame);
	for (const animation of state.animations.values()) animation.cancel();
	state.proxy.remove();
	state.placeholder.remove();
	delete state.row.dataset.dragging;
	suppressClickUntil = performance.now() + 300;
	if (event.type === "pointerup" && state.to !== state.from)
		applyPlacement(state, state.to, state.trigger.dataset.key);
}
panel.addEventListener("pointerup", endDrag);
panel.addEventListener("pointercancel", endDrag);
panel.addEventListener("lostpointercapture", endDrag);
panel.addEventListener("cancel", (event) => {
	if (drag) {
		event.preventDefault();
		endDrag(event);
	}
});
formPanel.addEventListener("submit", finishForm);
formPanel.addEventListener("cancel", (event) => {
	event.preventDefault();
	closeForm();
});
panel.addEventListener("close", () => {
	parkStudy();
	(findKey(lastTrigger) || $('[data-action="new-routine"]')).focus({
		preventScroll: true,
	});
});
document.addEventListener("keydown", (event) => {
	if (
		formPanel.open ||
		event.altKey ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.target.closest("input,textarea,select,[contenteditable]")
	)
		return;
	if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
		event.preventDefault();
		cycle(event.key === "ArrowLeft" ? -1 : 1);
	}
});
$("#search").addEventListener("input", renderLibrary);
document.addEventListener("change", (event) => {
	const el = event.target;
	if (el.matches("#day-picker")) selectDay(el.value);
	if (el.matches("#study select"))
		document.documentElement.dataset.theme = el.value;
	if (el.matches("[data-weekday]")) {
		const d = getDay();
		d.schedule = Array.from(
			panel.querySelectorAll("[data-weekday]:checked"),
			(input) => Number(input.dataset.weekday),
		);
		getRoutine().updated = "Today";
		updateDayLabels(d);
		renderLibrary();
		announce("Schedule updated.");
	}
	if (el.matches("[data-set]")) {
		const s = getDay()
			?.groups.flatMap((g) => g.sets)
			.find((s) => s.id === el.dataset.set);
		if (!s) return;
		if (el.value !== "" && el.checkValidity())
			s[el.dataset.value] = Number(el.value);
		else el.value = s[el.dataset.value];
	}
});
document.addEventListener("click", (event) => {
	const trigger = event.target.closest("button");
	if (!trigger || trigger.disabled) return;
	if (trigger.dataset.cycle) {
		cycle(Number(trigger.dataset.cycle));
		return;
	}
	const { action, id, key } = trigger.dataset;
	if (!action) return;
	if (action.startsWith("place-")) {
		if (event.detail === 0 || performance.now() > suppressClickUntil)
			choosePosition(trigger);
		return;
	}
	const r = getRoutine();
	const d = getDay();
	const g = d?.groups.find(
		(g) => g.id === id || g.sets.some((s) => s.id === id),
	);
	const itemDay = r?.days.find((d) => d.id === id);
	if (action === "open") return openBuilder(id, trigger);
	if (action === "close") return panel.close();
	if (action === "cancel") return closeForm();
	if (action === "inline-edit") return beginInline(trigger);
	if (action === "overview") {
		selectDay("");
		return;
	}
	if (action === "select-day" || action === "accordion-day") {
		selectDay(action === "accordion-day" && id === currentDay ? "" : id);
		return;
	}
	if (action === "start") return doStart(id);
	if (action === "resume") {
		active = "";
		renderLibrary();
		announce("Returned from the simulated workout.");
		$("#search").focus();
		return;
	}
	if (action === "reset") {
		if (panel.open) panel.close();
		active = "";
		$("#search").value = "";
		routines = samples();
		renderLibrary();
		announce("Sample routines reset.");
		return;
	}
	if (
		[
			"new-routine",
			"edit-routine",
			"delete-routine",
			"add-day",
			"edit-day",
			"delete-day",
			"add-exercise",
			"delete-group",
			"delete-set",
		].includes(action)
	) {
		return showForm(
			action,
			action.endsWith("routine")
				? action === "new-routine"
					? null
					: r
				: action === "delete-group"
					? g
					: itemDay,
			d,
			trigger,
		);
	}
	if (action === "menu") {
		openMenu = openMenu === id ? "" : id;
		renderPanel(key);
		return;
	}
	if (action === "toggle-group") {
		if (expanded.has(id)) expanded.delete(id);
		else expanded.add(id);
	}
	if (action === "order-groups" || action === "order-sets") {
		if (ordering.has(id)) ordering.delete(id);
		else ordering.add(id);
		if (action === "order-sets") expanded.add(id);
		openMenu = "";
		renderPanel(
			action === "order-sets"
				? ref(ordering.has(id) ? "order-sets" : "menu", id)
				: key,
		);
		return;
	}
	if (action === "add-set") g.sets.push(set());
	if (/^(up|down)-(group|set)$/.test(action)) {
		const list = action.endsWith("group") ? d.groups : g.sets;
		const index = list.findIndex((item) => item.id === id);
		const next = index + (action.startsWith("up-") ? -1 : 1);
		if (index < 0 || next < 0 || next >= list.length) return;
		[list[index], list[next]] = [list[next], list[index]];
		const stillMovable = action.startsWith("up-")
			? next > 0
			: next < list.length - 1;
		const fallback = ref(
			action.replace(/^(up|down)/, action.startsWith("up-") ? "down" : "up"),
			id,
		);
		renderPanel(stillMovable ? key : fallback);
		findKey(stillMovable ? key : fallback, panel)?.scrollIntoView({
			block: "nearest",
		});
		announce(`Moved to position ${next + 1} of ${list.length}.`);
		return;
	}
	renderPanel(key);
});
renderLibrary();
