# 14 · Documentation evidence index

## Repository inventory

Paths in this inventory are relative to the repository root. The implementation map uses the current notebook cell positions and HTML line numbers. The execution evidence below describes the audited snapshot.

| Path or guide | Contents |
| --- | --- |
| [Deployment notes](12_Installation_and_Reproducibility.md#colab-and-hosting) | Static publishing layout and verification status for Colab and hosted access. |
| [README.md](../README.md) | Project purpose, features, baseline results, and entry points for the browser and notebook. |
| [THEORY.md](../THEORY.md) | Model assumptions, equations, units, timestep criteria, verification, Monte Carlo findings, and bibliography. |
| [USER_GUIDE.md](../USER_GUIDE.md) | Local launch, controls, output interpretation, and the four-scenario comparison, with a link to the recorded comparison screenshot. |
| [REFERENCES.md](../REFERENCES.md) | The two project references and the methods they support. The notebook also lists them in cell 35. |
| [requirements.txt](../requirements.txt) | Unpinned Python dependencies for the notebook environment. |
| [LICENSE](../LICENSE) | MIT licence text. The copyright holder and year remain unspecified. |
| [.gitignore](../.gitignore) | Exclusions for local environments, caches, checkpoints, operating-system metadata, and non-public files. |
| [notebook/Data_Centre_Thermal_Simulation.ipynb](../notebook/Data_Centre_Thermal_Simulation.ipynb) | 35 cells, including 12 code cells, both solvers, numerical checks, experiments, interpretation, references, and five saved plots. |
| [docs/index.html](../docs/index.html) | Self-contained 2,604-line browser application with inline CSS and JavaScript, two simulation modes, live charts and heatmaps, and an independent four-scenario comparison. |
| [docs/.nojekyll](../docs/.nojekyll) | Empty marker for static publishing. |
| [Single-Zone experimental results](07_Experimental_Design_and_Results.md#single-zone-deterministic-experiments) | Fixed- and changing-workload results with notebook figures and supporting evidence. |
| [data/README.md](../data/README.md) | Data inventory template. The model experiments use simulated data, with generated exports indexed below. |
| [figures/.gitkeep](../figures/.gitkeep) | Empty directory marker. The user guide links to the comparison screenshot in the evidence directory. |
| [Local Python and notebook setup](12_Installation_and_Reproducibility.md#local-notebook) | Environment creation, dependency installation, and the command to launch the notebook. |
| [Documentation index](MASTER_PROJECT_DOCUMENTATION.md) | Public technical chapters and supporting evidence. |

The verification evidence comes from the notebook and the browser application. See the [verification register](08_Verification_and_Validation.md#verification-register) for the scope of the recorded checks.

## Implementation trail

| Topic | Notebook cells, one-based | HTML lines |
|---|---|---|
| Single-zone physics, configuration and Euler | 4, 6 | 579–601, 839–917, 2367–2387 |
| Lumped verification and experiments | 7–10 | 2389–2409 |
| Spatial formulation, grid, topology, rates and update | 11–12 | 682–805, 1102–1329 |
| Spatial consistency, verification and energy | 12–13, 27, 30, 34 | 1332–1457, 2111–2299 |
| Spatial distributions, diffusivity and load experiments | 14–24, 28–29 | 1649–1905 for web layout comparison |
| Graphics and UI | 10, 25–26 | 1–573, 965–1100, 1461–1648, 1730–1779, 1907–2110 |
| Scheduling, validation and recovery | 6, 8, 10, 12–13, 16–23 | 1138–1188, 1272–1277, 1868–1905, 2271–2307, 2412–2601 |
| Limitations and citations | 30–35 | 558–573 for model notes |

## Generated evidence

The 22 files below record earlier notebook and browser executions and the integrity of the audit snapshot. The integrity ledger preserves the original paths and SHA-256 hashes, including the unchanged-content notebook rename at the time of the audit.

| Evidence file(s) | Contents |
|---|---|
| [notebook_fresh_execution.txt](evidence/notebook_fresh_execution.txt) | Stream and display transcript grouped by original code cell. |
| [notebook_supplementary_calculations.txt](evidence/notebook_supplementary_calculations.txt) | Additional exact solver-derived values, fine-step comparison, Monte Carlo cap count, Python baseline values and energy details. |
| [notebook_final_fields.csv](evidence/notebook_final_fields.csv) | 11,400 values, 19 final model fields of 600 cells each, with case name, zero-based row and column, metre coordinates and temperature in K. |
| [notebook_monte_carlo.csv](evidence/notebook_monte_carlo.csv) | 500 independent parameter triples and their paired peak outcomes as generated with the chosen seed. |
| Notebook plots | [Fixed load](evidence/notebook_fig01_fixed_temperature.png), [changing temperature](evidence/notebook_fig02_changing_temperature.png), [changing cooling](evidence/notebook_fig03_changing_cooling.png), [Monte Carlo temperature](evidence/notebook_fig04_mc_temperature.png), [Monte Carlo cooling](evidence/notebook_fig05_mc_cooling.png). |
| Spatial plots | [Source over time](evidence/notebook_spatial_51_source_over_time.png), [cooling over time](evidence/notebook_spatial_52_cooling_over_time.png), [diffusivity summary](evidence/notebook_spatial_53_diffusivity_summary.png), [workload fields](evidence/notebook_spatial_54_workload_fields.png), [workload summary](evidence/notebook_spatial_54_workload_summary.png), [combined fields](evidence/notebook_spatial_55_combined_fields.png). |
| [browser_controls.json](evidence/browser_controls.json) | Single-zone baseline and button, edit, pause/resume and reset observations. |
| [browser_spatial.json](evidence/browser_spatial.json) | Full-precision spatial default metrics, checkpoint statistics, reference errors and check results. |
| [browser_comparison.json](evidence/browser_comparison.json) and [comparison screenshot](evidence/browser_comparison_panel.png) | A–D result summaries, hotspot coordinates, test outcomes, and rendered comparison panel. |
| [browser_recovery.json](evidence/browser_recovery.json) and [browser_responsive.json](evidence/browser_responsive.json) | Invalid state and recovery evidence, custom run and 390 px layout check. |
| [source_integrity.json](evidence/source_integrity.json) | Historical original paths, SHA-256 checksums, and content and path comparison results at the end of the audit. |

## Documentation discrepancies

| Earlier issue | Current status |
| --- | --- |
| Web demo description | The [browser application](../docs/index.html) runs both thermal models. The tab title and mode subtitles use **Data Centre Thermal Simulation**. |
| Baseline inputs and Monte Carlo status | [THEORY.md](../THEORY.md) describes the implemented illustrative inputs and the completed Monte Carlo analysis. |
| Bibliography | [REFERENCES.md](../REFERENCES.md) contains the two sources from notebook cell 35. The [citation audit](11_References_and_Citations.md#verified-project-references) describes the methods they support. |
| Notebook launch command | Both the [README](../README.md#run-the-jupyter-notebook) and [setup guide](12_Installation_and_Reproducibility.md#local-notebook) use `python -m notebook notebook/Data_Centre_Thermal_Simulation.ipynb`. |
| Illustrations and recorded results | The [user guide](../USER_GUIDE.md#four-scenario-comparison) links to the comparison screenshot. Generated figures, exported data, and verification records are indexed above. |
| Reproducibility and deployment coverage | [Local execution evidence](12_Installation_and_Reproducibility.md#local-execution-evidence) records the tested environment and browser checks. Clean-environment installation, fresh Colab execution, hosted access, and wider browser coverage remain open. |
