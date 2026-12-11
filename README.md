# Hotel Booking Lab

An interactive Monte Carlo overbooking laboratory for hospitality revenue management. Built around the five-sheet MBA workbook blueprint (`Inputs`, `Daily`, `Trials`, `Results`, `Checks`), it helps a hotel revenue manager decide how many nightly reservations to accept given room rates, cancellation and no-show behavior, relocation costs, and walk-risk limits.

## Setup & Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Scripts
- `npm run dev` — Start the Vite development server on port 3000
- `npm run build` — Production bundle build
- `npm run lint` — TypeScript type check (`tsc --noEmit`)
- `npm test` — Run the Vitest engine, boundary, and Excel round-trip test suite

## Architecture

- **Pure Simulation Engine (`src/engine/`)**
  - `math.ts` — Acklam inverse normal CDF (`NORM.S.INV`), log-safe inverse binomial (`CRITBINOM`), `PERCENTILE.INC`, Wilson score confidence interval, and coordinate-hashed `SplitMix32` uniform draw generator.
  - `draws.ts` — Builds `DrawSet` buffers from uploaded Excel workbook draws (extending deterministically with seeded draws if trials or period length exceed the workbook dimensions) or from an independent seeded stream.
  - `simulator.ts` — Evaluates every candidate cap plus the physical-capacity status quo on identical random draws, and computes single-trial night-by-night paths for **Follow One Night**.
  - `presets.ts` — Workbook defaults, 6 editable presets, input validation, and live edit-impact explanations.
  - `excel.ts` — SheetJS parser/validator and 5-sheet `.xlsx` exporter.
- **Web Worker (`src/worker/simulation.worker.ts`)** — Executes multi-trial Monte Carlo sweeps off the main thread while caching active draw sets so pricing, threshold, and risk-limit changes recalculate responsively.
- **Interface (`src/components/`, `src/App.tsx`)** — Results Dashboard, Follow One Night walkthrough, Quick Demos for classroom presentation, and Workbook Blueprint / XLSX import & export.

## Excel Integration

Because `Hotel_Monte_Carlo_Editable.xlsx` is not bundled at runtime in the browser sandbox, the app starts in **Independent simulation** mode (explicitly labeled as such) using deterministic seeded uniform draws.

To match an Excel workbook exactly:
1. Open the **Workbook** tab (or click **Import Workbook** in the top bar).
2. Upload `Hotel_Monte_Carlo_Editable.xlsx`.
3. The parser validates all five required sheets (`Inputs`, `Daily`, `Trials`, `Results`, `Checks`), checks that every stored uniform draw lies in `[0, 1]`, extracts assumptions and stored draws, and switches the draw badge to **Original Excel draws**.
4. Changing prices, thresholds, or risk tolerances reuses the locked draw set without silently regenerating random numbers. You can also export a 5-sheet `.xlsx` snapshot of any run.

## Verified Checks & Tests

All checks in `src/engine/__tests__/simulation.test.ts` pass (`npm test`):
- Inverse normal CDF (`NORM.S.INV`) and inverse binomial (`CRITBINOM`) accuracy, including 0% and 100% edge cases and large-`n` log-space stability.
- Wilson score confidence interval and tolerance-crossing detection.
- Walk threshold boundary rule: exactly 3 walks is **not** a breach at threshold 3, becomes a breach at threshold 2, and leaves arrivals, walks, and net revenue unchanged.
- Strict `<` qualification rule: a policy at exact tolerance is infeasible; 0% tolerance triggers the `"No cap meets this risk limit"` state.
- Tie-breaking in favor of the lower booking cap.
- Determinism and draw lock across price changes (with elasticity off vs. on) and walk-cost multipliers.
- Correlated disruption scenario: single period Bernoulli draw applying both disruption no-show rate and 150% partner-room cost multiplier exclusively on affected nights while leaving transport unchanged.
- Classroom scenario shifts on 1,000-trial runs: tightening risk tolerance (10% → 5%), switching to individual-night risk, low no-show (7% → 3%), lower/higher walk-cost presets, and correlated disruption.
- Five-sheet `.xlsx` export, validation, rejection of missing sheets or out-of-range draws, and bit-identical round-trip simulation parity.
