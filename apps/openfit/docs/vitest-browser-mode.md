# Vitest browser mode

Component and route tests run in the `unit-browser` Vitest project (Playwright Chromium) through `vitest-browser-react`. `render()` returns Playwright-style locators, not DOM elements, so several Testing Library habits fail. Check here when a browser test fails in a way the code doesn't explain.

## Locator API

- `render()` and `renderHook()` are async: `await` them.
- `screen.getByRole()`, `getByTestId()`, `getByText()`, `getByLabelText()` and `getByPlaceholder()` work.
- Multiple matches: `screen.getByRole(...).all()`, not `getAllByRole()` or `getAllByText()`.
- Absence: `expect.element(screen.getByText(...)).not.toBeInTheDocument()`, not `queryBy*`. Lint rejects one non-retrying form in `*.test.tsx`: `expect(locator.elements()).toHaveLength(0)` checks once and never retries.
- Display value: find the control by role or label, then `await expect.element(locator).toHaveValue(…)` or `.toHaveDisplayValue(…)` (for a `<select>`, the option's visible text).
- Locators have no `.parentElement` or `.closest()`: scope with a parent locator, such as `screen.getByRole("listitem").filter({ hasText: "…" }).getByRole("button")`.
- Raw DOM, when a matcher won't do: `locator.element()`.
- A failing `expect.element` waits for the whole test timeout; to fail sooner while iterating, pass `--testTimeout=3000`.

## Pitfalls

| Symptom                                                                                            | Fix                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `screen.getByText("…")` can't find text that is on the page                                        | It matches an element's whole text. Text sitting beside a sibling element (common in mocks such as `<div>{label}<button>…</button></div>`) can't be found; wrap it in its own element.                                                                                                           |
| `toHaveTextContent` fails on a RegExp or partial string although the received text visibly matches | `toHaveTextContent` compares the exact full text. For partial text or a RegExp, use `await expect.element(locator).toMatchTextContent(…)`.                                                                                                                                                       |
| `dayjs is not a function`                                                                          | ESM default-import interop: `import dayjs from "dayjs"`.                                                                                                                                                                                                                                         |
| Can't spy on an ESM export                                                                         | Browser-mode limitation: mock the module with `vi.mock` (`vi.hoisted` for shared state) or restructure the test.                                                                                                                                                                                 |
| `userEvent.pointer` not a function                                                                 | Use `userEvent.click()` or `locator.click()`.                                                                                                                                                                                                                                                    |
| A dnd-kit drag never drops after earlier tests in the file                                         | `page.viewport()` resolves a frame before its `resize`, which cancels a dnd-kit drag. Wait one animation frame before pressing, as `drag()` in `src/test/routine-day.tsx` does.                                                                                                                  |
| `The current testing environment is not configured to support act(...)`                            | `vitest-browser-react` enables `IS_REACT_ACT_ENVIRONMENT` only inside its own `act` wrapper. In hook tests, destructure `act` from `await renderHook(...)` and `await act(...)`; in component tests, use `await vi.advanceTimersByTimeAsync(...)` and retrying `expect.element(...)` assertions. |
