# 12 · Installation, deployment and reproducibility

Run the commands below from the repository root, the directory containing [`README.md`](../README.md), [`docs/index.html`](../docs/index.html), and the `notebook/` directory. All paths in the commands are relative to that root.

## Local notebook

Use a Python 3 environment with pip, NumPy, Matplotlib, and a Jupyter kernel. The recorded local run used Python 3.13.7. [`requirements.txt`](../requirements.txt) lists NumPy, SciPy, and Matplotlib without version pins. SciPy was installed in the tested environment but no notebook cell imports it. Cell 2 installs NumPy and Matplotlib, and cell 10 uses `IPython.display`. The following commands also install the Jupyter Notebook frontend and kernel.

Create and activate a local environment, then install the dependencies and open the notebook.

```sh
python3 -m venv .venv-local
. .venv-local/bin/activate
python -m pip install -r requirements.txt
python -m pip install notebook ipykernel
python -m notebook notebook/Data_Centre_Thermal_Simulation.ipynb
```

Choose the matching Python 3 kernel. Restart it and select **Run All** to execute cells in order. Launch Jupyter from the activated environment so the cell 2 pip command uses that environment. To retain the exact saved outputs, work on a copy of the [notebook](../notebook/Data_Centre_Thermal_Simulation.ipynb).

Expected model signatures include the **28.18 °C** maximum temperature and **41.82 kW thermal** peak cooling at full load in cell 10, the 500-case same-seed reproducibility message, and the four rack cells at the localized spatial maximum. Cells 16, 18, 21, 23, and 25 have executable code and no saved execution outputs. A complete run generates their outputs, including six spatial plots. See the [notebook implementation](05_Notebook_Implementation.md).

## Local browser

Open [`docs/index.html`](../docs/index.html) in a browser with JavaScript enabled. The browser tab is titled **Data Centre Thermal Simulation**. The app starts in **Single-Zone** mode and runs directly from the HTML file. You can also serve it locally from the repository root.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

For the optional server, open `http://127.0.0.1:8000/`. Both modes use Canvas 2D, `requestAnimationFrame`, typed arrays, and modern JavaScript. The archived browser run used Chrome 158 from a local file. Browser-specific minimum versions, compatibility with Edge, Firefox, and Safari, and broader touch and assistive-technology coverage remain unverified.

### Live verification and the layout comparison

- **Single-Zone live run.** For the default case, select **Start** and wait for completion. The **Notebook baseline comparison** panel recalculates and checks a separate fixed default baseline when the live run finishes, even if the live settings were customized.
- **2D Spatial live run.** Use the default numeric settings and uniform distributions for both server heat and cooling, select **Reset**, and then **Start**. After 24 simulated hours, read the **Notebook spatial baseline comparison** panel. A custom 2D run instead shows **Spatial numerical validation** for its internal numerical checks.
- **Four-scenario comparison.** In 2D Spatial mode, select **Compare Heat Distributions**. It runs A–D at fixed baseline settings independently of the live controls and displays a separate table and four final heatmaps.

See the [user guide](../USER_GUIDE.md#interpret-the-verification-results) for interpreting the panels and the [verification register](08_Verification_and_Validation.md#verification-register) for the recorded results.

## Colab and hosting

| Item | Setup and verification status |
| --- | --- |
| Google Colab | The notebook can be opened in a fresh Python runtime and run from top to bottom. Cell 2 installs its numerical and plotting dependencies. Fresh Colab execution and runtime remain unverified. |
| GitHub Pages | The repository is structured for branch publishing from the `docs/` directory on `main`, with [`index.html`](../docs/index.html) and the [`.nojekyll` marker](../docs/.nojekyll). Hosted availability remains unverified. |

## Local execution evidence

On 27 November 2026, the audit ran all 12 original notebook code cells in order in a newly started local Jupyter Python kernel, with a temporary working directory. The interpreter came from the supplied inner virtual environment. The host was macOS 26.0.1 arm64 with Python 3.13.7, NumPy 2.5.5, Matplotlib 3.11.2, IPython 9.19.1 and ipykernel 7.4.0. Cell 2's original pip command ran with the local environment active. Already-installed dependencies were available, so this does not demonstrate a clean package installation. Original saved outputs and the notebook file were preserved. The fresh run captured stream and display outputs and original plotting code produced 11 PNGs. Supplementary calculations reran the relevant solver and experiment cells in a fresh Python process to extract arrays and run the 0.1 s comparison. [Notebook output](evidence/notebook_fresh_execution.txt) and [supplementary output](evidence/notebook_supplementary_calculations.txt).

The browser audit used headless Google Chrome 158.0.8127.38 local to the machine, opened a byte-identical temporary HTML copy and dispatched real DOM controls. The harness supplied a deterministic animation callback queue for accelerated progress through the app's own animation steps and rendering. It sampled both live modes, the comparison and state restoration, a non-default run, numeric and distribution editing, pause/resume, an injected invalid spatial field and Reset recovery, and one 390 px layout check. It did not measure native frame timing. [Browser captures](14_Documentation_Evidence_Index.md#generated-evidence).

The [source integrity record](evidence/source_integrity.json) preserves the file paths and SHA-256 hashes of the audited snapshot. It records that the notebook contents were identical before and after its rename at that time. The command above launches the notebook at its current path.
