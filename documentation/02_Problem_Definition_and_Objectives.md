# 02 · Problem definition and objectives

## Problem and motivation

A data centre houses IT equipment such as servers, storage and networking. Cooling and environmental-control equipment maintains operating conditions, and its share of facility electricity varies with facility design and efficiency. These are industry facts. The IEA's discussion gives context for studying thermal demand, while the project evaluates an illustrative heat balance using independently chosen inputs. [International Energy Agency report citation](11_References_and_Citations.md#sources-added-by-this-audit).

For the project, the modelling problem is to quantify the time response of temperature and delivered active heat removal as prescribed server load changes. Thermal storage causes the temperature to respond over time, passive heat exchange influences how much heat remains to be removed, and the controller starts cooling above a setpoint and caps delivery. A well-mixed description gives aggregate response. A depth-averaged grid adds the effect of source placement, cooling placement and in-plane heat diffusion. [THEORY.md](../THEORY.md) lines 3–50. [Notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) cells 3–4 and 11.

**Research question.** How does server load affect data-centre cooling requirements?

**Aim.** Develop, numerically verify and use a tractable simulator to compare temperatures and active thermal cooling under prescribed workloads and layouts. The [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) documents this work in cells 3–4, 9, 11 and 28–34. See the [experimental design and results](07_Experimental_Design_and_Results.md).

## Objectives and expected outputs

| Objective | Expected evidence and implemented output |
|---|---|
| Specify the system boundary and heat-transfer rules. | A lumped energy-balance ODE and a depth-averaged 2D extension, with stated units and illustrative inputs. Notebook cells 4, 6 and 11–12. |
| Implement explicit time integration. | Forward Euler temperature and cooling histories for a well-mixed zone and temperature fields and heat-rate histories for the grid. Notebook cells 6 and 12. |
| Quantify changes with load. | Five fixed-load single-zone cases and an 8-hour staged scenario, with peak and average cooling summaries and time plots. Notebook cells 9–10. |
| Quantify sensitivity to selected uncertain inputs. | 500 sampled single-zone outcomes and estimated mean confidence intervals under specified independent uniform distributions. Notebook cells 9–10. |
| Examine spatial placement and transport. | Spatial layouts, diffusivity and workload comparisons, with field extrema, hotspots, heat rates and energy totals. Notebook cells 14–26. |
| Verify selected numerical properties. | Analytical no-cooling comparison, time-step refinement, limiting cases, map and diffusion conservation, energy accounting, capacity checks and browser baselines. Notebook cells 8, 10 and 12–23. HTML lines 1332–1384, 2111–2248 and 2389–2409. |
| Make the model inspectable interactively. | A local static browser application with numerical readouts, charts, temperature maps and four fixed layout cases. HTML lines 328–570 and 1649–1905. |

## Scope and assumptions

The default model treats server consumption inside the zone as sensible heat, interpolates heat linearly between idle and full load, and holds ambient temperature constant per run. Cooling is an instantaneous thresholded proportional thermal sink and passive exchange is linear through a lumped conductance. The 2D model uses assumed placement maps, an effective diffusivity and insulated lateral diffusion boundaries. The browser uses constant workload in each run. The notebook adds the prescribed time-varying workload in its single-zone solver. The work covers simulated temperatures, heat rates and thermal energy. Equipment electricity, humidity, detailed airflow, three-dimensional effects and facility-specific calibration are outside its scope. [Notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) cells 4, 9, 11–12 and 28–34. [Web app](../docs/index.html) lines 839–915 and 1157–1288.

The exact values and operating trends are numerical results under specified assumptions. The underlying mathematical ideas have textbook support. Project-specific values, input distributions and geometry have no empirical provenance in the supplied materials. [Parameters](04_Model_Parameters_and_Assumptions.md) and [citations](11_References_and_Citations.md).
