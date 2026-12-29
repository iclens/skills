# Goals and visits

Open the saved **Goal** and compare the ordered event names, property filter
and time limit. Check **Events** for missing or renamed steps. A total of
page views, events or people cannot substitute for starts.

- A goal needs visit counting. Steps must occur in order within one visit
  and within the goal window measured from its first start. The limit is
  inclusive. A longer goal window cannot join two visits. Compare inactivity
  settings, expiry and the available history.
- Use the first step count as eligible starts and the last as completions.
  The collector holds back unfinished starts whose window is still open at
  the report end. It counts an already completed visit. Report still-going
  visits and unlinked events separately. Do not add them to the denominator.
- A zero denominator has no rate. For 1–9 eligible starts the goal detail
  warns that there are too few visits. Give counts and withhold a trend
  conclusion. Check remaining coverage even above that threshold.

For each transition, subtract the next step from the preceding one. Divide
by that preceding step for the loss rate. Compare rates as well as counts,
especially when traffic changed. Use unrounded counts for calculations.

| Period | Started | Submitted | Paid | Paid / started |
| --- | ---: | ---: | ---: | ---: |
| Earlier | 200 | 180 | 150 | 75% |
| Later | 200 | 180 | 120 | 60% |

Here the first change is after submission. Losses there rose from 30 to 60
and overall conversion fell 15 percentage points. Check whether the payment
event was still recorded on the later release before inferring lost sales.
