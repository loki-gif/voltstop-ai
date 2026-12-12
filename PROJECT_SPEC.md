# VoltStop AI MVP — Smart Stop Planner

## Outcome and boundaries

Plan one combined charging and dining stop along a journey. The driver should know when they will arrive, whether they can finish eating and walk back in time, and how much time they save. Recalculate as conditions change. Optimize for a repeatable short live demo before the assumed 13 December 2026, 17:00 IST cutoff. Verify deadline and submission format separately.

Seed a fictional Indian highway corridor with at least two reachable plazas, one unreachable candidate, route legs and three nearby restaurants offering exact-fit, late and takeaway scenarios, two drivers with different vehicles, one operator, two CCS2 ports (60 and 120 kW), one Type 2 port (22 kW), prices in INR per kWh, three café items with prep times and one completed visit. Use synthetic data only. Seed twice without duplicating records. Provide a fresh available slot for each rehearsal.

## Primary journey — Smart Stop Planner

1. Start in the planner. Collect origin, destination, departure date and local time, usable battery capacity (kWh), current and target percentages, connector and maximum vehicle charge power. Show an editable consumption assumption in Wh/km. Collect cuisine and dietary preferences, food budget in INR, expected dining minutes and safety buffer (default five minutes). Validate locations, future departure, units and ranges.
2. Plot the route, stations and selected restaurant on a map with an equivalent accessible list. Show each station's ETA, detour, expected arrival charge, available compatible ports, effective kW, time to target, price and expected destination arrival. Explain exclusions. Reject unreachable legs and show a clear message if the journey needs multiple charges.
3. Discover restaurants near the chosen station. Cards show source, distance, food tags, estimated price, simulated availability, outbound and return walking times, preparation, dining, total duration and margin. Exclude dietary mismatches, unknown required attributes, over-budget and unavailable options from recommendations. Distinguish real place names from simulated service details.
4. Display two aligned timeline lanes. Travel to station, wait if necessary, plug in, walk out, wait for preparation, eat, walk back, finish charging and resume driving to destination. Include clock times, battery changes, charging cost, food subtotal, buffer and minutes saved. Show AI reasoning grounded in these values.
5. Review the selected plan, explicitly confirm the charger and optionally confirm a separate simulated food order after session start. Planning alone holds no inventory. Keep the original café pickup flow available.
6. On charger availability or ETA changes, prep delays and food readiness, update the remaining timeline and notify the driver in-app. Show what changed, minutes short and feasible alternatives. Offer another station before booking, a shorter meal or takeaway when appropriate, or charging alone. Honor existing commitments until explicit confirmation. If already walking or eating, account for progress and avoid suggesting a second order.

### Timing contract

Restaurant duration = outbound walk + preparation + dining + return walk. Recommend only when this duration plus the configured buffer is **less than or equal to** charging duration. Use actual charging time, excluding queue time and unused booked minutes. For an active visit compare remaining activities with remaining charging time. Takeaway omits dining and keeps both walks and prep. Show a conflict even when the only shortfall is the safety buffer.

Compare the same stop performed sequentially with the combined timeline. With a 36-minute charge, 4 minutes out, 8 preparing, 15 eating and 4 back, the restaurant takes 31 minutes. A 5-minute buffer fits exactly. Sequential time is 67 minutes, combined time is 36 and savings are 31. The buffer is slack, not extra activity.

## Driver journey

1. Choose a local demo identity. Show vehicle connector, usable capacity, power limit, current battery, next booking, live session and pickup status. Allow battery and target inputs with 0 ≤ current ≤ 100 and 0 < target ≤ 100. Require target above predicted arrival charge, or above current charge for an immediate session.
2. Browse ports by connector and start time. Show compatibility, power, tariff, station, local time and available, reserved, charging or faulted state. Explain disabled actions. Refresh stale views after reconnect.
3. Choose a continuous run of 15-minute slots sufficient for the estimate, including a current-slot quick start if enough time remains. Review price estimate and interval before booking. Only one driver can hold a port at a time. A conflict offers refreshed choices. Require confirmation for booking, rescheduling and cancellation before start. Expire unused bookings at interval end.
4. Start an owned booking within its interval. Show accelerated simulation clearly, with battery %, delivered kWh, elapsed time, estimated finish and accrued INR. Stop manually or finish at target or slot end. Save exactly one final energy bill. No money changes hands.
5. Browse menu, adjust quantities, review subtotal and order against an active session. Show scheduled prep, preparing, ready and collected. For café pickup aim for readiness at completion. If prep cannot finish in time, display the later pickup before confirmation. Recalculate pending prep on ETA change. For planner meals schedule prep after the outbound walk. Report actual delays or early readiness. On early stop or fault notify the driver and offer revised options without modifying the order. Operator marks collection.
6. Show only the signed-in driver's reservation, session, bill and order history, including cancellations and interruptions. Refreshing a page must preserve committed state.

## Assistant

Use deterministic Python for all timing and validation. Use one tool-calling model to interpret requests such as “Find the fastest compatible port to reach 80% and time a sandwich for pickup.” Query real availability, estimates and menu. Explain selection and alternatives. Ask for missing inputs. Return a review card with exact port, interval, price basis or item quantities, total and pickup. A reservation and an order require separate confirmations. Defer the order until a session exists. A decline, timeout, model failure or invalid response cannot create a booking or order. Offer manual controls when AI is unavailable.

## Operations and quality

- Restrict operations to the operator. Show busy/healthy/total ports, active sessions, delivered energy, order queue, alert status and timestamped live event feed. Inject and clear a port fault. Block new starts, interrupt active charging, finalize delivered energy and flag affected future holds as blocked pending confirmed changes or expiry. Clearing restores availability without resurrecting bookings.
- Use responsive layouts, keyboard navigation, labelled controls, visible focus, text alongside status colors, loading and empty states, actionable errors and a disconnected indicator. Display IST, store UTC. Disable duplicate submits and handle retries server-side.
- On a warm local stack target visible committed changes in a second client within five seconds. Record measured latency and conditions. After a missed event reconcile from authoritative state.
- Demo identities are a local convenience. Exclude production sign-in, real payments, physical hardware, multi-stop route optimization, inventory management, real restaurant reservations, live cloud deployment and live legacy connectivity. HA and Java integration are design deliverables.

## Release gate

Rehearse the README journey from seeded state, including the exact-fit meal, preparation delay, confirmed takeaway, losing booking, declined AI action, fault and recovery. Capture evidence per SCORING_MATRIX.md. Prioritize a stable end-to-end path over optional styling or extra agents. Label every missing capability in the submission.
