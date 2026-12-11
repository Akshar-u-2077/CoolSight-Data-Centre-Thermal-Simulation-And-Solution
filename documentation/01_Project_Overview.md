# 01 · Project overview

**Data Centre Thermal Simulation** investigates the question **How does server load affect data centre cooling requirements?** The [Jupyter notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) documents the models and experiments, and the [browser simulator](../docs/index.html) provides interactive Single-Zone and 2D Spatial runs.

| Component | Contribution | Primary evidence |
|---|---|---|
| Single-Zone model | Relates prescribed workload to server heat, zone temperature and delivered active thermal cooling through a first-order energy balance. | Notebook cells 4, 6, 8 and 10. HTML lines 579–601, 872–915. |
| 2D Spatial model | Extends the energy balance to 600 equal-area cells and shows how heat and cooling placement influence temperature gradients and hotspots. | Notebook cells 11–14, 16, 18, 21 and 23. HTML lines 682–805, 1102–1384. |
| Notebook experiments | Compares fixed and changing workloads, samples assumed parameters in 500 Monte Carlo replications, and runs five groups of spatial experiments. | Notebook cells 9–10, 14–26. |
| Browser application | Supports live runs in two modes, configurable operating conditions, and a four-way comparison of the two server and two cooling maps. | HTML lines 328–553, 1649–1905, 2446–2601. |
| Numerical evidence | Checks selected analytical, limiting, conservation, time-refinement and cross-implementation properties. | Notebook cells 8, 10, 12–14, 16, 18, 21 and 23. HTML lines 1332–1384, 2111–2248, 2389–2409. |

At full workload, the single-zone 24-hour experiment reached 28.18 °C and 41.82 kW thermal at the notebook's displayed precision. With the same total IT heat and uniform cooling, concentrating heat in the assumed rack cells raised the final spatial maximum from 28.181818 °C to 50.885434 °C. Edge-only cooling with the same rack map yielded a model hotspot of 294.062561 °C and delivered only 71.121 W at the final time. This extreme simulated temperature exposes the limitations of the layout and transport assumptions for an operating facility. See [experiment evidence](07_Experimental_Design_and_Results.md).

All project operating values are illustrative. Thermal cooling in W or kW denotes delivered heat-removal rate. Estimating cooling-system electricity or applying the model to a specific facility would require additional data and modelling. See [scope and objectives](02_Problem_Definition_and_Objectives.md) and [verification and validation](08_Verification_and_Validation.md).

The [documentation evidence index](14_Documentation_Evidence_Index.md) maps the source locations and links to the recorded experiments and verification evidence.
