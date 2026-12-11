# Data Centre Thermal Simulation

**Project documentation and evidence**

The project asks how server load affects data centre cooling requirements. It uses a Single-Zone energy-balance ODE and a 2D depth-averaged thermal model to examine how prescribed IT workload affects temperature and delivered active heat removal. Both use Forward Euler stepping. The 2D model distributes workload-derived heat and temperature-dependent cooling over a 30 m × 20 m, 600-cell grid. The browser implements both models independently of the Python notebook and adds an interactive four-layout comparison. The results use illustrative operating conditions. Facility-calibrated or measured results are unavailable.

Start with the [project README](../README.md) or the [browser user guide](../USER_GUIDE.md). The [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) contains the experiments and saved outputs.

## Main findings

| Investigation | Result | Evidence |
|---|---|---|
| Single-Zone fixed workload | From 0% to 100% workload, the 24 h maximum rose from 24.55 °C to 28.18 °C and peak active cooling from 5.45 to 41.82 kW thermal. | Notebook cell 10 saved output and fresh local run. |
| Single-Zone changing workload | The 25→75→100→50% schedule peaked at 28.18 °C and 41.82 kW thermal, with 26.31 kW thermal average across recorded samples. | Notebook cell 10 saved output and fresh local run. |
| Monte Carlo | In 500 replications, the mean peak temperature was 28.266 °C and mean peak cooling 41.798 kW thermal. Mean CIs were [28.227, 28.306] °C and [41.572, 42.025] kW thermal. | Cell 10 saved output and fresh local run. |
| Spatial server and cooling layout | At full load, uniform heat and cooling yielded a uniform 28.181818 °C field. Localized server heat with uniform cooling yielded 50.885434 °C maximum. Edge-only cooling with the same rack heat produced 294.062561 °C maximum and 71.121 W final active cooling. | Cell 14 saved/fresh and cell 16 fresh with cell 17 narrative. |
| Spatial sensitivity | Higher workload raised final mean and hotspot temperatures. Higher diffusivity reduced the hotspot and temperature range in the tested sweeps. All five combined edge-cooled runs stayed below the global cap. | Cells 18, 21 and 23 fresh, with narrative in cells 19–24 and 29. |
| Browser comparison | Both baseline checks passed. The four-layout comparison completed all four cases. Uniform-server/edge-cooling, the browser-only combination, gave a final maximum of 69.99 °C. Localized cases were marked with an illustrative warning. | Chrome captures and HTML lines 1649–1905, 2111–2248, 2389–2409. |

The isolated analytical Euler comparison had a maximum error of 0.005520492 K at the reported nine decimals. The 10 s versus 5 s active-cooling difference was 0.002777178 K, below 0.01 K, and the zero-heat case remained at ambient. Spatial evidence covers uniform consistency, diffusion conservation, capacity bounds, two time-refinement regimes, energy closure and repeated fields across selected cases. The recorded Chrome runs verified reference agreement and sampled controls and error recovery. The 294 °C result is physically implausible as an operating condition and captures sensitivity to assumed design choices. See the [complete results](07_Experimental_Design_and_Results.md) and [verification register](08_Verification_and_Validation.md).

## Documentation files

| File | Contents |
|---|---|
| [01_Project_Overview.md](01_Project_Overview.md) | Project title, system, contributions and key results. |
| [02_Problem_Definition_and_Objectives.md](02_Problem_Definition_and_Objectives.md) | Industry context, research question, aim, objectives, scope and expected outcomes. |
| [03_Mathematical_Model_and_Theory.md](03_Mathematical_Model_and_Theory.md) | Exact implemented equations, units, discretisation, boundary conditions, stability and analytical checks. |
| [04_Model_Parameters_and_Assumptions.md](04_Model_Parameters_and_Assumptions.md) | Default and alternative settings, scenario inputs, distributions, source locations, and numerical tolerances. |
| [05_Notebook_Implementation.md](05_Notebook_Implementation.md) | All 35 cells, dependencies, result provenance and saved output status. |
| [06_Web_Application_Architecture.md](06_Web_Application_Architecture.md) | UI controls, state, model modes, spatial implementation, rendering, validation display and failure recovery. |
| [07_Experimental_Design_and_Results.md](07_Experimental_Design_and_Results.md) | Deterministic, Monte Carlo, spatial and browser outputs with traceable figures, data and ranges. |
| [08_Verification_and_Validation.md](08_Verification_and_Validation.md) | Executed verification register, time-refinement results, outstanding checks and facility validation needs. |
| [09_Technologies_and_Implementation.md](09_Technologies_and_Implementation.md) | Technology matrix and Mermaid system and simulation diagrams. |
| [AI assistance](../README.md#ai-assistance) | Public acknowledgement of AI assistance in development and documentation. |
| [11_References_and_Citations.md](11_References_and_Citations.md) | Verified Wiley and SIAM references, their roles in the model, and background sources. |
| [12_Installation_and_Reproducibility.md](12_Installation_and_Reproducibility.md) | Portable setup, live verification, the A–D comparison, and the recorded execution and hosting status. |
| [13_Known_Limitations_and_Future_Work.md](13_Known_Limitations_and_Future_Work.md) | Scientific, numerical and implementation limitations with follow-up research options. |
| [14_Documentation_Evidence_Index.md](14_Documentation_Evidence_Index.md) | Public file inventory, source map, generated evidence, and historical integrity records. |
| [MASTER_PROJECT_DOCUMENTATION.md](MASTER_PROJECT_DOCUMENTATION.md) | Public documentation index and open questions. |

## Open research and reproducibility questions

| Area | Remaining work |
| --- | --- |
| Facility validation | Obtain measurements of IT load, ambient conditions, temperatures, and delivered cooling under documented geometry and operating conditions. Use separate calibration and validation periods. See the [facility validation requirements](08_Verification_and_Validation.md#real-facility-validation-requirements). |
| Grid convergence | Compare equivalent scenarios on multiple spatial resolutions to quantify the sensitivity of temperature fields, hotspots, and heat-flow totals. |
| Stability under the global cooling cap | Extend the analysis to the coupling between served cells when the cap is active. The recorded refinement and coupling checks cover selected configurations. The historical localized refinement attempt lacks executable configuration and output. See the [verification register](08_Verification_and_Validation.md#verification-register). |
| Reproducibility and access | A clean installation, fresh Colab execution, hosted access, and broader browser and accessibility checks remain open. See [installation and reproducibility](12_Installation_and_Reproducibility.md). |

The evidence archive includes five regenerated Single-Zone and Monte Carlo figures, six spatial figures, a browser comparison screenshot, numerical transcripts, and data exports. The integrity ledger records paths and checksums for the audit snapshot, including the notebook rename. See the [evidence inventory](14_Documentation_Evidence_Index.md#generated-evidence).
