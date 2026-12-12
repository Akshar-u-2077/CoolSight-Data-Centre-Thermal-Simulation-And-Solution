# CoolSight

Intelligent cooling monitor & thermal simulator for data centres — zero-dependency Node.js API + web dashboard/simulator, standalone simulator, plus an optional Expo mobile companion app.

## Key Capabilities

- **Uniform vs. Localized Cooling Simulation & Fault Modeling:** Compare distributed 600-cell cooling against perimeter CRAH columns (`x=0, 29`) under scheduled or live cooling interruptions.
- **Sensor Telemetry Detection & Fan Health Pre-Warning:** 12 virtual hall sensors detect airflow collapse, rapid `dT/dt` rises, fan degradation pre-warnings, and stale sensor dropouts. When sensors detect a damaged fan, nearby healthy fans automatically boost to 100% RPM until the damaged fan is repaired.
- **Built-In Safety Rules (Automatic Setpoint Lock):** Six safety rules automatically block any setpoint increases in both the simulator UI and the REST API (`409 Conflict`) whenever cooling is interrupted, the hall is recovering, a rack is hot/forecast-breaching, or telemetry is stale.
- **Triage Map for Operators:** Prioritized `P1–P4` floor map & queue with ETAs and concrete remediation actions.
- **Post-Outage Hall Recovery:** Tracks 4-stage thermal recovery, cooling capacity saturation, and Uniform vs. Localized diffusion lag after cooling returns.

## Prerequisites

- **Node.js 22.6+** (uses `--experimental-strip-types` to run TypeScript directly in `apps/api`)
- **Expo Go** on your phone *(optional, only needed for the mobile app)*

## Setup & Run

### 1. API + Web (required)

`apps/api` has zero npm dependencies, so no install step is needed. From the repo root (`coolsight/`):

```bash
npm --prefix apps/api start
```

Open in your browser:
- Landing page: http://localhost:4000
- Simulator: http://localhost:4000/simulator

*(Defaults to port `4000`. Override with the `PORT` environment variable if needed.)*

### 2. Mobile App (optional)

1. Find your computer's local LAN IP (e.g., `ipconfig` on Windows or `ifconfig` / `ip a` on macOS/Linux).
2. Update `API_BASE` in `apps/mobile/App.tsx` to `http://<YOUR_LAN_IP>:4000`.
3. Install dependencies and start Expo:

```bash
cd apps/mobile
npm install
npx expo start
```

Scan the QR code with Expo Go on a phone connected to the same network.

## Project Structure

```text
coolsight/
├── apps/
│   ├── api/       # Zero-dependency Node.js REST API + static server (port 4000)
│   ├── web/       # Landing page (/) and simulator (/simulator)
│   └── mobile/    # Expo SDK 58 companion app
├── packages/
│   └── core/      # Shared TypeScript types, forecast model & safety rules
├── data/          # Normalized telemetry dataset & manifest
└── prd.md         # Product Requirements Document
```
