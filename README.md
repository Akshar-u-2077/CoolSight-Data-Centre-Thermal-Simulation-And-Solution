# Data Centre Thermal Simulation

An interactive browser simulator and a Jupyter notebook for studying how server workload and cooling layout affect temperatures in a model data centre.

## Purpose

**How does server load affect data centre cooling requirements?** The project uses a well-mixed zone to study overall temperature and heat removal, then uses a spatial model to examine how rack and cooling placement affect local temperatures.

## Main features

- **Single-Zone simulation.** Follow the temperature and delivered cooling of one well-mixed thermal zone.
- **2D Spatial simulation.** Explore a 30 × 20 grid with independent uniform or localized distributions for server heat and cooling, including Uniform vs. Localized cooling interruption and recovery behavior.
- **Cooling interruption & sensor telemetry detection.** Simulate scheduled or live cooling outages (full plant or localized West CRAH bank) and observe 12 virtual rack sensors emit real-time airflow collapse, dT/dt spikes, threshold alarms, and stale-sensor detections.
- **Built-in safety rules (automatic setpoint lock).** Six automated safety gates block any setpoint increases during cooling interruptions, post-outage recovery, hot racks (≥ 27 °C), 30-min forecast breaches, or stale sensor telemetry.
- **Operator Triage Map.** Prioritized P1–P4 floor map and action queue pairing spatial risk with time-to-threshold ETAs and operator remediation steps.
- **Hall recovery tracking & comparison.** Four-stage post-outage recovery tracking (capacity saturation, Uniform vs. Localized thermal diffusion lag, threshold clearance, and safety unlock) plus a side-by-side Uniform vs. Localized recovery comparison.
- **Operating controls.** Adjust server workload, maximum thermal cooling capacity, ambient temperature, outage window, and restart ramp. The cooling setpoint is adjustable in 2D Spatial mode (guarded by built-in safety rules) and fixed at 24 °C in Single-Zone mode.
- **Four-scenario comparison.** Compare all combinations of the two server heat maps and the two cooling maps under fixed baseline operating conditions.
- **Charts and metrics.** View temperature and cooling histories, spatial heatmaps and hotspot locations, and thermal energy totals and balance residuals in the spatial comparison.

## Model overview

Both models account for heat from IT equipment, active cooling, and passive heat exchange with the surroundings. IT heat increases linearly from idle to full workload. Above the cooling setpoint, requested heat removal rises with temperature, subject to a maximum delivered rate. The 2D model adds in-plane heat diffusion and shares the cooling capacity across the grid. Both browser models use Forward Euler with a 10-second time step.

**Thermal cooling capacity** is the maximum rate at which the model can remove heat, expressed in kW thermal. Estimating the cooling system’s electrical consumption would require a separate equipment model. See the [Single-Zone theory](THEORY.md) and [spatial formulation](documentation/03_Mathematical_Model_and_Theory.md).

## Baseline results

Both reference cases run for 24 simulated hours at 100% workload, with initial and ambient temperatures of 20 °C, a 24 °C cooling setpoint, and a 45 kW thermal cooling capacity.

| Model | Temperature | Delivered active cooling |
| --- | --- | --- |
| Single-Zone | Maximum **28.18 °C** | Maximum **41.82 kW thermal** |
| 2D Spatial, uniform server heat and uniform cooling | Final field **28.181818 °C** in every cell | Final **41.818182 kW thermal** |

These are simulated reference results. Agreement with the notebook and the energy balance checks provide numerical verification under the stated assumptions. Validation against measurements from an operating data centre remains open. See the [experiment results](documentation/07_Experimental_Design_and_Results.md) and [verification record](documentation/08_Verification_and_Validation.md).

## Run the web demo locally

1. Open [`docs/index.html`](docs/index.html) in a browser with JavaScript enabled.
2. Choose **Single-Zone** or **2D Spatial Simulation**. After changing a slider, select **Reset** to apply the new settings, then select **Start**.
3. In 2D Spatial mode, select **Compare Heat Distributions** to run the four fixed scenarios.

The demo runs directly from the HTML file. See the [web application guide](documentation/06_Web_Application_Architecture.md) for control behaviour and output interpretation.

## Run the Jupyter notebook

Open [`notebook/Data_Centre_Thermal_Simulation.ipynb`](notebook/Data_Centre_Thermal_Simulation.ipynb) to explore the saved results. To reproduce them, follow the [installation and reproducibility instructions](documentation/12_Installation_and_Reproducibility.md#local-notebook), then run this command from the project root in the configured Python environment.

```sh
python -m notebook notebook/Data_Centre_Thermal_Simulation.ipynb
```

Select the Python kernel for that environment and run all cells from top to bottom. The notebook includes fixed and changing workload cases, Monte Carlo experiments, spatial sensitivity studies, and numerical checks.

## Repository structure

| Path | Contents |
| --- | --- |
| `docs/` | Self-contained web simulator |
| `notebook/` | Python models, experiments, and saved outputs |
| `documentation/` | Model derivations, parameters, results, verification, and reproducibility |
| `documentation/evidence/` | Generated figures, numerical data, and verification records |
| `requirements.txt` | Python dependencies for local setup |

## Assumptions and limitations

The 2D model represents a depth-averaged temperature field. It uses an assumed effective diffusivity of 1 × 10⁻⁴ m²/s for in-plane heat transport and omits airflow, vertical temperature variation, and computational fluid dynamics (CFD).

With localized rack heat and cooling confined to the outer columns, the model produces a hotspot of about **294 °C**. This physically implausible operating temperature illustrates how strongly the simulated hotspot depends on the assumed heat distribution, cooling placement, and diffusivity. See [known limitations and future work](documentation/13_Known_Limitations_and_Future_Work.md).

## References

The lumped heat-transfer model draws on Bergman et al., *Fundamentals of Heat and Mass Transfer*. The spatial discretisation uses finite-difference methods covered by LeVeque, *Finite Difference Methods for Ordinary and Partial Differential Equations*.

See [REFERENCES.md](REFERENCES.md) and the [bibliographic notes](documentation/11_References_and_Citations.md#verified-project-references).

## AI assistance

AI coding and writing assistants supported software development and documentation.
