# Recovery Desk | Open Agentic Web Challenge

**Build a browser-based desk that answers one question for a manufacturing planner. Can we keep Friday's production run on schedule, and what is the cheapest feasible recovery?**

Proposed scope as of 16 December 2026. Assume one builder, synthetic data, three public HTTPS origins and no real orders. The workspace contains a Python 3.14 package skeleton. Start with a static JavaScript application and keep Python available for later integrations.

## The decision the demo must prove

A delayed shipment leaves the plant short 400 units of part P-17. Stock runs out Friday at 14:00 UTC. The original shipment arrives Monday. The planner asks “Can we keep the line running without exceeding my expedite limit?”

The supplier offers a partial release of exactly 400 units Thursday at 12:00 UTC for a $300 premium. The carrier publishes the following options from that warehouse. All figures are fictional incremental costs in USD for the entire shipment. The plant needs one hour to receive the goods.

| Service | Pickup Thursday | Arrival Friday | Ready for use | Total premium | Decision |
|---|---|---|---|---:|---|
| Economy | 15:00 | 15:00 | 16:00 | $500 | Two hours late |
| Priority | 14:00 | 11:00 | 12:00 | $950 | Cheapest on time, two hours spare |
| Express | 13:00 | 08:00 | 09:00 | $1,450 | On time, exceeds $1,200 limit |

The buyer should see **Priority for $950** with source records and the arithmetic. Change the private limit to $900 and the same evidence should produce an escalation for $50 above policy. Move release to 14:30 and neither on-time pickup works. Show “No feasible recovery” with a reason. These changes prove the recommendation depends on both partners and buyer policy.

Choose this workflow first because the result is testable with a clock and a calculator. Vendor onboarding needs credible issuer verification and claims need adjudication authority. Revisit those after a pilot.

## Architecture and ownership

Use the upstream starter runtime unchanged initially. Build a custom operations interface around it. Keep the conversation available alongside an exception queue, comparison table, approval panel and expandable evidence timeline.

| Deployable | Agent responsibility | Grounded site capability |
|---|---|---|
| Buyer desk | Read shortage, coordinate peer calls, explain recommendation | Read local case, evaluate offers, save an approved simulation |
| Supplier site | Match SKU and quantity to an available lot | Inspect fixture inventory, show quantity, warehouse, release time, premium and expiry |
| Carrier site | Match lane, weight and pickup window to service | Inspect timetable, show pickup cutoff, arrival, freight premium and expiry |

Each site works independently with its own UI. Publish a browser runtime, agent-manifest.json, resolved Neuro SAN JSON graph and links.json at each site base. Use name, front_man and hocon entries as described in the current profile. Allow credential-free cross-origin reads of public artifacts. Bind the buyer's symbolic supplier and carrier references to exact network URLs. Never fetch partner JavaScript into the buyer page.

### One case from start to finish

1. Load the order through a buyer-owned read action. Keep the limit, ERP account and internal notes in local policy state outside model inputs. Show the selected inference provider and the fields it receives.
2. Ask separately before contacting each new partner origin. Display the purpose and proposed fields. A refusal prevents even a manifest fetch. Respect new origins on redirects. If a partner declines or fails, mark the comparison incomplete.
3. Resolve each approved manifest by exact network name and instantiate the peer graph in the buyer tab. For the first demo, publish small, versioned public offer tables as data in peer graph context. Include record IDs. Validate returned IDs and values against those published records. Test this path before designing richer integrations. A partner's local UI actions are not automatically callable from the buyer.
4. Request availability by SKU and quantity. Use the returned warehouse, release time and shipment weight to request carrier options for the destination zone. A carrier quote depends on the supplier response, so sequence these calls. Parallelize only independent alternatives.
5. Use plain JavaScript to reject invalid, expired or mismatched records, insufficient quantity, missed cutoffs and late arrivals. Compare money in integer cents and times in UTC. Rank eligible options by premium then readiness. The model explains the result using record IDs. Never let model output override the calculation.
6. Preview the exact local action and arguments. On confirmation, recheck quote freshness, policy and case revision. Save a simulated recovery decision once per case revision in buyer-local storage. Cancellation writes nothing. Show an exportable redacted receipt with timestamps, origins, quote IDs, inputs, formula, consent events and decision. Label it as a simulation. No inventory is reserved or freight booked.

For production, replace public offers with authorized live quote capabilities. Require separate approval and confirmation on each owning origin for actual commitments. Handle partial success explicitly. An uncertain write requires reconciliation before any retry.

## Reference scope

[The platform plan](BUILD_PLAN.md) governs delivery. Start with the supplier and buyer only. Use a fixed freight table on the buyer side until a separate carrier is generated. The full scenario above is the expansion test. Repeat it after a supplier release-time change to prove the publisher updates every affected surface.

## Optional downstream pilot for manufacturers

Sell to a manufacturing supply-chain operations lead responsible for urgent freight. Start with one plant, one supplier and one carrier. Ask for 20 anonymized historical delays and compare the desk against actual planner decisions in read-only mode. Capture baseline and assisted minutes, deadline feasibility, quote accuracy, premium, overrides and partner setup hours. Count unresolved cases.

Proposed pilot gate: at least 30% lower median active handling time, zero unapproved commitments, and every recommendation traceable to current records. Require planner review of every disagreement. These are targets. No savings have been measured.

Monthly labor value = cases per month × average minutes saved per case ÷ 60 × loaded hourly cost. Subtract inference, hosting, integration and support costs. Track freight savings separately against comparable feasible alternatives. Exclude hypothetical avoided downtime from booked savings.

Offer a fixed-price integration pilot, then test a per-plant subscription for monitored exceptions, ERP connectors, access controls and retained evidence. Validate willingness to pay with the budget owner before building background infrastructure. The first discovery question is whether partners can provide reliable pickup-ready times and quote expiry. Without those, keep the product advisory.
