# 03 · Mathematical model and theory

## Single-Zone energy balance

The control volume is a representative data-centre zone with one well-mixed temperature $T(t)$ (K), time $t$ (s) and constant effective thermal capacitance $C$ (J/K). Server electricity consumed inside the zone enters the balance as heat. Passive exchange links the averaged temperature to a constant ambient input $T_{\mathrm{amb}}$ (K). The lumped model has no spatial boundary condition. Its default initial condition is $T_0=293.15$ K. Notebook cells 4 and 6. [THEORY.md](../THEORY.md) lines 3–50.

| Implemented expression | Meaning, units and assumptions | Source |
|---|---|---|
| $P_{\mathrm{IT}}(u)=P_{\mathrm{idle}}+(P_{\max}-P_{\mathrm{idle}})u$ | Prescribed normalized workload $u\in[0,1]$ is dimensionless. All power terms are W. Idle heat remains positive at $u=0$. The linear slope is assumed. | Notebook cell 6, server_heat. HTML lines 872–875. |
| $Q_{\mathrm{cool}}(T)=\min[Q_{\max},K_{\mathrm{cool}}\max(T-T_{\mathrm{set}},0)]$ | Delivered active thermal cooling and capacity $Q_{\max}$ are W. The proportional gain $K_{\mathrm{cool}}$ is W/K. $T_{\mathrm{set}}$ is an absolute temperature in K. Cooling is zero through the threshold, rises above it and caps at high demand. | Notebook cell 6, cooling_demand. HTML lines 877–882. |
| $P_{\mathrm{pass}}=UA(T-T_{\mathrm{amb}})$ | Signed passive heat exchange in W. Effective conductance $UA$ is W/K. A positive value leaves the zone, a negative value enters it. | Notebook cell 6, net_heat_rate. HTML lines 884–890. |
| $C\,dT/dt=P_{\mathrm{IT}}-Q_{\mathrm{cool}}-P_{\mathrm{pass}}$ | Net heat rate equals storage rate. $(\mathrm{J/K})(\mathrm{K/s})=\mathrm W$. Temperature differences in K and °C have equal magnitudes. | Notebook cells 4 and 6. HTML lines 884–915. |
| $T_{n+1}=T_n+\Delta t[P_{\mathrm{IT}}(u_n)-Q_{\mathrm{cool}}(T_n)-UA(T_n-T_{\mathrm{amb}})]/C$ | Forward Euler uses the prescribed load and all rates at the left endpoint. $\Delta t$ is in s. Endpoint cooling is evaluated at the final state. | Notebook cell 6, simulate_euler. HTML lines 892–915 and 2367–2386. |

For $N$ updates the arrays store $N+1$ samples including the initial state. The last element of a notebook workload array has no subsequent temperature update. The 10 s base step gives 8,640 steps in 24 h and 2,880 in 8 h. The browser runs 24 h with constant workload. In the notebook, 8 h uses 25%, 75%, 100%, 50% at two-hour intervals. Verification uses 6 h runs with 10 and 5 s steps. Notebook cells 6, 8 and 10. HTML lines 579–595 and 2425–2443.

With fixed workload and cooling disabled, the notebook compares to

$$
T(t)=T_{\mathrm{amb}}+\frac{P_{\mathrm{IT}}}{UA}+
\left(T_0-T_{\mathrm{amb}}-\frac{P_{\mathrm{IT}}}{UA}\right)e^{-UA t/C}.
$$

This is the exact linear solution for constant input and $UA>0$. For $r=\Delta t\,UA/C=0.001$ in that test, the implemented conservative bound is $D[-\log(1-r)-r]/(r e)$, with $D=\lvert T_0-T_{\mathrm{amb}}-P_{\mathrm{IT}}/UA\rvert$ and a $10^{-12}$ K comparison allowance. The no-cooling verification advances an isolated loop. The 10 s versus 5 s active-cooling check uses the main solver. Notebook cell 8 and [THEORY.md](../THEORY.md) lines 84–104.

On the linear active, unsaturated branch, the local Euler decay factor is $1-\Delta t(UA+K_{\mathrm{cool}})/C$. The absolute-stability interval is $0<\Delta t<2C/(UA+K_{\mathrm{cool}})$, about 1,818.18 s for the defaults. In cooling-off and cap-saturated branches the local slope magnitude is $UA/C$, giving a 20,000 s upper bound for those linear branches. At full-load default equilibrium in the unsaturated branch, $T^*=T_{\mathrm{set}}+[50{,}000-UA(T_{\mathrm{set}}-T_{\mathrm{amb}})]/(UA+K_{\mathrm{cool}})$. This gives about 28.1818 °C, 41.8182 kW thermal active cooling and 8.1818 kW passive exchange, with approximately 3.1818 kW of capacity headroom. Notebook cells 4 and 8. [THEORY.md](../THEORY.md) lines 68–82.

## 2D Spatial energy balance and discretisation

The depth-averaged rectangle is $0\le x\le30$ m, $0\le y\le20$ m. A cell-centred grid has 30 columns by 20 rows, with $\Delta x=\Delta y=1$ m and $a=\Delta x\Delta y=1$ m² per cell. Area $A=600$ m². At $(i,j)$ in zero-based row/column order the centre is $((j+0.5)\Delta x,(i+0.5)\Delta y)$. The field starts uniformly at 293.15 K in the main experiments. Notebook verification also uses warmer initial fields. All four sides are insulated for in-plane diffusion. The distributed passive sink exchanges heat with the surroundings separately. Notebook cells 11–13. HTML lines 682–805 and 1102–1135.

| Implemented expression | Meaning and units | Source |
|---|---|---|
| $C_A=C/A,\quad K_A=\alpha_{\mathrm{eff}} C_A$ | Areal storage $C_A$, J/(m² K), and effective areal conductivity $K_A$, W/K. Assumed diffusivity $\alpha_{\mathrm{eff}}$ is in m²/s. | Notebook cell 12. HTML lines 1102–1110 and 1217–1221. |
| $q_{\mathrm{IT},ij}=P_{\mathrm{IT}}w^{\mathrm{IT}}_{ij}/a$ | Source density in W/m². Each dimensionless map is nonnegative and sums to 1, so total IT heat equals the lumped relation. | Notebook cell 12, S_server_heat_density. HTML lines 1247–1266. |
| $R_{ij}=K_{\mathrm{cool}}w^{\mathrm{cool}}_{ij}\max(T_{ij}-T_{\mathrm{set}},0),\quad R=\sum R_{ij}$ | Local and total requested cooling in W. The served cells use their own temperatures and a map weight. | Notebook cell 12, S_cooling_density. HTML lines 1227–1237 and 1250–1251. |
| $f=1$ if $R=0$, else $f=\min(1,Q_{\max}/R)$, and $q_{\mathrm{cool},ij}=fR_{ij}/a$ | The dimensionless factor assigns delivery in proportion to the local requests. Integrated delivered cooling is $\min(R,Q_{\max})$ W. | Notebook cell 12, S_cooling_density. HTML lines 1241–1254. |
| $q_{\mathrm{pass},ij}=(UA/A)(T_{ij}-T_{\mathrm{amb}})$ | Signed passive density in W/m². The integral is $UA(\overline T-T_{\mathrm{amb}})$ in W. | Notebook cell 12, S_spatial_rates. HTML lines 1255–1266. |
| $C_A\partial T/\partial t=K_A\nabla^2T+q_{\mathrm{IT}}-q_{\mathrm{cool}}-q_{\mathrm{pass}}$ | Depth-averaged heat equation. All terms have units W/m². In-plane diffusion redistributes heat under zero lateral flux. | Notebook cells 11–12. HTML lines 1217–1260. |

For interior cells $L_h T=(T_E-2T+T_W)/\Delta x^2+(T_N-2T+T_S)/\Delta y^2$ in K/m². Both implementations visit each existing neighbour pair and add the same difference with opposite signs to its two cells. Each missing outward neighbour contributes zero and opposite edges are uncoupled. This five-point stencil has zero area-integrated diffusion up to floating-point arithmetic. Euler adds $\Delta t/C_A$ times the cell's current net density. Notebook cell 12, S_laplacian and S_simulate. HTML lines 1112–1135 and 1318–1329.

The implemented uncapped local-sink step limit is

$$
\Delta t_{\mathrm{lim}}=
\left[2\alpha_{\mathrm{eff}}(\Delta x^{-2}+\Delta y^{-2})
+\max_{ij}\frac{UA/A+K_{\mathrm{cool}}w^{\mathrm{cool}}_{ij}/a}{C_A}\right]^{-1}.
$$

Each denominator term has units s⁻¹. This conservative restriction gives nonnegative diagonal weights in the uncapped local model. At default diffusivity it is 666.6666666666666 s with uniform cooling and about 64.516129 s with outer-column cooling. Under active global scaling, changing one served cell can change delivery at other cells. The local bound therefore omits the coupled response. Notebook cells 11–13 and 27. HTML lines 1291–1315 and 1355–1383.

For $N$ updates and an area-integrated rate $P^n$, cumulative energy is $\sum_{n=0}^{N-1}P^n\Delta t$ (J), via left-endpoint quadrature. Stored energy change is $C(\overline T_N-\overline T_0)$ (J). With insulated diffusion, residual equals stored change minus integrated IT heat plus integrated active cooling plus integrated signed passive exchange. A small residual checks discrete bookkeeping. Uniform initial conditions and uniform normalized maps preserve a uniform field and reproduce the lumped balance for common inputs. Non-uniform fields can have different fractions of cells above setpoint and different cooling allocations, so their spatial mean can follow a different trajectory. Notebook cells 11 and 13–23. HTML lines 1649–1726, 2111–2248 and 2251–2267.
