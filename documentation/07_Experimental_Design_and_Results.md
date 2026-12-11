# 07 · Experimental design and results

All temperatures and heat rates below are simulated. The [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) contains saved code outputs for cells 8, 10, 12, 13 and 14, and explanatory Markdown values for later spatial experiments. A fresh local Jupyter execution reproduced the saved displayed results and generated new output for the cells 16, 18, 21, 23 and 25 that had no saved execution output. A separate fresh calculation extracted additional values from the notebook arrays. Browser results come from executing the simulation code in Chrome. Embedded web reference literals are also listed. See [complete cell output](evidence/notebook_fresh_execution.txt), [additional calculations](evidence/notebook_supplementary_calculations.txt) and [reproducibility](12_Installation_and_Reproducibility.md).

## Single-Zone deterministic experiments

The five fixed scenarios isolate workload using identical ambient and initial temperatures of 20 °C, 24 °C setpoint, 45 kW thermal capacity and the shared parameters. Each runs 24 h at 10 s with 8,640 updates. The changing scenario runs 8 h and 2,880 steps, with 25%, 75%, 100%, 50% load in successive two-hour stages. Each step uses left-endpoint load and temperature. The reported average is an arithmetic mean over all stored cooling samples, including the endpoint. Notebook cells 6, 9 and 10.

| Scenario | Maximum T (°C) | Peak cooling (kW thermal) | Average cooling (kW thermal) | Final T (°C), additional | Final cooling (W), additional | Integrated cooling (J), additional |
|---|---:|---:|---:|---:|---:|---:|
| 0% | 24.55 | 5.45 | 5.07 | 24.5454545455 | 5454.54545452 | 438464774.362 |
| 25% | 25.45 | 14.55 | 14.02 | 25.4545454545 | 14545.4545454 | 1211063121.98 |
| 50% | 26.36 | 23.64 | 23.00 | 26.3636363636 | 23636.3636363 | 1986887297.2 |
| 75% | 27.27 | 32.73 | 31.98 | 27.2727272727 | 32727.2727272 | 2763419952.78 |
| 100% | 28.18 | 41.82 | 40.97 | 28.1818181818 | 41818.1818182 | 3540223191.51 |
| Changing | 28.18 | 41.82 | 26.31 | 26.3642686178 | 23642.6861777 | 757702002.317 |

The first three results columns preserve the precision of the saved cell 10 table, also reproduced in the fresh run. The additional columns use the fresh arrays and left-endpoint integration of cooling rate. Minimum temperature was 20 °C in all six cases. At 100%, IT heat was 50 kW and final and peak cooling agreed at the displayed precision, below the 45 kW cap. At 0%, 10 kW idle heat still required cooling. In the changing case, the peak occurred at the 6 h boundary, when the 100% stage ended. Cooling then fell toward the 50% response as the thermal state cooled.

Figures from cell 10, regenerated in the audit, include [fixed-workload temperature](evidence/notebook_fig01_fixed_temperature.png), [changing-workload temperature](evidence/notebook_fig02_changing_temperature.png) and [changing-workload cooling](evidence/notebook_fig03_changing_cooling.png). The existing notebook has no analytical-solution or time-step comparison figure (cell 9).

## Single-Zone Monte Carlo

Cell 10 ran 500 replications of the same changing workload, each with 2,880 steps and a fixed 293.15 K initial zone temperature. The three independent uniform inputs were maximum server heat (45,000–55,000 W), ambient (291.15–295.15 K) and cooling gain (9,000–11,000 W/K), sampled with seed 2026. The same-seed repeat is a reproducibility check of the same 500 results. The statistics use the per-replication peaks. The 95% normal-approximation CI is for the estimated mean under the assumed input distributions.

| Outcome | Mean | Sample SD | Minimum | Maximum | Approx. 95% mean CI |
|---|---:|---:|---:|---:|---|
| Peak zone temperature (°C) | 28.266 | 0.452 | 27.328 | 30.088 | [28.227, 28.306] |
| Peak delivered cooling (kW thermal) | 41.798 | 2.587 | 35.446 | 45.000 | [41.572, 42.025] |

These are saved cell 10 values reproduced to displayed precision. Supplemental analysis found 83/500 peaks at the thermal cap (16.6%). Capacity truncates the delivered-cooling distribution. The assumed ranges and independence govern these summaries, so they give no facility-specific interval or probability. See [temperature histogram](evidence/notebook_fig04_mc_temperature.png), [cooling histogram](evidence/notebook_fig05_mc_cooling.png) and [500 sampled inputs and paired peaks](evidence/notebook_monte_carlo.csv).

## 2D Spatial notebook experiments

Each group uses 24 h, 8,640 updates at 10 s, 8,641 samples, 20 °C initial and ambient temperatures, a 24 °C setpoint, a 45 kW global capacity and a 30 × 20 grid. Unless varied, diffusivity is 1.0e−4 m²/s. All five groups had finite outputs, and the cap was never activated in these experiments. The labelled hotspot coordinates use zero-based (row, column). The recurring four rack maxima across localized-source runs were at (9,6), (9,23), (10,6), (10,23), centred at (6.5,9.5), (23.5,9.5), (6.5,10.5), (23.5,10.5) m in (x,y). Phases 5.2–5.5 explicitly report ties. Phase 5.1 reports only the first maximum. The [final-field data](evidence/notebook_final_fields.csv) retain all 600 cells for each of 19 runs.

### 5.1 · Server heat placement

Cell 14 held workload at 100% and cooling uniform while changing the server map. Both cases generated 50,000.000 W and 4,320,000,000.000 J of IT heat. The main values below are from cell 14 saved output, reproduced in the local run. Peak cooling and residual were additionally calculated from the fresh arrays.

| Server map | Final mean/max/min (°C) | Range (°C) | Final cooling (W) | Integrated cooling (J) | Final passive (W) | Integrated passive (J) |
|---|---|---:|---:|---:|---:|---:|
| Uniform | 28.181818 / 28.181818 / 28.181818 | 0.000000 | 41818.182 | 3540223191.513 | 8181.818 | 697958626.667 |
| Localized | 25.888087 / 50.885434 / 20.005662 | 30.879772 | 44111.882 | 3761930221.952 | 5888.087 | 499188903.153 |

First maxima were (0,0), centre (0.5,0.5) m, in the uniform field and (9,6), centre (6.5,9.5) m, in the localized field. Peak cooling was 41818.18181815629 W and 44111.88187058891 W, respectively. Supplemental stored energies were 81818181.81815629 J and 58880874.89567965 J. Left-endpoint residuals were −0.0016870498657226562 J and 3.337860107421875e−6 J using stored − IT + cooling + passive. The different mean reflects different local above-setpoint temperatures and hence different cooling. [Shared-scale time heatmaps](evidence/notebook_spatial_51_source_over_time.png).

### 5.2 · Cooling placement

Cell 16 fixed the localized server map at 100% workload and changed only the cooling map. Cell 17 records narrative results. These table values come from fresh cell 16 code output. Both runs had 50,000.000 W and 4,320,000,000.000 J IT heat, capacity factor 1.00000000 throughout, and 0/8,641 sampled states over the capacity threshold.

| Cooling map | Final mean/max/min (°C) | Range (°C) | Final and peak cooling (W) | Integrated cooling (J) | Final passive (W) | Integrated passive (J) | Residual (J) |
|---|---|---:|---:|---:|---:|---:|---:|
| Uniform | 25.888087 / 50.885434 / 20.005662 | 30.879772 | 44111.882 | 3761930221.952 | 5888.087 | 499188903.153 | 3.2112002e−06 |
| Edge columns | 69.921116 / 294.062561 / 20.063118 | 273.999443 | 71.121 | 3482071.115 | 49921.116 | 3817306768.953 | 2.2053719e−06 |

The four rack maxima persist. Cooling is requested only by served cells. The edge cells have limited exposure to the concentrated heat under the assumed transport and no direct cooling is assigned to interior rack cells. The high hotspot is physically implausible as a facility operating temperature. [Shared-scale time heatmaps](evidence/notebook_spatial_52_cooling_over_time.png).

### 5.3 · Effective diffusivity

Cell 18 varied diffusivity alone at 100% workload with localized server heat and uniform cooling. Cell 19 contains Markdown results. The gradient measures combine absolute adjacent-cell differences divided by cell spacing across both axes. The table reports the root mean square of all those face gradients and the largest magnitude. The table uses fresh cell 18 output. Every run had 50,000.000 W and 4,320,000,000.000 J IT heat and 20.000000 °C minimum over the full run. The full-run maxima equal the corresponding final maxima at displayed precision. All capacity factors were 1.0 and the four rack cells remained the maxima. The baseline diffusivity field matched Phase 5.1 with 0 K maximum difference.

| Diffusivity (m²/s) | Final mean/max/min (°C) | Range / spatial SD (°C) | RMS / max gradient (K/m) | Final request and delivery (W) | Integrated cooling (J) | Final passive (W) | Step limit (s) | Energy residual (J) |
|---:|---|---|---|---:|---:|---:|---:|---:|
| 2.50e−05 | 25.611548 / 50.908540 / 20.000005 | 30.908535 / 11.220349 | 6.014855 / 26.174126 | 44388.435 | 3787317115.917 | 5611.548 | 833.333333 | −9.37283e−06 |
| 5.00e−05 | 25.703534 / 50.905265 / 20.000266 | 30.905000 / 11.051530 | 5.771592 / 25.184949 | 44296.445 | 3778400527.901 | 5703.534 | 769.230769 | −3.94136e−06 |
| 1.00e−04 | 25.888087 / 50.885434 / 20.005662 | 30.879772 / 10.748434 | 5.366765 / 23.476513 | 44111.882 | 3761930221.952 | 5888.087 | 666.666667 | 3.2112e−06 |
| 2.00e−04 | 26.258569 / 50.787202 / 20.059356 | 30.727846 / 10.232183 | 4.767206 / 20.830958 | 43741.390 | 3729282356.296 | 6258.569 | 526.315789 | −1.04308e−07 |
| 5.00e−04 | 26.944896 / 50.175895 / 20.494496 | 29.681398 / 9.164861 | 3.799208 / 16.264651 | 43055.093 | 3666436214.293 | 6944.896 | 322.580645 | 3.12924e−07 |

Energy tolerance was 0.432 J per case. Greater diffusivity smoothed gradients and reduced maxima and range while raising the mean here. These trends are specific to the assumed maps and parameters. [Diffusivity curves](evidence/notebook_spatial_53_diffusivity_summary.png).

### 5.4 · Spatial workload sweep

Cell 21 varied workload at baseline diffusivity with localized server heat and uniform cooling. Table values are fresh code output, with narrative results in cell 22. Final and peak capacity use agreed at the printed precision. Full-run minimum was 20.0000 °C and the full-run maxima equalled final maxima at printed precision. The four rack hotspot cells stayed fixed. The full-load final field matched Phase 5.1 with 0 K difference.

| Load | IT heat (W) | Final mean/max/min (°C) | Range / SD (°C) | Final requested and delivered (W) | Cooling energy (MJ) | Passive final (W) | Final/peak use (%) |
|---:|---:|---|---|---:|---:|---:|---:|
| 0% | 10000.0 | 22.0075 / 29.0855 / 20.0031 | 9.0825 / 3.1658 | 7992.48 | 676.781 | 2007.48 | 17.76 |
| 25% | 20000.0 | 23.0801 / 34.5359 / 20.0044 | 14.5314 / 5.0493 | 16919.91 | 1438.536 | 3080.06 | 37.60 |
| 50% | 30000.0 | 24.0161 / 39.9857 / 20.0049 | 19.9809 / 6.9408 | 25983.90 | 2212.673 | 4016.07 | 57.74 |
| 75% | 40000.0 | 24.9521 / 45.4356 / 20.0053 | 25.4303 / 8.8423 | 35047.89 | 2987.239 | 4952.08 | 77.88 |
| 100% | 50000.0 | 25.8881 / 50.8854 / 20.0057 | 30.8798 / 10.7484 | 44111.88 | 3761.930 | 5888.09 | 98.03 |

| Load | IT energy (J) | Integrated passive (J) | Residual (J) | Tolerance (J) |
|---:|---:|---:|---:|---:|
| 0% | 864000000.000 | 167144199.101 | 4.85033e−06 | 0.0864 |
| 25% | 1728000000.000 | 258663278.168 | −1.86265e−07 | 0.1728 |
| 50% | 2592000000.000 | 339166661.500 | 2.83122e−07 | 0.2592 |
| 75% | 3456000000.000 | 419240515.912 | −1.06543e−06 | 0.3456 |
| 100% | 4320000000.000 | 499188903.153 | 3.2112e−06 | 0.432 |

The slope of IT heat follows the chosen linear input law. The least-squares line for the five final maxima had displayed R² = 1.00000000, with residuals −2.094078e−04, 2.094077e−04, 1.047039e−04, 2.817302e−11, and −1.047039e−04 °C. That precision describes the tested grid of workloads under one configuration. [Final fields](evidence/notebook_spatial_54_workload_fields.png) and [mean and maximum curves](evidence/notebook_spatial_54_workload_summary.png).

### 5.5 · Workload and diffusivity with localized heat and cooling

Cell 23 uses five combinations with both maps localized. Cell 24 records the narrative results. A–C fix baseline diffusivity and vary workload. C–E fix full load and vary diffusivity. Case C repeats the edge-only case in Phase 5.2 and matches every final cell to 0 K difference in the run. All five had factor 1.000000 throughout, zero capacity-active samples, a 20.000 °C full-run minimum and full-run maxima agreeing with their final maxima at the reported three decimals. The rack hotspot coordinates were the same in all five cases.

| Case | Load / diffusivity (m²/s) | Step limit (s) | Final mean/max/min (°C) | Range / SD (°C) | IT (W) | Final requested and delivered (W) | Final/peak use (%) |
|---|---|---:|---|---|---:|---:|---:|
| A | 50% / 1.0e−04 | 64.516 | 49.9947 / 184.4401 / 20.0379 | 164.4022 / 49.6232 | 30000.0 | 0.00 | 0.00 |
| B | 75% / 1.0e−04 | 64.516 | 59.9706 / 239.2521 / 20.0505 | 219.2016 / 66.1738 | 40000.0 | 22.98 | 0.05 |
| C | 100% / 1.0e−04 | 64.516 | 69.9211 / 294.0626 / 20.0631 | 273.9994 / 82.7355 | 50000.0 | 71.12 | 0.16 |
| D | 100% / 2.0e−04 | 62.893 | 69.2481 / 264.3156 / 20.6281 | 243.6875 / 70.6121 | 50000.0 | 745.51 | 1.66 |
| E | 100% / 5.0e−04 | 58.480 | 66.5828 / 207.5409 / 24.0333 | 183.5076 / 51.2516 | 50000.0 | 3413.06 | 7.58 |

| Case | IT energy (J, from prescribed rate × duration) | Cooling energy (MJ) | Passive final (W) / integrated (MJ) | Residual (J) | Tolerance (J) |
|---|---:|---:|---|---:|---:|
| A | 2592000000 | 0.000 | 29994.72 / 2292.053 | 9.53674e−07 | 0.2592 |
| B | 3456000000 | 0.938 | 39970.63 / 3055.356 | 4.17233e−07 | 0.3456 |
| C | 4320000000 | 3.482 | 49921.12 / 3817.307 | 2.20537e−06 | 0.432 |
| D | 4320000000 | 48.790 | 49248.10 / 3778.729 | 1.78814e−07 | 0.432 |
| E | 4320000000 | 248.577 | 46582.80 / 3605.595 | −3.57628e−07 | 0.432 |

At baseline diffusivity, increasing workload amplified the rack maxima. At full load, larger diffusivity spread more heat to the cooling columns, increasing delivered cooling and lowering the simulated hotspot. The edge-only layout kept requested and delivered cooling well below the cap and produced physically implausible hotspot temperatures. [Combined final fields](evidence/notebook_spatial_55_combined_fields.png).

## Browser execution

The audited Chrome run of the default Single-Zone configuration completed 8,640 updates at 10 s with a final and peak temperature of 301.3318181818156 K and peak cooling of 41818.18181815629 W. The comparison panel reported 28.1818 °C and 41.8182 kW thermal. The uniform 2D run completed the same updates with peak cell temperature 301.3318181818156 K and peak cooling 41818.18181815609 W. Its maximum checkpoint error against the embedded reference was 3.240074875066057e−12 K and final field error was 0 K. The [live spatial run evidence](evidence/browser_spatial.json) records the exact metrics.

The browser's four-scenario comparison ran at 100% workload, 20 °C initial and ambient, 24 °C setpoint, 45 kW thermal capacity, 10 s step, 24 h per scenario and default diffusivity. The values below match the displayed precision where practical. The independent [browser comparison capture](evidence/browser_comparison.json) preserves the JavaScript values and hotspot lists. Browser C uses uniform server heat and edge cooling, so it differs from the notebook's Phase 5.5 case C.

| Browser case (server / cooling) | Final mean/max/min (°C) | Range (°C) | Hotspot cells | Peak/final cooling (kW thermal) | Peak use (%) | Numerical status |
|---|---|---:|---|---:|---:|---|
| A (uniform / uniform) | 28.18 / 28.18 / 28.18 | 0.00 | All 600 | 41.82 | 92.93 | PASS |
| B (localized / uniform) | 25.89 / 50.89 / 20.01 | 30.88 | Four rack cells | 44.11 | 98.03 | WARNING — localized model result |
| C (uniform / localized) | 65.08 / 69.99 / 24.49 | 45.50 | 40 cells, columns 14 and 15 in all rows | 4.91 | 10.91 | WARNING — localized model result |
| D (localized / localized) | 69.92 / 294.06 / 20.06 | 274.00 | Four rack cells | 0.07 | 0.16 | WARNING — localized model result |

| Browser case | Integrated IT (kWh thermal) | Integrated active cooling (kWh thermal) | Integrated passive (kWh thermal) | Stored change (kWh thermal) | Residual (J) |
|---|---:|---:|---:|---:|---:|
| A | 1200.000 | 983.395 | 193.877 | 22.727 | −2.113e−03 |
| B | 1200.000 | 1044.981 | 138.664 | 16.356 | −1.729e−06 |
| C | 1200.000 | 112.806 | 961.959 | 125.235 | −2.384e−06 |
| D | 1200.000 | 0.967 | 1060.363 | 138.670 | 1.621e−05 |

All cases completed and passed the capacity and residual checks in HTML lines 1649–1726. A's comparison summary also matched the notebook final mean criterion. B, C and D have an explicit caveat in their UI status because they include localized assumptions. Cases B and D share the four notebook rack locations. Browser hotspot reporting uses the opposite tuple order, (column, row). The comparison heatmaps share a scale from 20.01 to 294.06 °C. [Captured comparison panel](evidence/browser_comparison_panel.png). A live custom spatial trial at setpoint 25 °C with both maps localized completed its internal checks and yielded a maximum of 294.0651277651277 °C, 0.0287 kW peak cooling at display precision, and a residual of 9.059906005859375e−06 J. [Browser controls](evidence/browser_controls.json) and [custom-run evidence](evidence/browser_recovery.json).

### Hardcoded browser references

HTML lines 597–601 embed the lumped approximations 28.18 °C and 41.82 kW thermal with ±0.02 in the respective units. HTML lines 702–727 embed the full-precision spatial literals below. The audit independently reproduced the equivalent Python outputs, with a floating-point difference in the order of subtraction for the net energy and residual. Source of the stored references is stated as the corresponding notebook baseline in cell 34.

| Spatial reference quantity | Hardcoded value | Unit |
|---|---:|---|
| Local step limit | 666.6666666666666 | s |
| Initial field / one-step | 293.15 / 293.2 | K |
| 6 h / 12 h / 24 h uniform statistics | 301.331818181376 / 301.3318181818156 / 301.3318181818156 | K |
| Final IT heat | 50000.000000000015 | W |
| Integrated IT heat | 4320000000.000001 | J |
| Final delivered cooling | 41818.18181815629 | W |
| Integrated cooling | 3540223191.5133343 | J |
| Final passive rate | 8181.818181815628 | W |
| Integrated passive exchange | 697958626.6668234 | J |
| Stored change | 81818181.81815629 | J |
| Integrated net heat | 81818181.81984302 | J |
| Reference residual | −0.0016867369413375854 | J |

The final residual literal is stored with the baseline. The app tests its own absolute residual against 0.05 J and separately compares stored and net energy to the reference. HTML lines 2111–2248. [Verification and validation](08_Verification_and_Validation.md) presents the analytical and refinement experiments, test tolerances and outcomes.
