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

1. **Onboard without OAuth.** Accept the Terms at sign-up. The first screen asks where the creator is starting from:
   - **I have an existing account.** Drop in whatever they have, in any mix: YouTube Studio exports (.zip or .csv), deal trackers (.xlsx, .csv), affiliate network reports, contracts or recap emails (.docx, .txt), or pasted text. KYN reads them in the browser, shows what it recognised, and lists past sponsorships with one checkbox each. Only name and channel name need typing; typical views, niche and audience are filled in from the files. Past sponsorships become completed campaigns whose results personalise forecasts from day one.
   - **I am new to sponsorship.** Paste a YouTube channel link: KYN looks the channel up, the creator confirms what it found and optionally adds audience countries. Entering numbers by hand or uploading a Studio CSV remain for creators who aren't on YouTube.
   - **New channels (Beta).** Channels with fewer than five videos to compare can start on the new-creator path ("Just starting out?" on the channel-link screen): they give the views they expect, and every forecast built on it is labelled as their assumption (a Scenario) until their own videos take over. A channel link with too little history suggests this path.
   Connecting YouTube is optional either way. Files can be added later from Campaigns → Import from files. Right after the profile is created, KYN asks once whether the creator's own analytics may help improve estimates for everyone (opt-in, changeable in Settings → Data).
2. **Audience Intelligence.** KYN classifies videos by niche, topic, format and buying intent, and shows why. The creator can correct any label.
3. **Discover.** Search 144 source-linked sponsor programs, filter them, and see recommendations matched to the content mix.
4. **Hitlist.** Save sponsors and rank them by projected approved conversions, or switch to expected earnings. Unsupported forecasts sit in their own section.
5. **Analyze.** Open any sponsor or arbitrary offer (commission, flat payout, fixed fee or hybrid). Edit assumptions, and see break-even, sensitivity, a Monte Carlo range and negotiation targets update immediately. Compare offers. Save immutable snapshots.
6. **Outreach.** Add a sponsor to the pipeline, generate a personalised draft, edit and copy it, then open it in your own email client. Confirm "I sent this" to start follow-ups (after 5 business days, then 7). Log replies, terms and notes, and move stages.
7. **Campaigns.** Turn a secured deal into a campaign with its original forecast frozen. Import results from CSV or by hand, or import past sponsorships from files. "Your sponsorship numbers" shows the creator's own rates per conversion type and their fee per 1,000 views. Final results personalise future forecasts (Beta-Binomial), and the hitlist re-ranks with an explanation for each move.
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
