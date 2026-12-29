# Errors and releases

1. In **Problems**, narrow to the affected route and period. Compare error
   occurrences with affected visits. Repeated errors from one visit can
   dominate the total. If visit counts are unavailable, label the unit.
2. In **Errors** and **Releases**, compare first occurrence, version coverage
   and affected share. A release near the onset is a lead. Check browser,
   network and device mix before attributing the change.
3. Match site, release, exact generated script including its build suffix,
   line and column to an authorized map. A stale map can produce a plausible
   wrong line. If unmatched, keep the generated location unresolved and
   request a separate map review through `instrument-icp-frontend`.
4. Compare the same percentile, units and population in **Speed** and
   **Calls**. A slower largest contentful paint with stable call times
   supports checking assets and rendering first. Browser call time also
   includes transport. A slow call alone cannot isolate canister execution.

If a matching method and time window exist, hand off the backend question.
Keep browser and server measurements separate. Missing sampled requests
leave a gap. Do not join records using private visitor identifiers.
