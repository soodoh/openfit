import { describe, expect, it } from "vitest";
import { object } from "zod";
import {
	bodyWeightPairRule,
	bodyWeightRequestFields,
	isBodyWeightPair,
	parseBodyWeight,
} from "./body-weight";

describe("parseBodyWeight", () => {
	it.each([
		["80", 80],
		["80.5", 80.5],
		["80,5", 80.5],
		[",5", 0.5],
		[" 180 ", 180],
	])("reads %j as %s", (entry, value) => {
		expect(parseBodyWeight(entry)).toBe(value);
	});

	it.each(["", "   "])("reads the blank %j as unknown", (entry) => {
		expect(parseBodyWeight(entry)).toBeNull();
	});

	it.each(["0", "0,0", "-80", "abc", "80kg", "1e3", "Infinity", "8 0"])(
		"rejects %j",
		(entry) => {
			expect(parseBodyWeight(entry)).toBeUndefined();
		},
	);
});

describe("the body weight request rule", () => {
	const schema = object(bodyWeightRequestFields).refine(
		isBodyWeightPair,
		bodyWeightPairRule,
	);

	it.each([
		{ request: "neither field", body: {} },
		{
			request: "a weight in kg",
			body: { bodyWeight: 80.5, bodyWeightUnit: "kg" },
		},
		{
			request: "a weight in lb",
			body: { bodyWeight: 180, bodyWeightUnit: "lb" },
		},
		{
			request: "both cleared",
			body: { bodyWeight: null, bodyWeightUnit: null },
		},
	])("accepts $request", ({ body }) => {
		expect(schema.safeParse(body)).toEqual({ success: true, data: body });
	});

	it.each([
		{ request: "a weight without a unit", body: { bodyWeight: 80 } },
		{ request: "a unit without a weight", body: { bodyWeightUnit: "kg" } },
		{
			request: "a cleared weight that keeps its unit",
			body: { bodyWeight: null, bodyWeightUnit: "kg" },
		},
		{
			request: "a cleared unit that keeps its weight",
			body: { bodyWeight: 80, bodyWeightUnit: null },
		},
		{ request: "only a cleared weight", body: { bodyWeight: null } },
		{ request: "only a cleared unit", body: { bodyWeightUnit: null } },
		{ request: "zero", body: { bodyWeight: 0, bodyWeightUnit: "kg" } },
		{
			request: "a negative weight",
			body: { bodyWeight: -1, bodyWeightUnit: "kg" },
		},
		{
			request: "an infinite weight",
			body: { bodyWeight: Number.POSITIVE_INFINITY, bodyWeightUnit: "kg" },
		},
		{
			request: "a weight that is not a number",
			body: { bodyWeight: Number.NaN, bodyWeightUnit: "kg" },
		},
		{
			request: "a weight sent as text",
			body: { bodyWeight: "80", bodyWeightUnit: "kg" },
		},
		{
			request: "another unit",
			body: { bodyWeight: 80, bodyWeightUnit: "Body Weight" },
		},
	])("rejects $request", ({ body }) => {
		expect(schema.safeParse(body).success).toBe(false);
	});
});
