# 09 · Technologies and implementation

| Technology | Responsibility and actual use | Source |
|---|---|---|
| Python 3 / Jupyter | Sequential notebook kernel and simulation, verification, table and plotting workflow. Metadata says Python 3.13.7. | Notebook metadata and cells 2, 6, 8, 10, 12–25 |
| NumPy | Arrays, Euler histories, vectorized spatial computation, conservation and verification logic, random sampling and least-squares linear fit. | Notebook cells 2, 6, 8, 10, 12, 21 |
| Matplotlib | Five deterministic or Monte Carlo plots and six spatial figures. | Notebook cells 2, 10 and 25 |
| IPython.display | Markdown tables and accompanying text via `Markdown` and `display`. | Notebook cell 10 |
| SciPy | Listed without a version pin. No import or execution dependency identified in the notebook. | [requirements.txt](../requirements.txt) lines 1–4, notebook code cells |
| HTML and CSS | Static interface, semantic controls, metric cards, comparison panels and responsive presentation. | [index.html](../docs/index.html) lines 1–573 |
| Vanilla JavaScript and Canvas 2D | Direct DOM events, immutable configuration objects, in-memory state, scalar Euler and typed-array 2D solver, live rendering and cross-checks. | HTML lines 575–2602 |
| GitHub Pages layout | Static entry under `docs/` with `.nojekyll`. The starter instructions propose `main` and `/docs`. | [Deployment notes](12_Installation_and_Reproducibility.md#colab-and-hosting), [marker](../docs/.nojekyll) |

## High-level architecture

```mermaid
flowchart LR
    Theory["Thermal model and illustrative settings"]
    Theory --> Notebook["Jupyter notebook"]
    Theory --> Browser["Static browser application"]
    Notebook --> Python["Python / NumPy scalar and grid solvers"]
    Python --> Analysis["Verification, experiments and Monte Carlo"]
    Analysis --> Plots["Markdown tables and Matplotlib plots"]
    Analysis -. "Baseline values encoded in JavaScript" .-> Baseline
    Browser --> Controls["HTML controls and CSS layout"]
    Controls --> Setup["DOM events and applied configurations"]
    Setup --> Scalar["Single-Zone Euler"]
    Setup --> Grid["2D Spatial Euler"]
    Setup --> Comparison["Four fixed spatial cases"]
    Comparison --> Grid
    Scalar --> Display["Live metrics and Canvas charts"]
    Grid --> Display
    Grid --> Maps["Canvas heatmaps and comparison table"]
    Scalar --> Baseline["Embedded reference and numerical checks"]
    Grid --> Baseline
```

The implementations share equations and many parameter values but execute independently. The browser has its own constants and solver code, starts from local inputs, and compares to embedded notebook reference numbers without loading the notebook or calling Python. The browser comparison adds uniform-source/edge-cooling, a layout combination absent from notebook Phase 5.1–5.5. Conversely, the notebook's staged workload, random replications and diffusivity sweeps are outside the browser controls. Notebook cells 6, 10, 12–25. HTML lines 579–727, 1649–1905 and 2367–2409.

## Simulation workflow

```mermaid
flowchart TD
    Select["Choose scenario, initial state and step"]
    Check["Check input, field and maps where applicable"]
    Select --> Check
    Check --> Record["Record initial T and rates"]
    Record --> Rates["Evaluate IT heat, active cooling and passive exchange"]
    Rates --> Spatial{"Spatial field?"}
    Spatial -- "Yes" --> Field["Add neighbour diffusion and integrate left-endpoint rates for energy checks"]
    Spatial -- "No" --> Zone["Form scalar net heat rate"]
    Field --> Update["Forward Euler from the current state"]
    Zone --> Update
    Update --> Output["Record next sample and metrics"]
    Output --> Finish{"Reached duration?"}
    Finish -- "No" --> Rates
    Finish -- "Yes" --> Summarise["Summarise outputs and evaluate configured numerical checks"]
```

In the notebook the selected experiment supplies all inputs and runs the solver to completion before matplotlib or Markdown rendering. In the browser, Start schedules the active loop, five steps advance each frame, and the UI redraws after the batch. Pause cancels the animation callback. The four-scenario comparison uses independent loops and renders a shared-scale panel after all cases finish. Notebook cells 6, 10, 12 and 25. HTML lines 1649–1905, 2251–2307, 2425–2476. See the [file inventory](14_Documentation_Evidence_Index.md) and [browser component map](06_Web_Application_Architecture.md).
