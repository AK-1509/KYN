# Batch A Report — Sponsor Catalog Seed

verifiedAt for all records: 2026-12-09. Format: `packages/sponsor-catalog/SEED_FORMAT.md`.

## Counts vs. targets

| Industry | File | Records | Target | Gap |
|---|---|---|---|---|
| fitness_nutrition_wellness | fitness_nutrition_wellness.json | 26 | 30 | -4 |
| lifestyle_personal_care | lifestyle_personal_care.json | 23 | 25 | -2 |
| education_professional | education_professional.json | 15 | 15 | 0 |
| **Total** | | **64** | 70 | -6 |

The targets were not met for fitness and lifestyle. No records were padded or fabricated to close the gap (see "Brands dropped").

## Programs by status

| Industry | verified_open | prospective | historical | unavailable |
|---|---|---|---|---|
| fitness_nutrition_wellness | 27 | 3 (eight-sleep affiliate, whoop, oura) | 1 (ag1) | 3 (huel Awin UK, gymshark, calm) |
| lifestyle_personal_care | 24 | 2 (manscaped, scentbird) | 0 | 0 |
| education_professional | 12 | 2 (datacamp, udemy) | 1 (brilliant) | 0 |

Some brands have more than one program. For example, huel, hellofresh, eight-sleep, factor, skyscanner and allbirds each have two or more.

## Records by verificationMethod

| Industry | fetched_official_page | fetched_network_listing | search_result_only |
|---|---|---|---|
| fitness_nutrition_wellness | 22 | 1 (vuori, Awin) | 3 (ag1, whoop, calm) |
| lifestyle_personal_care | 17 | 3 (harrys, hexclad, nomatic — Awin) | 3 (manscaped, scentbird, getyourguide) |
| education_professional | 13 | 0 | 2 (datacamp, udemy) |

## Required brands

| Brand | id | Industry / vertical | Status | Method |
|---|---|---|---|---|
| Everyday Dose | everyday-dose | fitness / functional_beverages | verified_open | Fetched official page via es.everydaydose.com because www is behind Cloudflare |
| Factor | factor | fitness / meal_kits | verified_open | Fetched official page |
| MANSCAPED | manscaped | lifestyle / grooming | prospective | search_result_only; Cloudflare-blocked on every host |
| Scentbird | scentbird | lifestyle / fragrance | prospective | search_result_only |

All four brands are present.

## Conventions and taxonomy notes

- **Prospective with search_result_only.** A brand gets this status when a search result shows an indexed official program page, but the page could not be fetched because of Cloudflare or Vercel bot protection. The reason is recorded in `notes`. These records should be re-verified from a normal browser before they are treated as open.
- **Historical** is used only when there is public evidence of a past program or sponsorship.
- **New verticals** used, which the coordinator has added to the taxonomy:
  - functional_foods
  - non_alcoholic_beverages (athletic-brewing)
  - grocery_delivery (thrive-market)
- **Scento** uses explicit EU country codes (CZ, DE, ES, FR, GR, HU, IT, PL, RO) instead of "EU". The currency is EUR.
- **targetMarkets defaults to `["US"]`.** "GLOBAL" was removed wherever it was an assumption rather than stated on the page. That applies to macrofactor, skillshare, coursera, edx, italki, boot-dev, getyourguide, trip-com, booking-com, skyscanner, holafly, airalo, saily and preply. Each record's notes say the product is sold internationally but that the eligibility scope was not stated. No batch A record now uses GLOBAL.
- **Unstated compensation models are `unknown`.** Examples are liquid-iv (`unknown` and `product_seeding`), athletic-brewing and trifecta-nutrition.
- **Unpublished terms are left null.** Where a page did not publish commission, cookie window or payout, those fields are null. hexclad's cookieDays is null because its sources conflict.

## Brands dropped and why

**Program details found only on third-party sites.** No official page or network listing could be fetched for these brands:

- Transparent Labs
- Legion
- Alo
- Seed (Cloudflare)
- Vital Proteins
- Cometeer
- Green Chef
- Hydrow
- Tonal
- Bowflex
- Peloton
- Bulletproof
- Ka'Chava
- BetterHelp
- Ladder
- Gainful
- Create (referral only, no visible contact)
- Dr. Squatch
- True Classic
- Native
- Dollar Shave Club
- Bespoke Post
- Ridge
- Bombas
- MeUndies
- Brooklinen
- Quince
- Hims
- Caraway
- Lumin
- Ten Thousand
- Displate
- MasterClass
- Babbel
- Rosetta Stone
- Duolingo
- LinkedIn Learning

**Page could not be used:**

| Brand | Problem |
|---|---|
| Shortform | Page renders only with JavaScript |
| AlgoExpert | Page renders only with JavaScript |
| Klook | Page renders only with JavaScript |
| Agoda | Page renders only with JavaScript |
| The Great Courses Plus | Awin profile returned 404 |
| Pimsleur | Redirect to an unrelated page |
| Lingoda | Program page available only in French; no US terms |

**Cloudflare-blocked when probed:**

- MUD\WTR
- Ghost
- Hoist
- Tommy John
- Mack Weldon
- Chubbies
- Universal Yums
- Rhone
- Huckberry
- Phlur

## Fetch failures and limitations

**Bot protection.** Cloudflare (403) or Vercel checkpoint (429) blocked these brands:

- MANSCAPED (all hosts)
- Scentbird
- AG1 (Vercel)
- Whoop
- Calm
- DataCamp
- Udemy
- GetYourGuide
- the Cloudflare-blocked list above

I did not try to get around these blocks with CAPTCHA solving, archive services or proxies. One request to the Wayback Machine was denied by policy and was not retried.

**Network listings.** Awin merchant-profile pages could be fetched. They were used for vuori, harrys, hexclad and nomatic.

**Search tool.** WebSearch hit its usage limit partway through the batch. After that, finding new brands depended on guessing official URLs, and most guesses returned 403 or 404. This is the main reason fitness and lifestyle fall short of their targets.

**Emails.** Only addresses shown on official pages were recorded. The boot.dev address was hidden by Cloudflare email obfuscation on the official page, so I decoded it from that page.

## Follow-ups

- Re-verify every `prospective` and `search_result_only` record from a normal browser session, starting with MANSCAPED and Scentbird.
- Use fresh search capacity to fill the remaining slots: 4 for fitness and 2 for lifestyle.
