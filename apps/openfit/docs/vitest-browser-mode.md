# Vitest browser mode

Component and route tests run in the `unit-browser` Vitest project (Playwright Chromium) through `vitest-browser-react`. `render()` returns Playwright-style locators, not DOM elements, so several Testing Library habits fail. Check here when a browser test fails in a way the code doesn't explain.

## Locator API

- `render()` and `renderHook()` are async: `await` them.
- `screen.getByRole()`, `getByTestId()`, `getByText()` and `getByLabelText()` work.
- Multiple matches: `screen.getByRole(...).all()`, not `getAllByRole()` or `getAllByText()`.
- Absence: `expect.element(screen.getByText(...)).not.toBeInTheDocument()`, not `queryBy*`. Lint enforces this for `*.test.tsx`: `expect(locator.elements()).toHaveLength(0)` is an error because it checks once and never retries.
- Placeholder: `page.getByPlaceholder()` from `@vitest/browser/context`.
- Display value: `page.locator('input[value="..."]')`.
- Locators have no `.parentElement` or `.closest()`: scope with a parent locator or a `page.locator()` CSS selector.
- Raw DOM, when a matcher won't do: `locator.element()`.

## Pitfalls

| Symptom                                                                   | Fix                                                                                                                                                                                    |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `screen.getByText("…")` can't find text that is on the page               | It matches an element's whole text. Text sitting beside a sibling element (common in mocks such as `<div>{label}<button>…</button></div>`) can't be found; wrap it in its own element. |
| `toHaveTextContent(/…/)` fails although the received text visibly matches | Assert on `locator.element().textContent` with `toContain(…)`.                                                                                                                         |
| `dayjs is not a function`                                                 | ESM default-import interop: `import dayjs from "dayjs"`.                                                                                                                               |
| `dayjs.duration is not a function`                                        | The plugin isn't loaded where the test imports the component; format with a helper that doesn't need it.                                                                               |
| Can't spy on an ESM export                                                | Browser-mode limitation: mock the module with `vi.mock` (`vi.hoisted` for shared state) or restructure the test.                                                                       |
| `userEvent.pointer` not a function                                        | Use `userEvent.click()` or `locator.click()`.                                                                                                                                          |
| A dnd-kit drag never drops after earlier tests in the file                | `page.viewport()` resolves a frame before its `resize`, which cancels a dnd-kit drag. Wait one animation frame before pressing, as `drag()` in `src/test/routine-day.tsx` does.        |
