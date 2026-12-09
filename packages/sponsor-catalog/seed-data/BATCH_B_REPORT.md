# Batch B report: software_productivity, gaming_entertainment, consumer_technology

Verified on 2026-12-09. All files are valid JSON arrays, follow `SEED_FORMAT.md`, and were checked with a schema script for enums, integer minor units, excerpts of 300 characters or fewer, and duplicate IDs. No ID is duplicated within this batch or against the other seed files in this directory.

## Counts

| File | Records | Status of primary program | All programs by status | verificationMethod |
|---|---|---|---|---|
| software_productivity.json | 30 (target 30) | verified_open 28, unavailable 2 | verified_open 32, unavailable 2 | fetched_official_page 29, search_result_only 1 |
| gaming_entertainment.json | 25 (target 25) | verified_open 16, unavailable 3, historical 6 | verified_open 18, historical 8, unavailable 3 | fetched_official_page 18, fetched_network_listing 7 |
| consumer_technology.json | 26 (target 25) | verified_open 25, unavailable 1 | verified_open 26, unavailable 1 | fetched_official_page 26 |

Required demo brands are included:
- **NordVPN** (`vpn_security`): verified_open, in-house program. New sign-ups earn 100% on 1-month plans and 40% on 1-year or 2-year plans; renewals earn 30%. Cookie window is 30 days.
- **Raycon** (`audio`): verified_open. You apply by emailing the published address partnerships@rayconglobal.com. Commission terms are not public.
- **RAID: Shadow Legends / Plarium** (`mobile_games`): conversionEvent is `install`. The record has three programs:
  - The Plarium affiliate program (verified_open, payout terms not public).
  - The RAID Global Partner Program (verified_open, pays in-game rewards only, no cash).
  - Historical YouTube sponsorships: 750+ tracked deals per SponsorRadar.

### Records by status
- **unavailable:**
  - Notion: the page says it is "not accepting new affiliates".
  - Backblaze: the affiliate program ended on Aug 30, 2025.
  - SteelSeries: the page says it is "currently not accepting new applications".
  - Riot Games: applications open only in set windows, and none is open now.
  - Warframe: invite-only.
  - Elgato: the creator submission portal is temporarily closed.
- **historical** (the only evidence is third-party YouTube sponsorship tracking from SponsorRadar): Lilith Games, HoYoverse (Genshin), Mistplay, Crunchyroll, Corsair, HyperX. The RAID and Opera GX records also each have a historical sponsorship program alongside their open ones.

## New verticals (not in taxonomy)
- `portable_power`: EcoFlow and Jackery (portable power stations).
- `gaming_software`: Opera GX (gaming browser).

## Brands dropped or not found, and why
- **Canva:** affiliate and help pages returned 403 (bot protection). Search snippets suggest affiliate benefits now come only through the Canvassador program.
- **Adobe, Storyblocks, Bluehost:** 403 or Cloudflare captcha. I did not bypass them.
- **1Password:** /affiliate now redirects to a reseller/MSP partner page. No consumer affiliate terms are reachable.
- **Bitwarden:** only a B2B partner program (MSP, reseller, technology).
- **Jasper:** only a B2B solutions-partner program.
- **Honey, Monday.com path variants, Framer:** the obvious affiliate pages returned 404. monday.com was found later at /affiliate-program and is included.
- **Turtle Beach:** the affiliate URL redirects to the homepage, so no program page exists now.
- **Fanatical:** the page is JavaScript-only and the Awin terms page returned 404. Only search-level evidence.
- **Supercell:** creator-code program pages returned 404 or were unreachable, and the revenue share is undisclosed.
- **Kinguin, G2A, Gamivo, Green Man Gaming, Instant Gaming, Eneba:** 403, Cloudflare, or 404.
- **GoPro:** the official legal page returned 403 to both curl and WebFetch. Search shows a program on Partnerize with conflicting rates, so I could not verify it.
- **Rode, Shure, Sony, Samsung, Sonos, Bose, Sennheiser, JBL, Nanoleaf, dbrand, CASETiFY, Keychron, Satechi, Spigen, OtterBox, Twelve South, Nothing, Wyze, Aqara, Philips Hue, SwitchBot, Nomad, Native Union, FIFINE, Glorious, SCUF, NZXT, Cooler Master, ASUS ROG, 8BitDo, GameSir, Peak Design, Pitaka:** no fetchable affiliate or creator program page with terms (404, 403, or JavaScript-only), or the creator page had no application path.
- **Paramount+ sibling Hulu, and Disney+:** affiliate URLs returned 404.
- **Skipped by instruction:** Hello Fresh, Ridge, Brilliant.

## Fetch failures and caveats
- **NordPass:** nordpass.com/affiliate returned a Cloudflare challenge (403). The record cites the fetched NordVPN affiliate page, which says signup there gives access to all Nord Security product offers. NordPass rates are not verified.
- **Backblaze:** status comes from a search snippet of the official page (the page now returns 404), so verificationMethod is `search_result_only`.
- **Hero Wars:** verified via the public Awin merchant profile (`fetched_network_listing`). The CPA amount is not shown, and conversion is assumed to be `registration`.
- **Six historical records (SponsorRadar):** verificationMethod is set to `fetched_network_listing`. That is the closest enum value, but SponsorRadar is a third-party tracker, not an affiliate network. Each record's notes say this.
- **DJI:** djiusa.com advertises an "up to 8%" Impact program, but its Impact brand is registered to a third-party trading company. I used DJI's official u.dji.com program instead: 2–5%, paid in DJI Credit.
- **Shopify:** the calculator shows a $150 example, but the amount varies by referral location, so payoutPerConversionMinor is left null.
- **Prime Video and Kindle Unlimited bounty rows:** these were parsed from Amazon's merged-cell table. Prime Video's $2.00 trial bounty is adjacent-row parsing. The Kindle Unlimited amount could not be mapped and is null.
- **Flat payouts that are only "up to" values:** for ClickUp ($25), Notion ($50) and Wargaming ($17), payoutPerConversionMinor holds the stated maximum, because the schema has no max field for flat payouts. Each record's notes say so.
- **Product prices:** these are mostly null. Storefront prices during the Cyber Week / holiday sales were promotional, so I recorded prices only where stated on a program or official page: ElevenLabs Creator at $22/month and Audible Premium Plus at $14.95/month.
- **Emails:** every email included is a role or partnership address published on an official page, and its sourceUrl is recorded. None were guessed.
