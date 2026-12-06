// The selected Signal treatment from the Tempo chart study, not a variable in this comparison.
const date = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const fmt = (n) => format.format(n);
const day = (value) => date.format(new Date(value));
const trophy =
	'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8m-4 0v-4m-5-14h10v7a5 5 0 0 1-10 0V3Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4"/></svg>';

export function renderHistory(history) {
	if (!history.length)
		return '<div class="empty"><strong>No exercise history yet</strong><p class="subtle">Sets from completed workouts will show up here.</p></div>';
	const measured = history.filter(([, value]) => value !== null);
	const latest = measured.at(-1);
	const record = measured.find(([, , pr]) => pr);
	const reversed = [...history].reverse();
	const rows = reversed
		.map(
			([when, value, pr]) =>
				`<tr><th scope="row">${day(when)}${pr ? " · PR" : ""}</th><td>${value === null ? "No estimate" : fmt(value)}</td></tr>`,
		)
		.join("");
	const sessions = reversed
		.map(
			([when, , , sets]) =>
				`<article class="session"><strong>${day(when)}</strong><span class="subtle">${sets}</span></article>`,
		)
		.join("");
	return `<div class="history-stack"><section class="chart"><h3>Estimated 1RM progression</h3>
    ${latest ? `<p class="meta">Latest estimate · ${day(latest[0])}</p><p class="metric"><strong>${fmt(latest[1])} lb</strong></p>` : '<p><strong>No weighted estimates yet</strong></p><p class="subtle">Your completed sessions are listed below.</p>'}
    ${measured.length > 1 ? '<p class="meta">Estimated 1RM (lb)</p><svg class="plot" aria-hidden="true"></svg>' : measured.length === 1 ? '<p class="subtle">One estimate. Log another to see a trend.</p>' : ""}
    ${record ? `<div class="wrap"><span class="badge pr">${trophy} Est. 1RM PR</span><span class="subtle"><strong>${fmt(record[1])} lb</strong> · ${day(record[0])}</span></div>` : ""}
    <details><summary>Session estimates</summary><table><thead><tr><th scope="col">Session date</th><th scope="col">Est. 1RM (lb)</th></tr></thead><tbody>${rows}</tbody></table></details>
    </section><section><h3 class="group-heading">Workout history</h3>${sessions}</section></div>`;
}

export function paintHistory(svg, history, width) {
	if (width < 120) return;
	const height = 156,
		top = 12,
		base = 129,
		left = 40,
		right = width - 10;
	const measured = history.filter(([, value]) => value !== null);
	const values = measured.map(([, value]) => value);
	const low = Math.min(...values),
		high = Math.max(...values);
	const estimate = (high - low || 10) / 3;
	const scale = 10 ** Math.floor(Math.log10(estimate));
	const step = Math.max(
		5,
		([1, 2, 2.5, 5, 10].find((n) => n * scale >= estimate) ?? 10) * scale,
	);
	const lo = Math.max(0, Math.floor((low - step * 0.2) / step) * step);
	const hi = Math.ceil((high + step * 0.2) / step) * step;
	const start = Date.parse(history[0][0]),
		end = Date.parse(history.at(-1)[0]);
	const x = (when) =>
		start === end
			? (left + right) / 2
			: left +
				6 +
				((Date.parse(when) - start) / (end - start)) * (right - left - 12);
	const y = (value) => base - ((value - lo) / (hi - lo)) * (base - top);
	const line = (style, x1, y1, x2, y2) =>
		`<line class="${style}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
	const label = (px, py, text, anchor) =>
		`<text x="${px}" y="${py}" text-anchor="${anchor}">${text}</text>`;
	let chart =
		label(left, 151, day(history[0][0]), "start") +
		label(right, 151, day(history.at(-1)[0]), "end");
	for (let tick = lo; tick <= hi; tick += step) {
		chart +=
			line(tick === lo ? "axis" : "guide", left, y(tick), right, y(tick)) +
			label(left - 6, y(tick) + 4, fmt(tick), "end");
	}
	let previous;
	for (const [when, value] of history) {
		if (previous && value !== null)
			chart += line("line", ...previous, x(when), y(value));
		previous = value === null ? undefined : [x(when), y(value)];
	}
	for (const [when, value, pr] of measured) {
		const cx = x(when),
			cy = y(value);
		chart += pr
			? `<circle class="pr-underlay" cx="${cx}" cy="${cy}" r="8"/><path class="pr-mark" d="M${cx} ${cy - 6}l6 6-6 6-6-6z"/>`
			: `<circle class="dot" cx="${cx}" cy="${cy}" r="3"/>`;
	}
	svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
	svg.innerHTML = chart;
}
