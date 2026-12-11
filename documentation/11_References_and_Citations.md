# 11 · References and citation audit

Online bibliographic checks were completed on 27 November 2026. The two project references appear in cell 35 of the [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb) and the [project bibliography](../REFERENCES.md), which includes the Wiley and SIAM publisher links.

## Verified project references

| Notebook entry | Verified bibliographic information | Claim and applicability | Audit action |
|---|---|---|---|
| [1] | T. L. Bergman, A. S. Lavine, F. P. Incropera, and D. P. DeWitt, *Fundamentals of Heat and Mass Transfer*, 7th ed. Hoboken, NJ, USA: John Wiley & Sons, 2011. ISBN 978-0-470-50197-9. | Cell 4 cites Sec. 5.1 for lumped capacitance, and cell 11 cites Sec. 2.3 for the heat equation. The section title and location for Sec. 5.1 were checked against the published contents. | The Wiley companion page is listed in the project bibliography. The book was also cross-checked against library catalogue record 22374. |
| [2] | R. J. LeVeque, *Finite Difference Methods for Ordinary and Partial Differential Equations: Steady-State and Time-Dependent Problems*. Philadelphia, PA, USA: Society for Industrial and Applied Mathematics, 2007. DOI 10.1137/1.9780898717839. Print ISBN 978-0-898716-29-0. | Cell 11 cites Ch. 9 for the five-point stencil and explicit time stepping for diffusion. | The project bibliography links to the SIAM publication. The [spatial formulation and verification notes](03_Mathematical_Model_and_Theory.md#2d-spatial-energy-balance-and-discretisation) explain the project-specific cooling cap and its effects. |

The notebook entries use an IEEE-like numbered book format. If they are reused in the final report, format them consistently with the official guide once supplied. Verify any new section-level claim against the corresponding edition.

## Placeholder and unsupported material

| Location | Finding | Disposition |
|---|---|---|
| REFERENCES.md lines 5–7 | Example journal paper with fictional names and placeholder DOI, example book, example dataset/web page and dummy URL/date. | Discard as citations for the project. |
| README.md lines 5, 17, 55–58 and 66 | Template project links, bibliography and Open-Meteo example in the data-licence field. | Project-specific URLs and dataset assertions are [NOT VERIFIED]. No weather data integration is present. |
| README.md line 36 and USER_GUIDE.md lines 23–29 | Example M/M/1 result and arrival-rate exercise are template content. | No such simulation or experimental result is implemented. |
| THEORY.md lines 52–68, 113 and 115–117 | Values described as proposed, Monte Carlo as planned and no verified external references recorded. | The notebook uses the values, runs Monte Carlo and cites two real works. The values remain illustrative. |
| Notebook cells 4, 9, 11–12, 31–34 | Physical constants, distributions, geometry and controller settings are chosen for the model. | No supplied reference establishes those values as typical, measured or calibrated. |
| Report draft lines 44, 185, 237–251 and 273–277 | Placeholder background citation, unverified cloud run and status that the web app is still a π example. | Cite verified background and current implementation evidence. A fresh Colab run and live hosting are [NOT VERIFIED]. |

## Sources added by this audit

- International Energy Agency, *Energy and AI*, IEA, Paris, 2025, “Energy demand from AI.” The IEA describes the role of cooling systems and why their contribution to facility electricity varies. It supplies industry background for the problem definition. .
- GitHub Docs, “Configuring a publishing source for your GitHub Pages site,” accessed 27 November 2026. Supports the generic branch/folder publishing procedure. Actual deployment of this project remains [NOT VERIFIED]. [Local deployment notes](12_Installation_and_Reproducibility.md#colab-and-hosting).

[REQUIRES STUDENT INPUT] Supply any separately used sources, their actual role in the project, and the citation guidance from the assignment brief. Real-facility design or calibration claims would require traceable operating data and provenance. [Model assumptions](04_Model_Parameters_and_Assumptions.md).
