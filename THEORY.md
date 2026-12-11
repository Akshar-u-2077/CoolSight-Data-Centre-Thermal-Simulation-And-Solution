# Theory and mathematics

## 1. Problem formulation

This project studies the question **How does server load affect data-centre cooling requirements?** The Single-Zone model tracks one well-mixed temperature and the heat removed by active cooling. The 2D Spatial model examines how server heat and cooling placement affect temperatures across the floor.

The spatial model represents a depth-averaged temperature field and approximates in-plane heat transport by effective diffusion. Airflow, turbulence, vertical temperature variation, and computational fluid dynamics (CFD) are outside its scope.

## 2. Assumptions

1. The Single-Zone model uses one uniform temperature, \(T(t)\). The spatial model uses \(T(x,y,t)\) on a 30 m × 20 m rectangle with a 30 × 20 cell-centred grid and zero outward diffusive flux at all four lateral edges.
2. Server electricity consumed inside the zone is assumed to become heat there. Cooling-equipment electricity is outside the model’s energy balance.
3. Server heat varies linearly between an assumed idle value and full-workload value. This is a simple approximation, not a measured server power curve.
4. Ambient temperature is constant during each experiment. Heat exchange with the ambient is represented by a linear conductance.
5. Active cooling starts above a setpoint, responds in proportion to the temperature excess, and cannot remove heat faster than its maximum capacity. This is a simplified control rule, not a detailed model of a real cooling plant.
6. The effective thermal capacitance represents the thermal storage included in the zone. It is treated as constant.
7. Workload is prescribed. The notebook uses fixed workloads and a piecewise-constant schedule as illustrative scenarios. The browser uses a constant workload within each run.

## 3. Model equations

### Server heat

$$
P_{\mathrm{IT}}(u) = P_{\mathrm{idle}} +
(P_{\mathrm{max}} - P_{\mathrm{idle}})u,\qquad 0 \leq u \leq 1
$$

Here \(u\) is the normalized workload: 0 represents the model's idle case and 1 its full-workload case. This equation linearly interpolates between the assumed idle and maximum server heat rates.

### Active cooling

$$
Q_{\mathrm{cool}}(T) =
\min\left(Q_{\mathrm{max}},
K_{\mathrm{cool}}\max(T-T_{\mathrm{set}},0)\right)
$$

Active cooling is zero at or below the setpoint. Above it, requested heat removal rises with temperature and delivered cooling is capped at \(Q_{\mathrm{max}}\). Both \(Q_{\mathrm{cool}}\) and \(Q_{\mathrm{max}}\) are thermal heat-removal rates in W. Estimating the electrical power consumed by cooling equipment requires a separate equipment model.

### Zone energy balance

$$
C\frac{dT}{dt} =
P_{\mathrm{IT}}(u(t)) - Q_{\mathrm{cool}}(T)
- UA(T-T_{\mathrm{amb}})
$$

The left side is the rate of change of stored thermal energy. The server term adds heat; active cooling removes heat according to the rule above; and \(UA(T-T_{\mathrm{amb}})\) is passive heat transfer to the surroundings. This passive term removes heat when the zone is warmer than ambient and adds heat when it is cooler.

The equations are dimensionally consistent: \(C\) has units J/K and \(dT/dt\) has units K/s, so \(C\,dT/dt\) is J/s or W. \(P_{\mathrm{IT}}\), \(Q_{\mathrm{cool}}\), and \(UA(T-T_{\mathrm{amb}})\) are all in W because \(UA\) is W/K and a temperature difference is in K. Temperature differences have the same size in kelvins and degrees Celsius; the parameter table gives absolute temperatures in kelvins.

### Implemented baseline inputs

These values are the implemented baseline inputs. They are illustrative model assumptions without facility measurements or calibration. The [parameter register](documentation/04_Model_Parameters_and_Assumptions.md) gives the additional spatial inputs, experiment settings, and numerical tolerances.

| Symbol | Meaning | Units | Baseline value | Basis |
|---|---|---|---|---|
| \(C\) | Effective thermal capacitance | J/K | \(1.0\times10^7\) | Illustrative model input |
| \(P_{\mathrm{idle}}\) | Server heat at \(u=0\) | W | \(10{,}000\) | Illustrative model input |
| \(P_{\mathrm{max}}\) | Server heat at \(u=1\) | W | \(50{,}000\) | Illustrative model input |
| \(Q_{\mathrm{max}}\) | Maximum active thermal cooling rate | W | \(45{,}000\) | Illustrative model input |
| \(K_{\mathrm{cool}}\) | Increase in requested cooling per kelvin above setpoint | W/K | \(10{,}000\) | Illustrative model input |
| \(T_{\mathrm{set}}\) | Temperature at which active cooling begins | K | \(297.15\) (24 °C) | Illustrative model input |
| \(UA\) | Effective passive heat-transfer conductance | W/K | \(1{,}000\) | Illustrative model input |
| \(T_{\mathrm{amb}}\) | Constant ambient temperature | K | \(293.15\) (20 °C) | Illustrative model input |
| \(T(0)\) | Initial zone temperature | K | \(293.15\) (20 °C) | Illustrative model input |

For an analytical steady-state check at full workload, solve \(50=10(T-T_{\mathrm{set}})+1(T-T_{\mathrm{amb}})\) on the active, unsaturated cooling branch, with heat rates in kW. The equilibrium is about \(4.18\) K above the setpoint, with \(41.8\) kW of active thermal cooling and \(8.18\) kW of passive heat loss. The \(45\) kW thermal capacity therefore leaves about \(3.2\) kW of headroom for these assumptions. The result depends on ambient temperature and passive heat exchange.

## 4. Numerical method

The Single-Zone model advances the temperature with Forward Euler.

$$
T_{n+1}=T_n+\Delta t\,
\frac{P_{\mathrm{IT}}(u_n)-Q_{\mathrm{cool}}(T_n)
-UA(T_n-T_{\mathrm{amb}})}{C}
$$

Forward Euler estimates the temperature change from the rates at the start of each step. On the active, unsaturated Single-Zone cooling branch, the local restoring rate is \((UA+K_{\mathrm{cool}})/C\) and the Forward Euler stability condition is \(\Delta t < 2C/(UA+K_{\mathrm{cool}})\). The implemented base step is 10 s in both models, and the completed step-size checks are reported below. Fourth-order Runge–Kutta (RK4) can improve accuracy for smooth problems at the cost of more rate evaluations per step.

The 2D solver uses five-point finite differences with an assumed baseline effective diffusivity of \(1.0\times10^{-4}\,\mathrm{m^2/s}\). Its conservative uncapped local-sink bound gives nonnegative diagonal update weights. At baseline diffusivity, the limit is about 666.67 s with uniform cooling and 64.52 s with outer-column cooling. When the global cooling cap is active, proportional rescaling couples the local cooling rates across cells. A stability guarantee in that regime would have to account for this coupling. See the [spatial formulation and timestep bound](documentation/03_Mathematical_Model_and_Theory.md#2d-spatial-energy-balance-and-discretisation).

## 5. Verification

| Check | Setup and expected behaviour | Obtained result | Outcome |
|---|---|---|---|
| Analytical solution | Constant workload of 50% gives \(P_{\mathrm{IT}}=30{,}000\) W. Active cooling is disabled; use a 10 s step for 6 hours. Compare Forward Euler with the analytical solution below. | Maximum absolute error: \(0.005520492\) K. Calculated conservative Forward Euler error bound: \(0.005521873\) K. | Passed: the error is below the calculated bound. |
| Time-step comparison | With the same 50% workload and active cooling enabled, compare the 10 s and 5 s simulations at matching times. The chosen acceptance threshold is \(0.01\) K. | Maximum difference: \(0.002777178\) K. Against a 0.1 s numerical reference, maximum errors are \(0.005485532\) K (10 s) and \(0.002708354\) K (5 s). | Passed: the difference is below the chosen threshold, and the 5 s result is closer to the finer-step reference in this case. |
| Zero-heat limiting case | Set server heat to zero, disable active cooling, and start at ambient temperature. The temperature should remain at ambient throughout the simulation. | Maximum departure from ambient: \(0\) K; the assertion checks the entire temperature array. | Passed. |

For the analytical check, active cooling is disabled to isolate the linear energy balance. With constant server heat \(P_{\mathrm{IT}}\), constant ambient temperature, and \(UA>0\), the differential equation has the following exact solution:

$$
T(t)=T_{\mathrm{amb}}+\frac{P_{\mathrm{IT}}}{UA}
+\left(T(0)-T_{\mathrm{amb}}-\frac{P_{\mathrm{IT}}}{UA}\right)
e^{-UA t/C}.
$$

The test holds the workload at 50%, so server heat remains \(30{,}000\) W. The absolute error is calculated at every time point. The bound in the table is a conservative Forward Euler error bound for this linear test equation, and the computed maximum error is below it.

The \(0.01\) K time-step acceptance threshold is a chosen criterion for agreement between the two runs. Assessing absolute accuracy requires an independent error estimate. The supplementary 0.1 s simulation provides a finer-step numerical reference using the same Forward Euler scheme. In this test the 5 s result is closer to that reference than the 10 s result.

In the limiting case, both terms that could change the zone temperature are zero: server heat input is zero and the zone is at ambient, so passive heat exchange \(UA(T-T_{\mathrm{amb}})\) is also zero. With active cooling disabled, the energy balance therefore gives \(dT/dt=0\), and the temperature remains constant. The assertion checks this condition across the complete simulated temperature array.

The spatial refinement checks compared 10 s, 5 s, and 2.5 s steps over one hour with uniform source and cooling maps. The maximum field differences at aligned times decreased from 0.001898419 K to 0.00094593957 K in the uncapped case and from 0.00056560703 K to 0.00028268117 K in the capacity-limited case. These results and the energy checks apply to the tested configurations. Grid convergence and general capped-system stability remain open. See the [spatial refinement results](documentation/08_Verification_and_Validation.md#spatial-refinement-results).

Numerical verification checks the implementation against analytical results, finer-step runs, and expected conservation properties. Validation for a real data centre would require independent measurements of operating conditions, temperatures, and delivered cooling. See the [facility validation requirements](documentation/08_Verification_and_Validation.md#real-facility-validation-requirements).

## 6. Concepts applied

| Concept | Where it is used in this project |
|---|---|
| Energy balance and dimensional consistency | Defining and checking the single-zone heat equation |
| First-order ordinary differential equations and forward Euler | Representing and numerically advancing zone temperature |
| Analytical verification and time-step convergence | Checking the implementation against a limiting case and testing step-size sensitivity |
| Monte Carlo uncertainty analysis | Quantifying how the assumed ranges of server heat, ambient temperature, and cooling response affect simulated peaks |

### Monte Carlo results

The completed Single-Zone analysis used 500 replications of the same 8-hour workload schedule (25%, 75%, 100%, and 50% for two hours each). It independently sampled maximum server heat (45–55 kW), ambient temperature (18–22 °C), and cooling response (9–11 kW/K) from uniform distributions. The initial temperature stayed at 20 °C and the cooling cap stayed at 45 kW thermal. Repeating the batch with seed 2026 reproduced the sampled inputs and output peaks.

The mean peak temperature was **28.266 °C**, with an approximate 95% confidence interval for the mean of **28.227–28.306 °C**. The mean peak delivered cooling was **41.798 kW thermal**, with a corresponding interval of **41.572–42.025 kW thermal**. Peak cooling reached the cap in 83 of the 500 runs (16.6%). The intervals describe uncertainty in the estimated means under the assumed input distributions. See the [Monte Carlo experiment and results](documentation/07_Experimental_Design_and_Results.md#single-zone-monte-carlo) for the distributions of individual outcomes.

## 7. References

1. T. L. Bergman, A. S. Lavine, F. P. Incropera, and D. P. DeWitt, *Fundamentals of Heat and Mass Transfer*, 7th ed. Hoboken, NJ, USA. John Wiley & Sons, 2011.
2. R. J. LeVeque, *Finite Difference Methods for Ordinary and Partial Differential Equations: Steady-State and Time-Dependent Problems*. Philadelphia, PA, USA. Society for Industrial and Applied Mathematics, 2007. DOI 10.1137/1.9780898717839.

Bergman et al. support the lumped-capacitance formulation. LeVeque covers finite differences and time integration. Both works are listed in the [notebook bibliography](notebook/Data_Centre_Thermal_Simulation.ipynb).
