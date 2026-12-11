# 04 · Model parameters and assumptions

“N” denotes the one-based [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) cell number. “H” denotes the line number in [docs/index.html](../docs/index.html). All physical values, operating ranges, profiles, maps and distributions are illustrative model assumptions. Derived values follow from those assumptions. Numerical tolerances and plotting settings are implementation choices. The cited textbooks support methods and supply no calibrated project values. See [citation audit](11_References_and_Citations.md).

## Shared thermal and workload inputs

| Parameter | Symbol / variable | Value | Unit | Description | Source |
|---|---|---:|---|---|---|
| Effective thermal capacitance | C / `C`, `thermalCapacity` | 1.0 × 10⁷ | J/K | Constant whole-zone thermal storage, shared by both models. | N6, N12, H579–588, H1107–1109 |
| Idle server heat | P_idle / `P_IDLE`, `idleServerPower` | 10,000 | W | In-zone heat when normalized workload equals zero. | N6, H579–583 |
| Full-load server heat | P_max / `P_MAX`, `maximumServerPower` | 50,000 | W | Upper endpoint in deterministic scenarios. Monte Carlo range below. | N6, N10, H579–583 |
| Cooling capacity | Q_max / `Q_MAX`, `coolingCapacity` | 45,000 default. Web slider 20,000–60,000 in 1,000 W increments | W thermal | Global capacity for 2D and zone capacity for lumped case. Disabled by omission of the cooling term for the lumped analytical/zero-heat checks. | N6, N8, H385, H591–595, H693–700, H1167–1173 |
| Cooling gain | K_cool / `K_COOL`, `coolingResponse` | 10,000 | W/K | Gain above local or lumped setpoint. Monte Carlo range below. | N6, N10, H579–584, H1227–1253 |
| Cooling setpoint | T_set / `T_SET`, `setpointTemperature` | 297.15 (24 °C). Web 2D only 288.15–308.15 in 0.5 K increments | K | Same default in both modes. Fixed in notebook cases and browser Single-Zone mode. | N6, N12, H394, H579–601, H857–881, H1174–1176 |
| Passive conductance | UA / `UA`, `passiveConductance` | 1,000 | W/K | Whole-zone passive conductance held fixed in all cases. | N6, H579–588 |
| Ambient temperature | T_amb / `T_AMB`, `ambientTemperature` | 293.15 (20 °C). Web range 288.15–308.15 in 0.5 K increments | K | Constant within a case. Monte Carlo range below. | N6, N10, N12, H376, H839–865, H1177–1179 |
| Initial state | T₀ / `T_INITIAL`, `S_INITIAL_FIELD`, `initialTemperature` | 293.15 (20 °C) | K | Uniform initial state for the main experiments. Fixed at 20 °C in the browser and Monte Carlo even when ambient differs. | N6, N9–10, N12, H579–595, H682–700 |
| Workload | u / `workload` | 0–1, default 1 in the browser. UI 0–100 with increment 1 | fractional or % | Prescribed input. The browser and spatial notebook cases use a constant per run. The lumped notebook accepts a finite 1D sequence with at least one value. | N6, N9–10, N12, H367, H839–865, H1167–1170 |
| Unit conversions | Display conversion | 273.15, 1000, 3600, 3,600,000 | K offset, W/kW, s/h, J/kWh | °C = K − 273.15, plus conversion of heat rates, time and integrated thermal energy. | N10, N14, H948–957, H1528–1530 |

## Temporal, spatial and experiment settings

| Parameter | Symbol / variable | Value | Unit | Description | Source |
|---|---|---|---|---|---|
| Base time step | Δt / `DT`, `S_DT`, `timeStep` | 10.0 | s | Notebook lumped solver accepts a positive finite override. Spatial solver also checks divisibility and its local bound. Web step is fixed. | N6, N12, H579–589, H682–691 |
| Main fixed runs | `fixed_duration_s`, `S_EXP_DURATION_S`, `duration` | 86,400 = 24 h, 8,640 updates, 8,641 samples | s, count | Both web modes, four web comparison cases, five fixed single-zone cases and each main spatial run. Fixed workloads and Phase 5.4 workloads are 0, 25, 50, 75, 100%. | N10, N14, N16, N18, N21, N23, H587, H689, H1657–1666 |
| Changing load | `stage_levels`, `stage_duration_s` | 25, 75, 100, 50%. 7,200 s each and 28,800 s total | %, s | 720 updates/stage, 2,880 updates/run, 2,881 samples. Monte Carlo uses the same schedule. | N9–10 |
| Lumped verification | `verification_duration`, `verification_workload` | 21,600 s at 50%. Δt = 10 and 5 s, with a supplementary 0.1 s reference | s, %, s | 2,160/4,320/216,000 steps respectively. Analytical loop and limiting case use 10 s. Limiting case specifies 0 W and no cooling. | N8, THEORY.md 84–104, audit supplement |
| Spatial smoke and rejection cases | `S_TEST_WORKLOAD`, `S_TEST_RUN`, `S_CAPACITY_RUN` | 65%, 20 s smoke test, 10 s capped test and rejected 1,000 s step | %, s | 36,000 W at 65%. Test fields start at ambient, T_set + 1 K, T_set + 10 K or T_set + 1.5 K depending on the test. | N12 |
| Spatial refinement | `S_V_REFINE` | 3,600 s at 50% and 100%, with Δt = 10, 5 and 2.5 s | s, s, % | 360, 720, 1,440 updates. Uniform maps. Initial temperature 297.65 K in uncapped runs and 307.15 K in capped runs. One-step comparison uses 65%, 298.65 K. | N13 |
| Room extent and area | Lx, Ly, A / `S_LX`, `S_LY`, `S_AREA` | 30 × 20 m, 600 m² | m, m² | Rectangular depth-averaged plane. No depth dimension is modelled. | N11–12, H682–687 |
| Grid shape and cell size | Nx, Ny, Δx, Δy, a / `S_NX`, `S_NY`, `S_DX`, `S_DY`, `S_CELL_AREA` | 30 × 20 cells (600 total), each 1 × 1 m and 1 m² | columns × rows, cells, m × m, m² | Array indexing is row, column. Centres range from 0.5 to 29.5 m in x and 0.5 to 19.5 m in y. | N12, H682–687, H1102–1135 |
| Areal thermal capacity | C_A / `S_C_A`, `spatialArealCapacity` | 10⁷ ÷ 600 ≈ 16,666.666666666668 | J/(m² K) | Derived from C and floor area. | N12, H1107–1109 |
| Effective diffusivity | α_eff / `S_ALPHA_EFF`, `diffusivity` | 1.0e−4 default. Values 2.5e−5, 5.0e−5, 1.0e−4, 2.0e−4, 5.0e−4 in Phase 5.3 | m²/s | Effective in-plane transport parameter. Browser value is fixed. | N12, N18, H682–691 |
| Areal conductivity | K_A / `S_K_A`, `conductivityAreal` | α_eff × C_A ≈ 1.666666666666667 at baseline | W/K | Recomputed when the notebook varies diffusivity. | N12, N18, N21, N23, H1217–1221 |
| Uniform server/cooling map | w / `S_UNIFORM_SERVER_WEIGHTS`, `S_UNIFORM_COOLING_WEIGHTS` | 1/600 per cell | dimensionless | Equal share across all 600 cells. | N12, H745–748 |
| Localized server map | `S_RACK_MASK`, `S_LOCAL_SERVER_WEIGHTS` | 100 cells at 1/100 each | dimensionless | Half-open zero-based rows 5:15, columns 4:9 and 21:26, 50 cells per rectangle. Elsewhere zero. | N12, H750–765 |
| Localized cooling map | `S_COOLING_MASK`, `S_LOCAL_COOLING_WEIGHTS` | 40 cells at 1/40 each | dimensionless | Columns 0 and 29, all 20 rows. Elsewhere zero. | N12, H789–796 |
| Spatial lateral condition | Outward diffusive flux | 0 on four edges | W/m of depth-averaged boundary | No exterior neighbour contribution. Passive exchange remains a distributed term. | N11–12, H1112–1135, H1255–1260 |
| Distribution tests | Phase 5.1, 5.2 | 100% workload. Uniform vs localized source at uniform cooling, then uniform vs localized cooling at localized source | % | Default diffusivity and all remaining shared settings. | N14, N16 |
| Combined settings | `S_COMBINED_CASES` | (50%, 1.0e−4), (75%, 1.0e−4), (100%, 1.0e−4), (100%, 2.0e−4), (100%, 5.0e−4) | %, m²/s | Both maps localized, cases A–E. | N23 |
| Web comparison settings | `SPATIAL_BASELINE` | 100%, 20 °C ambient and initial, 24 °C setpoint, 45 kW capacity, 1.0e−4 m²/s | mixed | Four map combinations. Live slider settings do not feed the comparison. | H682–700, H1832–1850 |
| Checkpoints and scheduling | `S_VIS_TARGET_HOURS`, `STEPS_PER_FRAME` | 0, 6, 12 and 24 h, with 5 steps/frame | h, count | Browser also tests the first 10 s update. Live heatmap colour scale is 15–35 °C. Comparison scale spans four final fields. | N25, H702–730, H826, H1441–1457, H1749–1772 |

## Monte Carlo

| Parameter | Symbol / variable | Value | Unit | Description | Source |
|---|---|---|---|---|---|
| Replication count and seed | `MC_REPLICATIONS`, `MC_SEED` | 500, 2026 | count, seed | NumPy default_rng. Second 500-run batch with identical seed checks reproducibility. | N10 |
| Full-load heat | sampled P_max | Uniform(45,000, 55,000) | W | Independent ±10% range. | N9–10 |
| Ambient | sampled T_amb | Uniform(291.15, 295.15), i.e. 18–22 °C | K | Independent ±2 K range. Initial state remains fixed. | N9–10 |
| Cooling gain | sampled K_cool | Uniform(9,000, 11,000) | W/K | Independent ±10% range. Capacity fixed. | N9–10 |
| Summary settings | `ddof`, z, bins | 1, 1.96, 20 | dimensionless, count | Sample standard deviation, normal-approximation multiplier for the mean CI, and bins per histogram. | N10 |

## Numerical tolerances

| Parameter | Symbol / variable | Value | Unit | Description | Source |
|---|---|---|---|---|---|
| Lumped analytical test | `analytical_error_bound` | 0.0055218731732880029 + 1e−12 | K | Derived conservative bound plus absolute allowance. | N8, audit supplement |
| Lumped alignment and agreement | `np.allclose`, `convergence_tolerance` | NumPy defaults for time alignment and 0.01 for temperature agreement | s for aligned values, K for agreement | Compare 10 s versus 5 s samples over 6 h. | N8 |
| Zero-heat case | `np.allclose` | atol 1e−12, rtol 0 | K | All samples remain at ambient. | N8 |
| Spatial duration divisibility and stability | `S_simulate` | 1e−10 abs on duration/step from nearest integer. Step ≤ limit × (1+1e−12) | dimensionless, s | Base step ≤ 666.6666666666666 s (uniform), ≈64.516129 s (edge-only), with a layout- and diffusivity-dependent bound. Browser compares directly. | N12, N18, N23, H1291–1315, H1355–1383 |
| Map normalization | `S_validate_weights`, `validateSpatialWeights` | Notebook rtol 1e−12 and atol 1e−12. Browser abs 1e−12 | dimensionless | Shape, finite nonnegative weights and sum to 1. | N12, H767–787 |
| Notebook spatial capacity and activation | `Q_MAX`, `np.isclose` | Solver cap × (1+1e−12). Near-cap flags use rtol 1e−12 and atol 1e−9 where set. Activation uses request > cap × (1+1e−12) | W | Near-cap reporting and actual request scaling are distinct. | N12–14, N16, N18, N21, N23 |
| Notebook diffusion, balance, uniform field | `S_V_TOL_K` and related checks | Uniform zero atol 1e−14, integrated diffusion <1e−10, rate agreement rtol 1e−12 and atol 1e−9, and one-step error ≤1e−10 | K/m² or W/m², W, W, K | Zero gradients, conservation and lumped/spatial comparison. Spatial basic operator test also checks the unscaled area sum against 1e−10 K. | N12–13 |
| Spatial experiment field checks | Hotspot and baseline tolerances | 1e−10 tied hotspot K with rtol 0 in Phases 5.2–5.5, 1e−10 baseline max field K, and Phase 5.1 localized range >1e−6 K | K | Phase 5.1 uniform `allclose` sets atol 1e−10 and uses NumPy default rtol. | N14, N16, N18, N21, N23 |
| Spatial energy and refinement sanity | Residual scale, bounds | 1e−10 × case energy scale, with 250 < T < 350 in the two refinement groups | J, K | Phase 4 scale uses max(1 J, absolute stored change, absolute integrated IT). Experiment checks define their scales in the respective cells. | N13, N16, N18, N21, N23 |
| Plot sample alignment | `np.isclose` | atol 1e−9, rtol 0 | s | Exact requested checkpoints at recorded sample times within floating-point tolerance. | N25 |
| Browser Single-Zone reference | `VALIDATION_REFERENCE` | 28.18 °C and 41.82 kW thermal, each with ±0.02 tolerance | °C, kW thermal | Approximate notebook comparison tolerances. | H597–601, H2389–2409 |
| Browser spatial reference and checks | `SPATIAL_TOLERANCES` | 1e−8 field and checkpoint, 1e−6 final heat rate and capacity allowance, 0.05 energy, and 1e−8 diffusion | K, W, J, W | Full-precision embedded values in the [results section](07_Experimental_Design_and_Results.md#hardcoded-browser-references). | H702–727, H1272–1276, H1332–1384, H2111–2248 |
| Browser hotspot and capacity display | `findHotspotLocations`, capacity status | ≤1e−9 from maximum. Capacity status reached if peak ≥ cap − 1e−8 | K, W | Hotspot tolerance applies across the current or comparison field. | H948–962, H1461–1487, H1907–1938 |
