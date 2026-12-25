import { describe, expect, it } from "vitest";
import { createPluginSandbox } from "./lint-sandbox";

const diagnoseTs = createPluginSandbox("sample.test.ts");
const diagnoseTsx = createPluginSandbox("sample.test.tsx");
const reported = (
	diagnose: ReturnType<typeof createPluginSandbox>,
	...lines: string[]
) => diagnose(...lines).map((d) => d.line);

describe("react act import lint rule", () => {
	it("reports importing act from react in .test.ts and .test.tsx files", () => {
		const line = 'import { act } from "react";';

		expect(reported(diagnoseTs, line)).toEqual([line]);
		expect(reported(diagnoseTsx, line)).toEqual([line]);
	});

	it("points to renderHook's act and the browser-mode guide", () => {
		const [diagnostic] = diagnoseTs('import { act } from "react";');

		expect(diagnostic.message).toContain("renderHook");
		expect(diagnostic.message).toContain(
			"apps/openfit/docs/vitest-browser-mode.md",
		);
	});

	it("reports single-quoted, multiline, aliased, and mixed named imports", () => {
		expect(reported(diagnoseTs, "import { act } from 'react';")).toEqual([
			"import { act } from 'react';",
		]);
		expect(
			reported(diagnoseTs, 'import { act as reactAct } from "react";'),
		).toEqual(['import { act as reactAct } from "react";']);
		expect(
			reported(diagnoseTs, 'import { "act" as reactAct } from "react";'),
		).toEqual(['import { "act" as reactAct } from "react";']);
		expect(
			reported(
				diagnoseTsx,
				'import { useState, act, useEffect } from "react";',
			),
		).toEqual(['import { useState, act, useEffect } from "react";']);
		expect(
			reported(
				diagnoseTsx,
				"import {",
				"	useState,",
				"	act,",
				"	useContext,",
				'} from "react";',
			),
		).toEqual(["import {"]);
		expect(
			reported(
				diagnoseTsx,
				"import {",
				"	useState,",
				"	act as reactAct,",
				'} from "react";',
			),
		).toEqual(["import {"]);
	});

	it("allows other react imports, renderHook's act, and act from other modules", () => {
		expect(
			reported(
				diagnoseTsx,
				'import { useState, useContext, type ReactNode } from "react";',
				'import { createAction } from "react";',
				'import { act } from "vitest-browser-react";',
				'import { action } from "react";',
				'import { act as actHelper } from "./helpers";',
				'import { renderHook } from "vitest-browser-react";',
				"const { act } = await renderHook(() => useState(0));",
				'import { react } from "other";',
				'import { type act } from "react";',
				'import { type act as ActType } from "react";',
				'import type { act } from "react";',
				'import type { act as ActType } from "react";',
			),
		).toEqual([]);
	});
});
