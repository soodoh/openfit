// Throwaway /logs replica: compare Day rail, Direct month, and Month agenda against the same sample workouts.
const glyphs = {
	left: '<path d="m15 18-6-6 6-6"/>',
	right: '<path d="m9 18 6-6-6-6"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	close: '<path d="m18 6-12 12M6 6l12 12"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
	calendar:
		'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
	home: '<path d="m3 10 9-7 9 7v10H3ZM10 20v-6h4v6"/>',
	list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
	lift: '<path d="M6 5v14m12-14v14M6 12h12M3 9v6m18-6v6"/>',
};
const svg = (name) =>
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name]}</svg>`;
const one = (selector) => document.querySelector(selector);
const safe = (value) =>
	String(value ?? "").replace(
		/[&<>"']/g,
		(c) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				c
			],
	);
const action = (text, key, attrs = "", style = "") =>
	`<button type="button" class="control ${style}" data-action="${key}" ${attrs}>${text}</button>`;
const iconButton = (icon, label, key, attrs = "", style = "") =>
	action(svg(icon), key, `aria-label="${label}" ${attrs}`, `icon ${style}`);
const date = (key) => new Date(`${key}T12:00:00`);
const keyOf = (d) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const format = (key, options) =>
	new Intl.DateTimeFormat("en-US", options).format(date(key));
const monthLabel = (key) => format(key, { month: "long", year: "numeric" });
const dayLabel = (key) =>
	format(key, { weekday: "long", month: "long", day: "numeric" });
const shortDay = (key) => format(key, { month: "short", day: "numeric" });
const clock = (key, time) =>
	time
		? new Intl.DateTimeFormat("en-US", {
				hour: "numeric",
				minute: "2-digit",
			}).format(new Date(`${key}T${time}`))
		: "";
const duration = (s) => {
	if (!s.endDate || !s.endTime) return "—";
	const minutes =
		(new Date(`${s.endDate}T${s.endTime}`) - new Date(`${s.date}T${s.time}`)) /
		60000;
	return minutes >= 60
		? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
		: `${minutes} min`;
};
const countLabel = (count) =>
	`${count} ${count === 1 ? "workout" : "workouts"}`;
const today = "2026-05-19";
const sets = {
	push: [
		["Barbell bench press", "60 kg × 8", "65 kg × 6", "65 kg × 6"],
		["Incline dumbbell press", "20 kg × 10", "20 kg × 10"],
		["Triceps cable pressdown", "20 kg × 12", "20 kg × 12"],
	],
	legs: [
		["Barbell back squat", "70 kg × 8", "80 kg × 6", "80 kg × 6"],
		["Romanian deadlift", "55 kg × 10", "55 kg × 10"],
	],
	mobility: [
		["Hip flexor stretch", "30 sec", "30 sec"],
		["Thoracic rotation", "10 reps", "10 reps"],
	],
	pull: [
		["Lat pulldown", "45 kg × 10", "50 kg × 8", "50 kg × 8"],
		["Single-arm dumbbell row", "22 kg × 10", "22 kg × 10"],
	],
	recovery: [
		["Treadmill walk", "12 min"],
		["Calf stretch", "30 sec", "30 sec"],
	],
};
const sample = (
	id,
	name,
	date,
	time,
	endTime,
	rating,
	exercise,
	notes = "",
) => ({
	id,
	name,
	date,
	time,
	endDate: date,
	endTime,
	rating,
	exercises: sets[exercise],
	notes,
});
let workouts = [
	sample(1, "Push day", "2026-05-04", "07:10", "08:02", 4, "push"),
	sample(2, "Lower body", "2026-05-07", "18:00", "19:08", 5, "legs"),
	sample(3, "Pull day", "2026-05-11", "17:40", "18:24", 4, "pull"),
	sample(4, "Mobility reset", "2026-05-14", "12:00", "12:18", 0, "mobility"),
	sample(
		5,
		"Push day",
		today,
		"07:00",
		"07:46",
		4,
		"push",
		"Bench felt steady. Keep the same first working set next time.",
	),
	sample(6, "Lunch mobility", today, "12:15", "12:32", 0, "mobility"),
	sample(7, "Lower body", today, "17:10", "18:14", 5, "legs"),
	sample(
		8,
		"Recovery walk",
		today,
		"19:30",
		"19:45",
		3,
		"recovery",
		"Easy pace after lower body. Calves felt tight.",
	),
	sample(9, "Pull day", "2026-05-22", "17:45", "18:37", 5, "pull"),
	sample(10, "Lower body", "2026-05-26", "08:05", "08:55", 4, "legs"),
	sample(11, "Push day", "2026-04-29", "17:20", "18:07", 5, "push"),
];
let nextId = 12;
const layouts = { A: "Day rail", B: "Direct month", C: "Month agenda" };
const themes = ["light", "dark", "system"];
const query = new URLSearchParams(location.search);
let variant = Object.hasOwn(layouts, query.get("variant"))
	? query.get("variant")
	: "A";
let theme = themes.includes(query.get("theme")) ? query.get("theme") : "system";
let month = today.slice(0, 7);
let selected = today;
let dayFocus = today;
let view = "calendar";
const wide = matchMedia("(min-width: 880px)");
const osDark = matchMedia("(prefers-color-scheme: dark)");
const results = one("#results");
const dialog = one("#overlay");
let frames = [];
let rootTrigger;
let draftDirty = false;

function setUrl() {
	query.set("variant", variant);
	query.set("theme", theme);
	history.replaceState(null, "", `${location.pathname}?${query}`);
}
function applyTheme() {
	document.documentElement.toggleAttribute(
		"data-dark",
		theme === "dark" || (theme === "system" && osDark.matches),
	);
}
function matchingWorkouts() {
	const needle = one("#search").value.trim().toLowerCase();
	const rating = one("#rating").value;
	return workouts
		.filter(
			(s) =>
				`${s.name} ${s.notes}`.toLowerCase().includes(needle) &&
				(rating === "all" ||
					(rating === "unrated" ? !s.rating : s.rating >= Number(rating))),
		)
		.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}
function calendarDays() {
	const first = date(`${month}-01`);
	const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
	const length = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
	return Array.from({ length }, (_, i) =>
		keyOf(
			new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i),
		),
	);
}
function monthHeader(count) {
	const heading = monthLabel(`${month}-01`);
	return `<header class="month-head"><div><h2>${heading}</h2><p class="muted" aria-live="polite">${countLabel(count)} this month</p></div>
    <div class="month-actions">${iconButton("left", "Previous month", "month", 'data-value="-1"')}
    ${action("Today", "today")}${iconButton("right", "Next month", "month", 'data-value="1"')}</div></header>`;
}
function calendar(mode, data) {
	const days = calendarDays();
	const currentCount = data.filter((s) => s.date.startsWith(month)).length;
	const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	const detailed = mode === "direct" && wide.matches;
	const rows = Array.from({ length: days.length / 7 }, (_, i) => {
		const cells = days.slice(i * 7, i * 7 + 7).map((day) => {
			const entries = data.filter((s) => s.date === day);
			const dayAttrs = `type="button" data-action="day" data-day="${day}" tabindex="${day === dayFocus ? 0 : -1}" aria-label="${dayLabel(day)}, ${countLabel(entries.length)}" ${day === today ? 'aria-current="date"' : ""} aria-pressed="${day === selected}"`;
			const numeral = `<span class="day-main">${date(day).getDate()}</span>`;
			let cell;
			if (detailed) {
				const overflow =
					entries.length > 3
						? action(
								`+${entries.length - 3} more`,
								"overflow",
								`data-day="${day}" aria-label="Show ${entries.length - 3} more: ${dayLabel(day)}"`,
								"more",
							)
						: "";
				cell = `<div class="cell-head"><button class="day-button" ${dayAttrs}>${numeral}</button>${iconButton("plus", `Add workout on ${dayLabel(day)}`, "create-date", `data-day="${day}"`)}</div>${entries.slice(0, 3).map(quickCard).join("")}${overflow}`;
			} else {
				const marker = entries.length
					? mode === "agenda"
						? '<i class="dot"></i>'.repeat(Math.min(3, entries.length))
						: `<i class="dot"></i><span>${entries.length}</span>`
					: "";
				cell = `<button class="day-button" ${dayAttrs}>${numeral}<span class="day-marker" aria-hidden="true">${marker}</span></button>`;
			}
			return `<div class="day ${day.startsWith(month) ? "" : "outside"}">${cell}</div>`;
		});
		return `<div class="week">${cells.join("")}</div>`;
	});
	return `<section class="card calendar" aria-label="Monthly calendar">${monthHeader(currentCount)}<div class="calendar-grid ${detailed ? "calendar-detailed" : ""} ${mode === "agenda" ? "agenda-days" : ""}">
    <div class="weekdays" aria-hidden="true">${labels.map((label) => `<span class="weekday">${label}</span>`).join("")}</div>${rows.join("")}</div></section>`;
}
function quickCard(s) {
	return `<button type="button" class="quick-card" data-action="detail" data-id="${s.id}" aria-label="${safe(s.name)} at ${clock(s.date, s.time)}"><strong>${safe(s.name)}</strong><small>${duration(s)}${s.rating ? ` · ★ ${s.rating}` : ""}</small></button>`;
}
function row(s, showDate = false) {
	const meta = [
		showDate && shortDay(s.date),
		clock(s.date, s.time),
		duration(s) !== "—" && duration(s),
		s.rating ? `★ ${s.rating}` : "Unrated",
	]
		.filter(Boolean)
		.join(" · ");
	return `<button type="button" class="workout-row" data-action="detail" data-id="${s.id}"><span><strong>${safe(s.name)}</strong><small>${meta}</small></span>${svg("right")}</button>`;
}
function emptyDay(day) {
	const actualCount = workouts.filter((s) => s.date === day).length;
	return `<p class="empty">${actualCount ? "No workouts match your filters on this day." : "No workouts logged on this day."}</p>`;
}
function dayRows(day, data) {
	const entries = data.filter((s) => s.date === day);
	return entries.length
		? `<div class="row-list">${entries.map((item) => row(item)).join("")}</div>`
		: emptyDay(day);
}
function dayRail(data) {
	return `<div class="month-layout rail-layout">${calendar("rail", data)}<section class="card day-panel" aria-label="Selected day"><header class="section-head"><div><h2>${dayLabel(selected)}</h2><p class="muted" aria-live="polite">${countLabel(data.filter((s) => s.date === selected).length)}</p></div>
    ${iconButton("plus", "Add workout on selected day", "create-date", `data-day="${selected}"`, "outline")}</header>${dayRows(selected, data)}</section></div>`;
}
function directMonth(data) {
	return `<div class="month-layout">${calendar("direct", data)}</div>`;
}
function monthAgenda(data) {
	const dates = [
		...new Set([
			...data.filter((s) => s.date.startsWith(month)).map((s) => s.date),
			selected,
		]),
	].sort();
	return `<div class="month-layout agenda-layout">${calendar("agenda", data)}<section class="card agenda" aria-label="Month agenda">
    <header class="section-head"><div><h2>${monthLabel(`${month}-01`)} agenda</h2><p class="muted">Workouts grouped by day</p></div></header>
    ${dates.map((day) => `<section class="agenda-group" id="agenda-${day}" tabindex="-1" aria-label="${dayLabel(day)}"><header><h3>${dayLabel(day)}${day === selected ? " · Selected" : ""}</h3>${day === selected ? `<div class="agenda-day-actions">${iconButton("calendar", "Back to calendar", "back-calendar", "", "outline")}${iconButton("plus", "Add workout on selected day", "create-date", `data-day="${day}"`, "outline")}</div>` : ""}</header>${dayRows(day, data)}</section>`).join("")}</section></div>`;
}
function render() {
	const data = matchingWorkouts();
	for (const control of document.querySelectorAll('[data-action="view"]'))
		control.setAttribute(
			"aria-pressed",
			String(view === control.dataset.value),
		);
	one("#variant-label").textContent = `${variant} · ${layouts[variant]}`;
	if (view === "list") {
		results.innerHTML = `<section class="card list"><header class="section-head"><div><h2>All workouts</h2><p class="muted">${countLabel(data.length)}</p></div></header>${
			data.length
				? `<div class="row-list">${data
						.toReversed()
						.map((s) => row(s, true))
						.join("")}</div>`
				: '<p class="empty">No workouts match your filters.</p>'
		}</section>`;
		return;
	}
	results.innerHTML = { A: dayRail, B: directMonth, C: monthAgenda }[variant](
		data,
	);
}
function cycleVariant(step) {
	const keys = Object.keys(layouts);
	variant = keys[(keys.indexOf(variant) + step + keys.length) % keys.length];
	view = "calendar";
	setUrl();
	render();
	window.scrollTo(0, 0);
}
function goMonth(step) {
	const d = date(`${month}-01`);
	month = keyOf(new Date(d.getFullYear(), d.getMonth() + step, 1)).slice(0, 7);
	selected = month === today.slice(0, 7) ? today : `${month}-01`;
	dayFocus = selected;
	render();
}
function focusDay(day) {
	const target = one(`[data-action="day"][data-day="${day}"]`);
	if (!target) return;
	one('[data-action="day"][tabindex="0"]')?.setAttribute("tabindex", "-1");
	target.tabIndex = 0;
	target.focus();
	dayFocus = day;
}
function chooseDay(day, trigger) {
	selected = dayFocus = day;
	render();
	const updated = one(`[data-action="day"][data-day="${day}"]`);
	if (variant === "B")
		openFrame({ type: "day", day, anchored: wide.matches }, updated ?? trigger);
	else if (variant === "C") one(`#agenda-${day}`).focus();
	else focusDay(day);
}

function openFrame(frame, trigger) {
	if (!frames.length) rootTrigger = trigger;
	frames.push(frame);
	draftDirty = false;
	renderOverlay();
}
function findTrigger() {
	if (rootTrigger?.isConnected) return rootTrigger;
	if (!rootTrigger) return null;
	const { action, day, id } = rootTrigger.dataset;
	return one(
		`[data-action="${action}"]${day ? `[data-day="${day}"]` : ""}${id ? `[data-id="${id}"]` : ""}`,
	);
}
function finishOverlay() {
	draftDirty = false;
	if (frames.length) {
		renderOverlay();
		return;
	}
	dialog.close();
	if (
		variant === "B" &&
		view === "calendar" &&
		!!one(".calendar-detailed") !== wide.matches
	)
		render();
	(
		findTrigger() ??
		one(`[data-action="day"][data-day="${selected}"]`) ??
		one('[data-action="create-header"]')
	)?.focus();
}
function returnFrame(all = false) {
	if (all) frames = [];
	else frames.pop();
	finishOverlay();
}
function overlayHead(title, subtitle = "") {
	return `<header class="overlay-head"><div>${subtitle ? `<p class="muted">${subtitle}</p>` : ""}<h2 id="overlay-title" tabindex="-1">${title}</h2></div>${iconButton("close", "Close", "dismiss")}</header>`;
}
function footer(left = "", right = "") {
	return `<footer class="overlay-foot"><div>${left}</div><div>${right}</div></footer>`;
}
function scroll(content) {
	return `<div class="overlay-scroll">${content}</div>`;
}
function fields(s, only = "") {
	const all = {
		name: `<label class="full">Workout name<input name="name" value="${safe(s?.name)}" required /></label>`,
		time: `<label>Start date<input type="date" name="date" value="${s.date}" required /></label><label>Start time<input type="time" name="time" value="${s.time}" required /></label><label>End date<input type="date" name="endDate" value="${s.endDate ?? ""}" /></label><label>End time<input type="time" name="endTime" value="${s.endTime ?? ""}" /></label>`,
		rating: `<label class="full">Rating<select name="rating">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === s?.rating ? "selected" : ""}>${n ? `${n} ${n === 1 ? "star" : "stars"}` : "Unrated"}</option>`).join("")}</select></label>`,
		notes: `<label class="full">Notes<textarea rows="3" name="notes">${safe(s?.notes)}</textarea></label>`,
	};
	return `<div class="fields">${only ? all[only] : Object.values(all).join("")}<p class="field-error full" role="status"></p></div>`;
}
function inlineField(frame, s, key, label, value) {
	return frame.field === key
		? `<form class="inline-edit" id="editor">${fields(s, key)}<div>${action("Cancel", "cancel-field")} <button class="control primary" type="submit">Save ${label.toLowerCase()}</button></div></form>`
		: `<div><div><small>${label}</small><p>${value}</p></div>${action("Edit", "field", `data-field="${key}" aria-label="Edit ${label.toLowerCase()}"`)}</div>`;
}
function detail(frame, s) {
	const previous = frames.at(-2);
	const back =
		previous?.type === "day"
			? action(`Back to ${shortDay(previous.day)}`, "back")
			: "";
	const dateSummary = `${dayLabel(s.date)} · ${clock(s.date, s.time)}`;
	const rating = s.rating ? `★ ${s.rating} / 5` : "Unrated";
	const workout = s.exercises.length
		? `<div class="exercises">${s.exercises.map(([exercise, ...sets]) => `<section class="exercise"><strong>${exercise}</strong><ol>${sets.map((set) => `<li>${set}</li>`).join("")}</ol></section>`).join("")}</div>`
		: '<p class="empty">No exercises were logged.</p>';
	const overview =
		variant === "B"
			? `<div class="detail-fields">${inlineField(frame, s, "name", "Name", safe(s.name))}${inlineField(frame, s, "time", "Timing", duration(s))}${inlineField(frame, s, "rating", "Rating", rating)}${inlineField(frame, s, "notes", "Notes", safe(s.notes) || "No notes")}</div>`
			: `<div class="stats"><div class="stat"><small>Duration</small><strong class="stat-value">${duration(s)}</strong></div><div class="stat"><small>Rating</small><strong>${rating}</strong></div><div class="stat"><small>Sets</small><strong class="stat-value">${s.exercises.reduce((sum, group) => sum + group.length - 1, 0)}</strong></div></div><section class="notes"><small>Notes</small><p>${safe(s.notes) || "No notes"}</p></section>`;
	const edit =
		variant === "B"
			? ""
			: action("Edit workout", "edit", `data-id="${s.id}"`, "primary");
	return `${overlayHead(safe(s.name), dateSummary)}${scroll(`${overview}<h3 style="margin-top:12px">Exercises</h3>${workout}`)}${footer(back, action("Delete workout", "delete", `data-id="${s.id}"`, "danger") + edit)}`;
}
function renderOverlay() {
	const frame = frames.at(-1);
	if (!frame) return;
	const s = workouts.find((item) => item.id === frame.id);
	const anchor =
		frame.type === "day" && frame.anchored && wide.matches && findTrigger();
	const anchored = Boolean(anchor);
	dialog.className = [
		anchored ? "anchored" : "",
		["day", "theme", "delete"].includes(frame.type) ? "short" : "",
	]
		.filter(Boolean)
		.join(" ");
	dialog.removeAttribute("style");
	if (frame.type === "theme") {
		dialog.innerHTML = `${overlayHead("Appearance")}${scroll(`<div class="theme-options" role="group" aria-label="Preview theme">${themes.map((item) => action(item[0].toUpperCase() + item.slice(1), "set-theme", `data-value="${item}" aria-pressed="${item === theme}"`)).join("")}</div>`)}`;
	} else if (frame.type === "day") {
		const data = matchingWorkouts();
		dialog.innerHTML = `${overlayHead(dayLabel(frame.day), countLabel(data.filter((item) => item.date === frame.day).length))}${scroll(dayRows(frame.day, data))}${footer("", action("Add workout", "create-date", `data-day="${frame.day}"`, "outline"))}`;
	} else if (frame.type === "detail" && s) {
		dialog.innerHTML = detail(frame, s);
	} else if (frame.type === "delete" && s) {
		dialog.innerHTML = `${overlayHead("Delete workout?")}${scroll(`<p>Delete <strong>${safe(s.name)}</strong> and its logged sets? This can’t be undone.</p>`)}${footer(action("Cancel", "back"), action("Delete workout", "confirm-delete", `data-id="${s.id}"`, "danger solid"))}`;
	} else if (frame.type === "edit" || frame.type === "create") {
		dialog.innerHTML = `${overlayHead(s ? "Edit workout" : "New workout", "Sample only · nothing is saved to OpenFit")}${scroll(`<form id="editor">${fields(s ?? { date: frame.day, time: "08:00", endDate: frame.day, endTime: "09:00", rating: 0 })}</form>`)}${footer(action("Cancel", "back"), '<button type="submit" form="editor" class="control primary">Save workout</button>')}`;
	}
	if (!dialog.open) dialog.showModal();
	if (anchored) {
		const box = anchor.getBoundingClientRect();
		const height = dialog.offsetHeight;
		const below = box.bottom + 6;
		dialog.style.top = `${height + below < innerHeight - 8 ? below : Math.max(8, box.top - height - 6)}px`;
		dialog.style.left = `${Math.min(box.left, innerWidth - dialog.offsetWidth - 8)}px`;
	}
	const heading = one("#overlay-title");
	const nextFocus =
		frame.focus ||
		(frame.field && "#editor input, #editor select, #editor textarea");
	one(".overlay-scroll")?.scrollTo(0, frame.contentScroll ?? 0);
	((nextFocus && dialog.querySelector(nextFocus)) || heading)?.focus();
	delete frame.focus;
}
function rememberDialogFocus(focus) {
	const frame = frames.at(-1);
	if (!frame) return;
	frame.focus = focus;
	frame.contentScroll = one(".overlay-scroll")?.scrollTop ?? 0;
}

const nav = [
	["home", "Dashboard"],
	["list", "Routines"],
	["lift", "Exercises"],
	["calendar", "Logs"],
];
one(".app-nav").innerHTML = nav
	.map(
		([icon, name]) =>
			`<span ${name === "Logs" ? 'aria-current="page"' : ""}>${svg(icon)}${name}</span>`,
	)
	.join("");
one(".brand-icon").innerHTML = svg("lift");
one(".filter-search").insertAdjacentHTML("afterbegin", svg("search"));
one('[data-action="variant"][data-value="-1"]').innerHTML = svg("left");
one('[data-action="variant"][data-value="1"]').innerHTML = svg("right");
one("#search").addEventListener("input", render);
one("#rating").addEventListener("change", render);
osDark.addEventListener("change", applyTheme);
wide.addEventListener("change", () => {
	if (!dialog.open) render();
});
window.addEventListener("resize", () => {
	if (dialog.classList.contains("anchored")) renderOverlay();
});
applyTheme();
render();

document.addEventListener("click", (event) => {
	const trigger = event.target.closest("[data-action]");
	if (!trigger) return;
	const { action, value, id, day, field } = trigger.dataset;
	if (
		draftDirty &&
		["field", "delete", "back", "dismiss"].includes(action) &&
		!(action === "back" && trigger.textContent === "Cancel")
	) {
		hintCancel();
		return;
	}
	switch (action) {
		case "variant":
			cycleVariant(Number(value));
			break;
		case "view":
			view = value;
			render();
			break;
		case "month":
			goMonth(Number(value));
			one(`[data-action="month"][data-value="${value}"]`)?.focus();
			break;
		case "today":
			month = today.slice(0, 7);
			selected = dayFocus = today;
			render();
			one('[data-action="today"]').focus();
			break;
		case "day":
			chooseDay(day, trigger);
			break;
		case "back-calendar":
			focusDay(selected);
			break;
		case "overflow": {
			const dayButton = one(`[data-action="day"][data-day="${day}"]`);
			one('[data-action="day"][aria-pressed="true"]')?.setAttribute(
				"aria-pressed",
				"false",
			);
			dayButton.setAttribute("aria-pressed", "true");
			selected = day;
			openFrame({ type: "day", day, anchored: wide.matches }, trigger);
			break;
		}
		case "detail":
			rememberDialogFocus(`[data-id="${id}"]`);
			openFrame({ type: "detail", id: Number(id) }, trigger);
			break;
		case "edit":
			rememberDialogFocus('[data-action="edit"]');
			openFrame({ type: "edit", id: Number(id) }, trigger);
			break;
		case "field": {
			const frame = frames.at(-1);
			frame.field = field;
			rememberDialogFocus("");
			renderOverlay();
			break;
		}
		case "cancel-field": {
			const frame = frames.at(-1);
			const fieldKey = frame.field;
			delete frame.field;
			draftDirty = false;
			rememberDialogFocus(`[data-field="${fieldKey}"]`);
			renderOverlay();
			break;
		}
		case "delete":
			rememberDialogFocus('[data-action="delete"]');
			openFrame({ type: "delete", id: Number(id) }, trigger);
			break;
		case "confirm-delete": {
			workouts = workouts.filter((s) => s.id !== Number(id));
			frames.splice(-2);
			render();
			finishOverlay();
			break;
		}
		case "create-header":
			openFrame({ type: "create", day: today }, trigger);
			break;
		case "create-date":
			rememberDialogFocus('[data-action="create-date"]');
			openFrame({ type: "create", day }, trigger);
			break;
		case "theme":
			openFrame({ type: "theme" }, trigger);
			break;
		case "set-theme":
			theme = value;
			setUrl();
			applyTheme();
			returnFrame();
			break;
		case "back":
			returnFrame();
			break;
		case "dismiss":
			returnFrame(true);
			break;
	}
});
function hintCancel() {
	const message = one(".field-error");
	if (message) message.textContent = "Save or use Cancel to leave these edits.";
}
let backdropDown = false;
dialog.addEventListener("pointerdown", (event) => {
	backdropDown = event.target === dialog;
});
dialog.addEventListener("click", (event) => {
	if (backdropDown && event.target === dialog && !draftDirty) returnFrame(true);
	backdropDown = false;
});
dialog.addEventListener("cancel", (event) => {
	event.preventDefault();
	if (draftDirty) return hintCancel();
	if (frames.at(-1)?.field) one('[data-action="cancel-field"]').click();
	else returnFrame();
});
dialog.addEventListener("input", (event) => {
	if (event.target.form?.id === "editor") draftDirty = true;
});
dialog.addEventListener("submit", (event) => {
	event.preventDefault();
	const frame = frames.at(-1);
	const previous = workouts.find((s) => s.id === frame.id);
	const data = Object.fromEntries(new FormData(event.target));
	if ("name" in data) data.name = data.name.trim();
	if ("rating" in data) data.rating = Number(data.rating);
	if ("name" in data && !data.name) {
		one(".field-error").textContent = "Enter a workout name.";
		return;
	}
	if (
		data.endDate &&
		data.endTime &&
		`${data.endDate}T${data.endTime}` <= `${data.date}T${data.time}`
	) {
		one(".field-error").textContent =
			"End date and time must be after the start.";
		return;
	}
	if (Boolean(data.endDate) !== Boolean(data.endTime)) {
		one(".field-error").textContent =
			"Enter both an end date and time, or clear both.";
		return;
	}
	if (previous) Object.assign(previous, data);
	else workouts.push({ id: nextId++, exercises: [], ...data });
	render();
	if (frame.type === "detail") {
		const key = frame.field;
		delete frame.field;
		draftDirty = false;
		rememberDialogFocus(`[data-field="${key}"]`);
		renderOverlay();
	} else returnFrame();
});
document.addEventListener("keydown", (event) => {
	if (
		dialog.open ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.target.closest("input, textarea, select, [contenteditable]")
	)
		return;
	if (event.target.matches('[data-action="day"]')) {
		const days = calendarDays();
		const i = days.indexOf(event.target.dataset.day);
		const next = {
			ArrowLeft: i - 1,
			ArrowRight: i + 1,
			ArrowDown: i + 7,
			ArrowUp: i - 7,
			Home: i - (i % 7),
			End: i - (i % 7) + 6,
		}[event.key];
		if (next !== undefined) {
			event.preventDefault();
			if (days[next]) focusDay(days[next]);
		}
	} else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
		event.preventDefault();
		cycleVariant(event.key === "ArrowLeft" ? -1 : 1);
	}
});
