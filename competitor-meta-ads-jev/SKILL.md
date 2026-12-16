---
name: competitor-meta-ads-jev
description: Classify one or more competitors' active Meta ads by hook and format with Jev (TypeSafe), then build Ads, Summary, and (for several advertisers) Comparison sheets. Use when asked to analyze, audit, or benchmark one competitor's or a list of competitors' Facebook/Instagram ads.
---

# Competitor Meta ad analysis with Jev

## Goal
Turn one competitor's, or a list of competitors', active US Meta ads into:
1. An **Ads** sheet with one row per ad, showing its hook and format as Jev labeled them.
2. A **Summary** sheet that counts hooks and formats, overall and by impression rank.
3. In multi-advertiser mode, a **Comparison** sheet that sets the advertisers side by side.
4. Optionally, 3–4 findings ready to share.

## Inputs (ask the user for anything missing)
Provide **either** a single advertiser **or** an `ADVERTISERS` array.

Single advertiser:
- `COMPETITOR`: brand name and what it sells.
- `PAGE_ID`: the brand's Facebook Page ID. To find it, search the brand in the [Meta Ad Library](https://www.facebook.com/ads/library/), open its page's ads, and copy the number after `view_all_page_id=` in the URL.

Multiple advertisers (optional):
- `ADVERTISERS`: an array with one object per advertiser. `page_id` is optional; if it's missing, look it up in the Ad Library as above and confirm the match with the user before pulling ads.
```json
[
  { "name": "Ramp",   "sells": "corporate cards and spend management", "page_id": "123456789" },
  { "name": "Brex",   "sells": "corporate cards and spend management", "page_id": "987654321" },
  { "name": "Mercury","sells": "business banking" }
]
```

Shared:
- `SCOPE`: `top25` for a quick test or `all` for the full analysis. Default to `all`. In multi-advertiser mode, `SCOPE` applies to each advertiser unless an object sets its own `"scope"`.
- Access to the Jev playground at https://console.typesafe.ai/playground with `jev-latest` selected and a positive balance. Use the API instead for runs above a few hundred ads, which a list of advertisers usually reaches (see Scaling).
- The spreadsheet that will hold the output.

## Multi-advertiser mode
When `ADVERTISERS` is given, work through the list one advertiser at a time, running Steps 1–4 in full for each before moving to the next. Then build the sheets once, in Step 5, from all of them.

1. **Lock one label set before the first advertiser.** Build the hook and format criteria (Step 3) once, adapted to the category the advertisers share, and reuse them unchanged for every advertiser. Changing options mid-list makes the Comparison sheet meaningless. If the advertisers sell very different things and one set won't fit, tell the user and ask whether to split them into separate lists.
2. **Normalize the list.** Give each advertiser a short slug (`ramp`, `brex`) and resolve any missing `page_id`. Drop exact duplicates of a `page_id`.
3. **Loop.** For each advertiser in order:
   - Run Step 1 (pull) and Step 2 (clean and dedupe) using that advertiser's `page_id` and scope. `rank` restarts at 1 for each advertiser.
   - Prefix unique IDs and State keys with the slug so they never collide: `ramp_U1`, `ramp_ad_001`.
   - Run Step 3 and Step 4 with that advertiser's name and what it sells in the State `context`. Keep each batch to one advertiser; don't mix advertisers in a run.
   - Record a status row: `Advertiser | Page ID | ~N results | Loaded | Unique versions | Jev runs | Status | Notes`.
4. **Don't stop the list on one failure.** If an advertiser's page can't be found, shows 0 active US ads, or the pull stalls, mark its status (`not_found`, `no_active_ads`, `partial`) with a note and move on to the next one. Report every skipped or partial advertiser at the end.
5. **Resume, don't restart.** Keep the status rows and recorded Jev answers as you go. If the work is interrupted, pick up at the first advertiser not marked `done`, and don't re-run advertisers already finished, so all labels come from the same pass.

## Step 1: Pull the ads
Open this URL with `PAGE_ID` filled in. It shows active US ads sorted by impressions, highest first:

```
https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&is_targeted_country=false&media_type=all&search_type=page&sort_data[direction]=desc&sort_data[mode]=total_impressions&view_all_page_id=PAGE_ID
```

- Record the "~N results" count shown at the top.
- Keep scrolling to the bottom until no new cards load. Each scroll loads about 30 cards.
- For every card, capture:
  - `rank`: its position on the page, starting at 1
  - `library_id`: stored as text
  - `start_date`
  - `page_name`
  - `media`: `video` or `image`
  - `copy`: the body, headline, and link description, joined with ` | `
- If the number of loaded cards stalls below N, record the gap. Don't claim you have every ad.
- Apply `SCOPE`.

## Step 2: Clean and dedupe
- Remove anything that isn't ad copy: CTA button labels ("Learn More", "Sign Up"), legal disclaimers, display URLs, video timestamps, and the "Low impression count" label.
- Group ads whose `page_name`, `media`, and cleaned `copy` are identical.
- Give each unique version an ID (`U1`, `U2`, ...) and record every rank that shares it.
- Send only the unique versions to Jev. Jev reads text only, so identical copy gets identical answers.

## Step 3: Build the questions
For each unique version, ask two `choice` questions with mutually exclusive options. Each question asks for the **primary** angle. Include **every** option in each question's `criteria`. Adapt the option descriptions to the competitor's category; the options below came from a B2B fintech run (Ramp).

Hook criteria:
```json
{
  "savings_money": "Leads with saving money, earning yield, cashback, or financial return",
  "time_automation": "Leads with saving time or automating manual work",
  "control_visibility": "Leads with catching bad spend, policy control, or real-time visibility",
  "ai_future": "Leads with AI, agents, or the AI economy as the main idea",
  "social_proof_momentum": "Leads with customer counts, named customers, funding, valuation, or growth stats",
  "free_gift_incentive": "Leads with a free gift, perk, or bonus for taking a demo or signing up",
  "education_benchmark": "Leads with a report, benchmark data, training, news content, or credits",
  "relatable_pain_scenario": "Leads with a specific, relatable problem moment the viewer recognizes",
  "product_feature_label": "Simply names a product or feature with little or no angle"
}
```

Format criteria (write your own descriptions for the options that don't have one yet):
```json
{
  "product_demo": "Shows or walks through the product in use",
  "creator_skit": "A creator or actor performs a scenario or skit",
  "company_announcement": "Announces company news, a launch, or a milestone",
  "offer_promo": "Promotion built around a gift, bonus, or incentive",
  "lead_magnet": "Offers a report, guide, webinar, or other content in exchange for signup",
  "problem_story": "Tells a story about a problem and how it gets resolved",
  "brand_statement": "Broad positioning claim about the platform"
}
```

Use this shape for each ad key (shown here for `ad_001`):
```json
{
  "ad_001_hook": {
    "type": "choice",
    "instructions": "What is the primary hook or message angle of `ad_001`?",
    "criteria": { "...": "all hook options" }
  },
  "ad_001_format": {
    "type": "choice",
    "instructions": "What format or creative style best describes `ad_001`?",
    "criteria": { "...": "all format options" }
  }
}
```
The backticks around `ad_001` tell Jev to read that key from the State.

## Step 4: Run in batches
- Put about **44 unique ads per run** (88 questions). Each batch of that size ran cleanly in about 15 seconds.
- **State** editor:
```json
{
  "context": "Active US Meta ads from COMPETITOR (WHAT_THEY_SELL). Each ad lists media type, the advertising page (creator partnerships show a creator name), and the ad copy. Only the copy text is available, not the visuals.",
  "ad_001": "Media: video. Page: PAGE_NAME. Copy: ...",
  "ad_002": "Media: image. Page: PAGE_NAME. Copy: ..."
}
```
- **Questions** editor: paste the hook and format pair for every key in the batch.
- Before you run, check that the issues counter next to Questions reads 0 and that the Response panel lists every question.
- Press **Run** (⌘↵). For each question, record the top option and its **Confidence** score, keyed by unique ID.
- Repeat until every unique version is done. Run everything in a single pass so the results are consistent.

## Step 5: Build the sheets
**Ads** sheet: expand each unique version's answers back to every ad that shares its copy. Use these columns, in this order:

`Rank | Hook | Hook confidence | Format | Format confidence | Page | Media | Started | Copy | Ads sharing this copy | Ad Library link | Library ID`

- Ad Library link = `https://www.facebook.com/ads/library/?id=` + Library ID.
- Store Library ID as **text**, or long IDs lose digits.
- Flag every row where either confidence is **below 60%**. Treat those rows as ties that need a human check.

**Summary** sheet: list one hook or format label per row, starting in A3.
```
Ads:        =COUNTIF(Ads!B:B, A3)
Share:      =B3/COUNT(Ads!A:A)
Ranks 1-50: =COUNTIFS(Ads!B:B, A3, Ads!A:A, "<=50")
Ranks 201+: =COUNTIFS(Ads!B:B, A3, Ads!A:A, ">200")
```
For format, count column D instead of B. Compare the top 50 with ranks 201+, since that's usually where the story is. In the Ramp run, offers made up 28% of the top 50 but only 11% of ranks 201+.

### Multi-advertiser sheets
- **Ads** sheet: one combined sheet. Keep the 12 columns above in the same order and add `Advertiser` as column **M**, so the column letters in the formulas don't move. `Rank` is the advertiser's own rank.
- **Summary** sheets: one tab per advertiser, named `Summary – <Advertiser>`. Put the advertiser's name in `B1` of each tab and the labels from A3 down, as in the single-advertiser Summary. Every formula is filtered by that tab's `$B$1`, so the same formulas work on every tab:
```
Ads:        =COUNTIFS(Ads!B:B, A3, Ads!M:M, $B$1)
Share:      =IF(COUNTIF(Ads!M:M, $B$1)=0, "N/A", B3/COUNTIF(Ads!M:M, $B$1))
Ranks 1-50: =COUNTIFS(Ads!B:B, A3, Ads!A:A, "<=50", Ads!M:M, $B$1)
Ranks 201+: =COUNTIFS(Ads!B:B, A3, Ads!A:A, ">200", Ads!M:M, $B$1)
```
  Don't stack several advertisers' blocks on one tab: a copied block would still point at the same `$B$1` and repeat the first advertiser's numbers.
- **Comparison** sheet: labels down column A (starting in A3), advertisers across row 2 (starting in B2). Each cell is that advertiser's share of the label:
```
=IF(COUNTIF(Ads!$M:$M, B$2)=0, "N/A",
    COUNTIFS(Ads!$B:$B, $A3, Ads!$M:$M, B$2) / COUNTIF(Ads!$M:$M, B$2))
```
  Add a second block for format (count column `$D:$D` instead of `$B:$B`). If useful, add a top-50-only block, which needs `COUNTIFS` in the denominator too:
```
=IF(COUNTIFS(Ads!$M:$M, B$2, Ads!$A:$A, "<=50")=0, "N/A",
    COUNTIFS(Ads!$B:$B, $A3, Ads!$M:$M, B$2, Ads!$A:$A, "<=50")
    / COUNTIFS(Ads!$M:$M, B$2, Ads!$A:$A, "<=50"))
```
  Put the per-advertiser status rows from Multi-advertiser mode under the table. "N/A" marks an advertiser with no loaded ads (skipped or `no_active_ads`), which is different from a real 0%.
- Share is a fairer comparison than raw counts, since advertisers run very different numbers of ads. Note any advertiser with fewer than ~30 loaded ads as a small sample.

## Step 6 (optional): Findings to share
- Pick 3–4 findings and back each one with a single number, such as "1 in 4 ads opens with proof".
- Make one 16:9 image per finding at 1600×900, which shows uncropped on X.
- Cite the source on each image: Meta Ad Library, the pull date, and Jev by TypeSafe.
- Write one post per image.

## Rules and pitfalls
- Call the top ads "most-shown," not "best-performing." The Ad Library ranks by impressions, not results.
- Jev sees text only, so format labels for video ads are inferences from the copy. To judge the visuals, upload the creatives as image assets.
- Answers under 60% confidence can flip between runs. Treat them as ties.
- Scrub UI labels before sending, or they skew the answers.
- In the final output, report the "~N results" count next to the number of ads you actually loaded, for every advertiser.
- In multi-advertiser mode, never compare advertisers labeled with different criteria sets or in different passes.

## Scaling
For more than a few hundred ads, or for an `ADVERTISERS` list, create a key on the TypeSafe **API Keys** page and send the same State and Questions from a script that loops over the advertisers and their batches. Check TypeSafe's docs for the endpoint and request format. Before starting a list, estimate the total unique versions across advertisers and confirm the balance covers it. Watch the **Usage** page.

## Reference run
Ramp: about 560 results listed and 538 loaded, which deduped to 272 unique versions. The analysis took 7 playground runs.
