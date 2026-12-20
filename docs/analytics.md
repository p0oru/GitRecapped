# How the recap is calculated

## Contributions and streaks

The contribution calendar supplies the total, active days and monthly counts. A day is active when the calendar counts at least one contribution. Contributions per active day is the calendar total divided by active days. Active-day percentage divides active days by the number of UTC dates from January 1 through the recap's last covered date, inclusive. Calendar measures are unavailable when GitHub's calendar could not be read.

Monthly totals use the dates shown by GitHub's calendar. The busiest month's share is its count divided by the calendar total. A streak is a run of consecutive active days within the selected period. The current streak ends at the last covered date. If that date has zero contributions, the current streak is zero. The longest inactive period is the longest run of zero-count days, including runs at either end of the period.

Personal records include the highest-count day and the most active rolling seven-day window. In the first seven days of a year, the window contains every covered date. The week record is dated by its starting day. Ties go to the earliest day, week, month or streak. A zero-contribution calendar has no busiest day, week or month.

## Commit schedule

The schedule uses attributable public commit author dates from the available sample. Commits are assigned to a local hour and weekday in the selected time zone. The time zone only affects the schedule, schedule-based archetypes and the Coding DNA derived from them. The contribution calendar keeps GitHub's dates.

Weekends are Saturdays and Sundays. Morning covers 5 a.m. through 11:59 a.m. Evening covers 5 p.m. through 11:59 p.m. Each share divides the number of matching sample timestamps by the total sample size. The heatmap counts timestamps in each weekday and hour. Ties for a peak go to the earlier hour or the earlier weekday in a Sunday-first week. With no timestamps there is no peak or schedule pattern to infer. Commit timestamps can be sparse and describe when commits were recorded.

## Languages, repositories and people

Language percentages divide each language's bytes by the total measured bytes across the public repositories included in the recap. Each repository contributes its current language mix once. The result depends on which repositories and language readings are available. It reflects repository composition today and cannot establish what the developer personally wrote during the selected year.

External contributions are the recorded public contributions to repositories whose owner differs from the developer's login. An external repository may belong to the developer's organization or team. Totals can be lower than the actual activity when GitHub returns only some repository details. Coding circle counts are based on attributable public interactions collected by the data source.

## Developer archetypes

Every candidate has a published eligibility threshold and a score between 0 and 100. In the table, a scaled count or percentage increases linearly to 100 at its stated target and stays at 100 above that target. Missing values contribute zero to their score. A candidate must still meet its eligibility threshold. The strongest eligible score wins, in table order if scores tie. The runner-up appears if its score is at least 35, at least 70% of the winner's, and within 16 points of the winner. Displayed scores are rounded after selection.

| Archetype | Eligibility | Score |
| --- | --- | --- |
| The Builder | At least 12 commits | 80% commits scaled to 320 and 20% contributions to the most active public repository scaled to 180 |
| The Maintainer | At least 6 merged pull requests plus issues closed by the developer | 72% of the stronger signal and 28% of the weaker, with merged pull requests scaled to 36 and issues closed scaled to 20 |
| The Night Owl | At least 12 sampled commits and at least 35% from 10 p.m. through 4:59 a.m. | Night share scaled to 80% and multiplied by the sample size divided by 40, capped at 1 |
| The Explorer | At least 4 measured repositories | 80% repository count scaled to 18 and 20% share of repository contributions outside the most active public repository |
| The Early Bird | At least 12 sampled commits and at least 35% from 5 a.m. through 9:59 a.m. | Early share scaled to 80% and multiplied by the sample size divided by 40, capped at 1 |
| The Collaborator | At least 4 submitted reviews or 8 public interactions | 72% of the stronger signal and 28% of the weaker, with reviews scaled to 27 and recorded interactions scaled to 35 |
| The Consistency King | A streak of at least 7 days or at least 30 active days | 55% longest streak scaled to 75 days and 45% active-day share scaled to 60% |
| The Weekend Warrior | At least 12 sampled commits and at least 40% on Saturday and Sunday | Weekend share scaled to 80% and multiplied by the sample size divided by 40, capped at 1 |
| The Polymath | At least 3 languages each contributing at least 5% of measured repository bytes | A measure of how evenly bytes are spread among languages. The score is 100 times the Shannon entropy of the shares divided by the natural log of 5, capped at 100 |
| The Open Source Champion | At least 2 measured external public repositories and 7 contributions to them | 50% external repositories scaled to 9 and 50% external contributions scaled to 80 |

The explanation beside each archetype shows the observed activity that supported it. Archetypes reflect patterns in the available data and can change with the period, sample, time zone or access to private aggregate activity.

## Coding DNA

Read the outer color bars clockwise from January. Their lengths track each month's contributions relative to the busiest month. The 24 ticks just inside the calendar track mark sampled local commit hours, with midnight at the top. The language ring shows the shares of measured repository bytes of 0.7% or more. The weave widens and bends with contribution volume, active days and the longest streak. Orbit marks reflect repository count, up to 24, and links near the center reflect the available review and interaction counts.

The shape is derived deterministically from the measurements. The same inputs produce the same SVG, which can be scaled for image exports. A schedule with no sample has no weighted hour ticks and a calendar with no contributions has no weighted month bars.

## Comparing years

An incomplete year is compared through the same UTC month and day in the previous year. February 29 maps to February 28 in a non-leap prior year. If older data covers a wider window, dated calendars and timestamp samples can be clipped to the cutoff. Period totals and repository samples can only be compared when both cover the matching window. The comparison is unavailable if the account did not exist in the prior window, the sources differ, or the prior data ends before the matching cutoff.

Absolute change is the selected year's value minus the comparison year's value. Percentage change divides the absolute change by the prior value. A zero baseline still permits an absolute change. Missing inputs leave the corresponding change unavailable. Language share differences are expressed in percentage points and compare the available current composition of the repositories from each period. They are shown when both years have measured language bytes.
