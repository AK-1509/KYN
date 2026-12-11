# Product

**Find sponsors your audience will actually buy from. Know what your audience is worth.**

## Who it's for

Independent creators (YouTube first) who negotiate their own sponsorships. They want to know which brands their viewers will really buy from, what a deal is likely to pay under its actual terms, and how to run outreach without a sales team.

## Core promise and limits

KYN estimates *consumer conversions*: clicks, purchases, sign-ups and installs from a creator's audience. It shows exactly what each estimate rests on. It is honest about weak evidence:

- Each stage of every forecast shows its evidence class (Creator observed, Merchant observed, Comparable industry benchmark, Broad proxy, User assumption, Unavailable).
- When a stage has no defensible rate, the result is **Needs more data**, not a number.
- A forecast that rests on the creator's own assumptions is called a **Scenario**.
- Earnings are shown only when the program's terms are known or entered.
- Opportunities with different conversion types are never ranked against each other, and mutually exclusive opportunities are never added into a single "potential revenue" total.

## User journey

1. **Onboard from a channel link.** Accept the Terms, paste a channel link, and confirm what KYN found. Typing numbers in, uploading a YouTube Studio CSV or connecting YouTube are alternatives. Right after the profile is created, KYN asks once whether the creator's own analytics may help improve estimates for everyone (opt-in, changeable in Settings).
   - **New creators (Beta).** Channels with fewer than five videos to compare can start on the new-creator path: they give the views they expect, and every forecast built on it is labelled as their assumption (a Scenario) until their own videos take over. A channel link with too little history suggests this path.
2. **Audience Intelligence.** KYN classifies videos by niche, topic, format and buying intent, and shows why. The creator can correct any label.
3. **Discover.** Search 144 source-linked sponsor programs, filter them, and see recommendations matched to the content mix.
4. **Hitlist.** Save sponsors and rank them by projected approved conversions, or switch to expected earnings. Unsupported forecasts sit in their own section.
5. **Analyze.** Open any sponsor or arbitrary offer (commission, flat payout, fixed fee or hybrid). Edit assumptions, and see break-even, sensitivity, a Monte Carlo range and negotiation targets update immediately. Compare offers. Save immutable snapshots.
6. **Outreach.** Add a sponsor to the pipeline, generate a personalised draft, edit and copy it, then open it in your own email client. Confirm "I sent this" to start follow-ups (after 5 business days, then 7). Log replies, terms and notes, and move stages.
7. **Campaigns.** Turn a secured deal into a campaign with its original forecast frozen. Import results from CSV or by hand. Final results personalise future forecasts (Beta-Binomial), and the hitlist re-ranks with an explanation for each move.
8. **Own your data.** Export everything or delete the account at any time.

## Demo workspace

`/demo` opens a fictional creator, "VestigialHeart", with a populated hitlist, pipeline and a completed campaign. It runs entirely in the browser. Every sponsor, statistic and commercial term in it is fictional, and a persistent banner says so. Nothing it does reaches the server.

## Non-goals for the MVP

- Sending email automatically, in bulk or otherwise.
- Scraping private data, or guessing personal contact details.
- Pooling creators' results to train a shared model.
- Paid data, paid APIs, paid inference or paid hosting.

## Success signals

These are product metrics to watch once real usage exists. None has been measured yet:

- Share of forecasts that are *Forecast* (not *Scenario* or *Needs more data*), rising as creators import results.
- Calibration on the creator's own campaigns (`GET /campaigns/validation/:creatorId`): posterior error vs prior-only error.
- Outreach: confirmed sends → replies → secured deals.
