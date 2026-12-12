# Product Requirements Document

## Intelligent Cooling Monitor for Data Centres

**Product name:** CoolSight  
**Document status:** Draft for hackathon / MVP  
**Version:** 1.0  
**Date:** 11 December 2026

---

## 1. Summary

CoolSight is a monitoring and advisory system that uses rack-level temperature, power, and airflow readings to show where a data centre is overcooled and where a rack is approaching its thermal limit. It recommends setpoint changes that cut cooling energy without putting servers at risk.

Operators today often cool an entire room to protect a few hot spots. CoolSight gives them a rack-level view and a simple prediction of which racks will heat up, so they can raise setpoints only where there is headroom.

The first release **recommends** changes. A human operator approves them. Automatic control of cooling plant is out of scope until the recommendation quality is proven.

---

## 2. Problem

Cooling is one of the largest electricity costs in a data centre. Operators set it conservatively because they cannot see heat at rack level. The whole room stays colder than it needs to be, and every adjustment is a guess.

| What happens today | Why it wastes energy or creates risk |
| --- | --- |
| One cold setpoint for the whole room | Cool racks are overcooled to protect a few hot ones |
| No clear hot-spot map | Operators cannot raise temperature where there is headroom |
| Manual checks | Problems are found late, or never linked to power and airflow |
| No short-term forecast | A rack can approach its limit before anyone reacts |

---

## 3. Goals and non-goals

### Goals

1. Show live rack temperature, power, and airflow in one place.
2. Flag racks that are hot now, or likely to become hot soon.
3. Identify zones that are cooler than they need to be.
4. Recommend cooling adjustments that save energy and stay inside safety limits.
5. Let an operator accept, reject, or adjust a recommendation.
6. Fit alongside existing sensors and building-management systems rather than replacing them.

### Non-goals (v1)

- Directly commanding chillers, CRAC/CRAH units, or valves.
- Replacing the building management system (BMS).
- Training large machine-learning models on site.
- Predicting hardware failure, power outages, or fire/smoke events.
- Multi-site fleet management.

---

## 4. Users

| User | What they need |
| --- | --- |
| **Data centre operator** | A clear view of hot racks and safe places to ease cooling, plus a recommendation they can act on during a shift |
| **Facilities / energy manager** | Evidence of energy saved and proof that thermal limits were not breached |
| **Site engineer** | Sensor health, rack metadata, and a log of every recommendation and decision |

The primary user for the interface is the **operator on shift**. The screen must be readable at a glance, including by someone who is not a data scientist.

---

## 5. User stories

1. As an operator, I want a floor map of racks coloured by temperature risk, so I can see hot spots without opening each rack.
2. As an operator, I want an alert when a rack is near its thermal limit, so I can act before equipment is at risk.
3. As an operator, I want a short forecast (about 15–30 minutes) of rack temperature, so I am not only reacting to the current reading.
4. As an operator, I want the system to point out zones that are colder than necessary, so I know where cooling can be reduced.
5. As an operator, I want a recommended setpoint change with the reason and the safety margin, so I can decide whether to apply it.
6. As an operator, I want to accept, reject, or edit a recommendation, so a person stays in control.
7. As an energy manager, I want an estimate of cooling energy saved by accepted recommendations, so I can show the value of the change.
8. As an engineer, I want stale or failed sensors flagged, so I do not trust a bad reading.
9. As an engineer, I want every recommendation and operator decision stored, so we can review what happened after an incident.

---

## 6. How the system should work

```text
Sensors (temperature, power, airflow)
        │
        ▼
Ingest and check data quality
        │
        ▼
Simple predictive model (per rack)
        │
        ├── Risk flags (hot now / heating up)
        └── Headroom flags (safely cooler than needed)
                │
                ▼
        Recommendation engine
        (only suggests changes inside safety limits)
                │
                ▼
        Operator dashboard
        accept / reject / adjust
                │
                ▼
        Audit log and energy estimate
```

### 6.1 Data the system uses

Each reading is tied to a **rack** (and, where available, a zone or cooling unit).

| Signal | Why it matters | Example unit |
| --- | --- | --- |
| Inlet temperature | Main safety signal for the servers | °C |
| Outlet / exhaust temperature (if available) | Shows how much heat the rack is adding | °C |
| IT power | Heat the rack is producing | kW |
| Airflow | Whether cool air is actually reaching the rack | m³/s or % of design |
| Cooling setpoint (zone or unit) | What the operator can change | °C |
| Timestamp and sensor health | So stale data is not treated as live | — |

If a site does not have airflow sensors, the system still runs on temperature and power, and marks airflow-based insights as unavailable.

### 6.2 Simple prediction

The model must be explainable and cheap to run. v1 uses a **per-rack trend model**, not a black-box model:

- Look at the recent inlet-temperature trend (for example the last 15–30 minutes).
- Adjust the expected rise using IT power (more power means more heat) and airflow when it is present (less airflow means heat clears more slowly).
- Forecast inlet temperature about **15 and 30 minutes** ahead.
- Show the operator the main reason: “temperature is rising”, “power increased”, or “airflow dropped”.

The forecast is a decision aid. It is not a guarantee. The UI must show it as an estimate.

### 6.3 Risk and waste

**Thermal risk (act to protect equipment)**

- Inlet temperature is at or above the site warning limit.
- Forecast says the rack will cross the warning limit within 30 minutes.
- Airflow is far below design while power is high.

**Cooling waste (safe to consider easing cooling)**

- Inlet temperature is well below the warning limit, and the forecast stays below it with a defined safety margin.
- Neighbouring racks in the same zone also have headroom. One hot rack blocks a warmer setpoint for that zone.

Default limits ship as configurable settings, not hard-coded magic numbers. A typical starting point aligned with common data-centre practice:

| Level | Inlet temperature | Meaning |
| --- | --- | --- |
| Comfortable | at least 3°C below warning | Headroom exists |
| Warning | site setting, default 27°C | Operator should watch this rack |
| Critical | site setting, default 32°C | Do not raise setpoints; consider more cooling |

Sites can change these values. The product must not recommend a change that pushes any rack in the affected zone to the warning level.

### 6.4 Recommendations

A recommendation is a small, specific action:

- Which zone or cooling unit.
- Current setpoint and suggested setpoint (warmer to save energy, or cooler to protect a hot rack).
- Maximum step size per suggestion (default **1°C**) so changes stay gradual.
- Which racks are protected, and the forecast temperature after the change.
- Plain-language reason.
- Estimated cooling-energy effect (directional is acceptable in v1: “small / medium saving”, with a kWh estimate when plant efficiency data exists).

**Safety rules (must all pass before any warmer setpoint is offered or allowed):**

1. No rack in the zone is in warning or critical state.
2. No rack in the zone is forecast to reach warning within 30 minutes after the change.
3. Sensor data for the zone is fresh (default: newer than 2 minutes; configurable).
4. The step does not exceed the maximum step size.
5. A cooler setpoint is recommended instead when any rack is in critical state.
6. Cooling system is active (no interruption/outage) and hall thermal recovery has stabilized.

If any rule fails, both the UI and API automatically block setpoint increases and explain why.

---

## 7. User interface

The operator view has four areas:

1. **Floor / rack map** — racks coloured green (headroom), amber (watch), red (warning or critical). Stale sensors are grey, not green.
2. **Watch list** — racks closest to their limit, with current temperature, forecast, power, and airflow.
3. **Recommendation card** — one clear action, the reason, the safety margin, and buttons: Accept, Reject, Adjust.
4. **Activity log** — what was suggested, what the operator did, and when.

The energy manager view adds:

- Count of accepted recommendations.
- Time spent in warning/critical by rack.
- Estimated energy avoided, clearly labelled as an estimate.

### Interface principles

- One primary action per screen region. Do not hide the safety status behind charts.
- Colour is never the only signal. Each rack also has a text status for people who do not see colour differences well.
- Alerts state the rack, the limit, and the suggested next step.
- Keyboard access for Accept, Reject, and navigation.
- Readable at 1280px width and on a tablet used in the data hall.

---

## 8. Integration

CoolSight is an overlay. It reads data the site already collects and writes recommendations and decisions to its own store.

| Integration | v1 expectation |
| --- | --- |
| Sensor feed | CSV upload for the demo; MQTT or a REST pull for a live site |
| Rack inventory | CSV or JSON: rack id, zone, warning limit, critical limit |
| BMS / DCIM | Read-only setpoint where an API exists. No write-back in v1 |
| Identity | Single shared operator login is acceptable for the hackathon demo. Role separation is required before production |

**Demo mode** ships with a sample hall (several zones, mixed hot and cold racks) so judges can see a recommendation without live hardware.

---

## 9. Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1 | Ingest rack temperature, power, and optional airflow with timestamps | Must |
| FR-2 | Reject or grey-out readings older than the freshness window | Must |
| FR-3 | Show current status per rack against configurable limits | Must |
| FR-4 | Forecast inlet temperature 15 and 30 minutes ahead per rack | Must |
| FR-5 | Flag racks at risk now or within the forecast window | Must |
| FR-6 | Flag zones with cooling headroom | Must |
| FR-7 | Recommend a setpoint step only when safety rules pass | Must |
| FR-8 | Let the operator accept, reject, or adjust, and store the decision | Must |
| FR-9 | Explain each recommendation in plain language | Must |
| FR-10 | Estimate energy impact of accepted warmer setpoints | Should |
| FR-11 | Provide a sample data set and demo hall | Must |
| FR-12 | Export the decision log as CSV | Should |
| FR-13 | Alert on sensor dropout | Should |

---

## 10. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Freshness | Dashboard reflects a new reading within 5 seconds of ingest |
| Safety default | If data is missing or stale, do not recommend warmer setpoints |
| Explainability | Every recommendation lists the racks and rule results that allowed it |
| Availability | A missed sensor cycle degrades to “last known + stale”, not a false “all clear” |
| Privacy | No personal data beyond operator identity on the audit log |
| Accessibility | Status is text plus colour; contrast meets WCAG AA for text |
| Deployment | Runs as a small web app with a local database; no cloud account required for the demo |

---

## 11. Success metrics

Measured on the sample hall and, if available, a replay of historical readings.

| Metric | Target for the demo |
| --- | --- |
| Hot racks correctly flagged before they cross the warning limit in replay | At least 90% |
| False “all clear” on a rack that is already over the warning limit | 0 |
| Warmer-setpoint recommendations that would push any rack over warning | 0 |
| Operator can see status, reason, and decision controls without training | Qualitative, confirmed in a 5-minute walkthrough |
| Cooling reduced in overcooled zones in the sample scenario | At least one accepted warmer setpoint with all racks still in headroom |

Energy saved is reported as an **estimate**. The product must not claim a precise utility-bill reduction unless plant power is measured.

---

## 12. MVP scope

**In the first build**

- Sample data for one hall with at least two zones.
- Live-updating dashboard (polling or a short refresh).
- Trend forecast per rack.
- Risk flags, headroom flags, and one recommendation at a time per zone.
- Accept / reject / adjust and an audit log.
- Configurable warning and critical limits.

**Later**

- Write-back to the BMS after a proven recommendation record.
- Per-site model calibration.
- Multi-hall and multi-site views.
- Measured cooling-plant kW instead of estimated savings.
- Pager / email alerts and role-based access.

---

## 13. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Bad sensor causes a false “safe to warm up” | Freshness checks; missing data blocks warmer recommendations |
| Forecast is wrong | Small setpoint steps; human approval; show uncertainty in plain language |
| One hot rack is hidden by a zone average | Rules run per rack; the hottest rack in the zone blocks a warmer setpoint |
| Operators distrust a black box | Use a simple trend model and show the reason |
| Energy estimate overclaims savings | Label estimates; prefer “direction and relative size” without plant meters |

---

## 14. Open questions

1. Which temperature is the contractual safety limit at the pilot site: cold-aisle inlet, or a manufacturer maximum?
2. Does the site already expose setpoint and cooling-unit power, or only rack sensors?
3. How are racks grouped into a zone that shares one setpoint?
4. Is airflow measured, inferred from fan speed, or unavailable?
5. Who is allowed to accept a warmer setpoint on a live shift?

---

## 15. Acceptance demo

A judge or operator can, in one sitting:

1. Open the demo hall and see at least one red (or warning) rack and one green zone.
2. Open the hot rack and read current temperature, forecast, power, and why it was flagged.
3. Read a recommendation to warm an overcooled zone, including the racks checked and the safety margin.
4. Accept it and see the decision in the log.
5. See a second case where the system **refuses** to warm a zone because one rack is too hot or its sensor is stale.