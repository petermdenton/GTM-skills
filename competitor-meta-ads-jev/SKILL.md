---
name: competitor-meta-ads-jev
description: Classify active US Meta ads by hook, format, and template with Jev (TypeSafe), from Facebook Page IDs or from industry keyword searches. Preserve full ad copy, CTAs, and URLs, then build Ads, Summary, and Comparison sheets. Use when asked to analyze, audit, or benchmark a competitor's, a list of competitors', or an industry's Facebook/Instagram ads.
---

# Competitor Meta ad analysis with Jev

## Goal
Turn active US Meta ads into:
1. An **Ads** sheet with one row per ad. Each row keeps the full copy, the CTA, and the URL, and shows the hook, format, and template Jev labeled.
2. A **Summary** sheet that counts hooks, formats, and templates, overall and by impression rank.
3. In a multi-query run, a **Comparison** sheet that sets the queries side by side.
4. Optionally, 3–4 findings ready to share.

Preserving the full copy and the CTA is required. A later pass mines those cells for the industry's language and for each company's language. Stripping "Learn More", "Sign Up", "Get Quote", or any other button label throws that language away.

## Run to completion
Finish the requested batch in one pass: every target page or keyword, up to its target ad count, then classification, then the sheet or CSV. Continue to the next page or keyword on your own. Pause only for a login wall, a captcha, a Page ID that matches more than one company, or a Jev balance that will not cover the remaining ads.

## Inputs (ask once, before the pull)
Provide **one** of: a single advertiser, an `ADVERTISERS` array, or a `KEYWORDS` array. Page mode studies named companies. Keyword mode studies an industry or topic and returns many pages in one search.

Single advertiser:
- `COMPETITOR`: brand name and what it sells.
- `PAGE_ID`: the brand's Facebook Page ID. To find it, search the brand in the [Meta Ad Library](https://www.facebook.com/ads/library/), open its page's ads, and copy the number after `view_all_page_id=` in the URL.

Multiple advertisers:
- `ADVERTISERS`: one object per advertiser. `page_id` is optional. If it's missing, look it up as above. If more than one page could be the brand, that is a blocker: confirm the match, then continue the rest of the batch without further check-ins.
```json
[
  { "name": "Ramp",   "sells": "corporate cards and spend management", "page_id": "123456789" },
  { "name": "Brex",   "sells": "corporate cards and spend management", "page_id": "987654321" },
  { "name": "Mercury","sells": "business banking" }
]
```

Keyword searches:
- `KEYWORDS`: one object per industry or topic phrase. The pull is a keyword search, so there is no Page ID to resolve and no per-page confirmation.
```json
[
  { "keyword": "therapy bookkeeping", "scope": 50 },
  { "keyword": "practice tax software" }
]
```

Shared:
- `SCOPE`: `top25`, `all`, or a positive integer. An integer is the target ad count for that page or keyword, highest impressions first. Default `all` for a page and `top25` for a keyword. In a list, an object can set its own `"scope"`.
- Access to the Jev playground at https://console.typesafe.ai/playground with `jev-latest` selected and a positive balance. Use the API instead for runs above a few hundred ads, which a list of pages or keywords usually reaches (see Scaling).
- The spreadsheet that will hold the output. When the deliverable is a file, write a CSV with the same headers as the Ads sheet.

## Page mode and keyword mode
Use the same capture, the same label set, and the same sheets for both. The pull URL is the only required difference.

Page mode opens one advertiser's ads, sorted by impressions:

```
https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&is_targeted_country=false&media_type=all&search_type=page&sort_data[direction]=desc&sort_data[mode]=total_impressions&view_all_page_id=PAGE_ID
```

Keyword mode opens active US ads whose copy matches the phrase, also sorted by impressions. URL-encode the phrase. `keyword_unordered` matches the words in any order, which is the right default for an industry search. Use `search_type=keyword_exact` when the user wants the phrase in that order.

```
https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&is_targeted_country=false&media_type=all&q=KEYWORD&search_type=keyword_unordered&sort_data[direction]=desc&sort_data[mode]=total_impressions
```

A keyword result mixes many `page_name` values. Keep each one. That mix is the industry. In keyword mode the Comparison sheet compares keywords. Switch to page mode when the user wants named companies side by side.

Run one mode per sheet set when you can. If the user asked for both, put both in one Ads sheet, fill `query` with the advertiser name or the keyword, and build the Comparison separately for each mode. A page's impression rank and a keyword's impression rank are different populations.

## Multi-query mode
When `ADVERTISERS` or `KEYWORDS` is given, work through the list one query at a time, running Steps 1–4 in full for each before moving to the next. Then build the sheets once, in Step 5, from all of them.

1. **Lock one label set before the first query.** Build the hook, format, and template criteria (Step 3) once, and reuse them unchanged for every query. Hook and format descriptions may be adapted to the shared category before the first query. Template keys stay exactly as written. Changing options mid-list makes the Comparison sheet meaningless. If the advertisers sell very different things and one hook set won't fit, tell the user and ask whether to split them into separate lists. That question is a blocker. Ask it once.
2. **Normalize the list.** Give each query a short slug (`ramp`, `brex`, `therapy_bookkeeping`). In page mode, resolve any missing `page_id` and drop exact duplicates of a `page_id`. In keyword mode, drop exact duplicate phrases.
3. **Loop.** For each query in order:
   - Run Step 1 (pull) and Step 2 (clean and dedupe) for that page or keyword. `rank` restarts at 1 for each query.
   - Prefix unique IDs and State keys with the slug so they never collide: `ramp_U1`, `ramp_ad_001`.
   - Run Step 3 and Step 4 with that query in the State `context`. Keep each batch to one query.
   - Record a status row: `Query | Mode | Page ID or keyword | ~N results | Loaded | Unique versions | Jev runs | Status | Notes`.
4. **Don't stop the list on one failure.** If a page can't be found, a keyword returns 0 active US ads, or the pull stalls, mark its status (`not_found`, `no_active_ads`, `partial`) with a note and move on. Report every skipped or partial query at the end.
5. **Resume, don't restart.** Keep the status rows and recorded Jev answers as you go. If the work is interrupted, pick up at the first query not marked `done`, and don't re-run queries already finished, so all labels come from the same pass.

## Step 1: Pull the ads
Open the page URL or the keyword URL from above.

- Record the "~N results" count shown at the top.
- Scroll until you have the scope's target count, or until no new cards load when the scope is `all`. Each scroll loads about 30 cards.
- For every card, capture these fields. Keep them in separate columns:
  - `rank`: its position in this query, starting at 1
  - `library_id`: stored as text
  - `page_name`
  - `start_date`
  - `media_type`: `video`, `image`, or `carousel`, as the card shows
  - `ad_library_url`: `https://www.facebook.com/ads/library/?id=` + `library_id`
  - `primary_text`: the body
  - `headline`
  - `link_description`: the line under the headline
  - `cta_button_label`: the button, including "Learn More", "Sign Up", "Get Quote", and every other label
  - `destination_url`: the landing URL the CTA points at
- Read the button label off the card. If the card does not show the landing URL, open `ad_library_url` and take it from the ad detail. Leave `destination_url` blank when Meta does not show one. The Ad Library URL is not the destination.
- Stopping at the scope's target count completes that pull. If the loaded count stops short of ~N before you meant to stop, record the gap. Don't claim you have every ad.
- If the same `library_id` appears under a second keyword, keep the first row and note the duplicate on the status row.

### Media files (optional)
Fill `media_path` when the request includes the video files, keyframes, transcription, or a key-scene teardown. Otherwise leave it blank and keep going.

- Save each downloaded video, and any image you download, as `media/<library_id>.<ext>`.
- Put that relative path in `media_path`. The file name is the `library_id`, so a later keyframe, transcript, or key-scene step can join on it.
- One file per `library_id`. Skip a file that is already there.

## Step 2: Clean and dedupe
The sheet keeps the full copy. Jev gets a narrower string.

- On the row, keep `primary_text`, `headline`, `link_description`, `cta_button_label`, and `destination_url` exactly as captured. Do not strip CTA button labels.
- The text sent to Jev is the primary text, the headline, and the link description. Leave the CTA label, the URL, legal disclaimers, video timestamps, and the "Low impression count" label out of that string. A button that only says "Learn More" would otherwise look like the ad's message.
- Group ads whose `page_name`, `media_type`, `primary_text`, `headline`, and `link_description` are identical.
- Give each unique version an ID (`U1`, `U2`, ...) and record every rank that shares it.
- Send only the unique versions to Jev. Jev reads text only, so identical copy gets identical answers. When you expand the answers back, keep each row's own CTA, URL, `library_id`, rank, and `media_path`.

## Step 3: Build the questions
For each unique version, ask three `choice` questions with mutually exclusive options. Each question asks for the **primary** label. Include **every** option in each question's `criteria`.

- **Hook** is the message angle. Adapt the descriptions to the category. The options below came from a B2B fintech run (Ramp).
- **Format** is the job of the ad (a demo, a skit, an offer, an announcement).
- **Template** is the visual structure. These keys match the format archetypes in the gtm-os format teardown. Keep the keys exactly, on every query, so page runs and keyword runs compare. You may sharpen a description to the category before the first query. Do not add or rename a key mid-run.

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

Template criteria:
```json
{
  "testimonial_talking_head": "A person speaks to camera as proof: a hook banner, captions, a short product insert, and an end card",
  "pov_skit": "A first-person or relatable scenario, often silent: a caption hook, one benefit line, then a call to action",
  "ugc_walk_and_talk": "A creator walks or talks to camera: a pinned story hook, subtitles, and a phone or product insert",
  "stat_card": "A short card, often silent: a number or proof line, a short quote, and a button",
  "kinetic_type_and_product_demo": "Motion type or a product-UI walkthrough: an audience call-out, a stat reveal, or screens of the product",
  "other": "None of the templates above fit"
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
    "instructions": "What format or creative job best describes `ad_001`?",
    "criteria": { "...": "all format options" }
  },
  "ad_001_template": {
    "type": "choice",
    "instructions": "Which visual template best describes `ad_001`? Judge from the copy.",
    "criteria": { "...": "all template options" }
  }
}
```
The backticks around `ad_001` tell Jev to read that key from the State.

A format or template label on a video, chosen from the copy alone, is provisional. Set `needs_visual_check` to `yes` on that row. Downloading the file does not clear it. Clear it only after a keyframe or key-scene pass confirms or corrects the label. Use the `media_path` for that `library_id` as the input to that pass.

## Step 4: Run in batches
- Put about **29 unique ads per run** (87 questions, three per ad). A batch of 44 was the two-question size that ran cleanly in about 15 seconds; keep the question count near that.
- **State** editor:
```json
{
  "context": "Active US Meta ads for QUERY (WHAT_IT_IS). Each ad lists media type, the advertising page, and the primary text, headline, and link description. CTA labels and URLs are stored on the sheet and are not in this text. Only the copy text is available, not the visuals. Video format and template labels are provisional until the picture is checked.",
  "ad_001": "Media: video. Page: PAGE_NAME. Primary: ... Headline: ... Description: ...",
  "ad_002": "Media: image. Page: PAGE_NAME. Primary: ... Headline: ... Description: ..."
}
```
- **Questions** editor: paste the hook, format, and template questions for every key in the batch.
- Before you run, check that the issues counter next to Questions reads 0 and that the Response panel lists every question.
- Press **Run** (⌘↵). For each question, record the top option and its **Confidence** score, keyed by unique ID.
- Repeat until every unique version is done. Run everything in a single pass so the results are consistent.

## Step 5: Build the sheets
**Ads** sheet: expand each unique version's answers back to every ad that shares its copy. One header row, these columns, in this order:

`rank | library_id | page_name | start_date | media_type | ad_library_url | primary_text | headline | link_description | cta_button_label | destination_url | media_path | hook | hook_confidence | format | format_confidence | template | template_confidence | needs_visual_check | ads_sharing_this_copy | query`

Column letters: A `rank`, B `library_id`, C `page_name`, D `start_date`, E `media_type`, F `ad_library_url`, G `primary_text`, H `headline`, I `link_description`, J `cta_button_label`, K `destination_url`, L `media_path`, M `hook`, N `hook_confidence`, O `format`, P `format_confidence`, Q `template`, R `template_confidence`, S `needs_visual_check`, T `ads_sharing_this_copy`, U `query`.

- `query` is the advertiser name in page mode and the keyword in keyword mode.
- `ads_sharing_this_copy` is the number of rows that share this copy.
- Store `library_id` as **text**, or long IDs lose digits.
- Leave `media_path` blank when you did not download the file.
- Flag every row where hook, format, or template confidence is **below 60%**. Treat those rows as ties that need a human check.
- Write a CSV with this same header row when the output is a file.

**Summary** sheet: list one hook, format, or template label per row, starting in A3. For a single query:
```
Ads:        =COUNTIF(Ads!M:M, A3)
Share:      =IF(COUNT(Ads!A:A)=0, "N/A", B3/COUNT(Ads!A:A))
Ranks 1-50: =COUNTIFS(Ads!M:M, A3, Ads!A:A, "<=50")
Ranks 201+: =COUNTIFS(Ads!M:M, A3, Ads!A:A, ">200")
```
For format, count column O instead of M. For template, count column Q. Compare the top 50 with ranks 201+ when the pull is deep enough to have both, since that's usually where the story is. In the Ramp run, offers made up 28% of the top 50 but only 11% of ranks 201+. A `top25` or other short target will leave ranks 201+ empty.

### Multi-query sheets
- **Ads** sheet: one combined sheet, same 21 columns. `rank` is the query's own rank. `query` (column U) is what the formulas filter on.
- **Summary** sheets: one tab per query, named `Summary – <Query>`. Put the query's name in `B1` of each tab and the labels from A3 down. Every formula is filtered by that tab's `$B$1`:
```
Ads:        =COUNTIFS(Ads!M:M, A3, Ads!U:U, $B$1)
Share:      =IF(COUNTIF(Ads!U:U, $B$1)=0, "N/A", B3/COUNTIF(Ads!U:U, $B$1))
Ranks 1-50: =COUNTIFS(Ads!M:M, A3, Ads!A:A, "<=50", Ads!U:U, $B$1)
Ranks 201+: =COUNTIFS(Ads!M:M, A3, Ads!A:A, ">200", Ads!U:U, $B$1)
```
  Count column O for format and column Q for template. Don't stack several queries' blocks on one tab: a copied block would still point at the same `$B$1` and repeat the first query's numbers.
- **Comparison** sheet: labels down column A (starting in A3), queries across row 2 (starting in B2). Each cell is that query's share of the label. Page-mode headers are advertiser names. Keyword-mode headers are keywords. Don't mix the two modes in one block.
```
=IF(COUNTIF(Ads!$U:$U, B$2)=0, "N/A",
    COUNTIFS(Ads!$M:$M, $A3, Ads!$U:$U, B$2) / COUNTIF(Ads!$U:$U, B$2))
```
  Add a second block for format (count `$O:$O`) and a third for template (count `$Q:$Q`). If useful, add a top-50-only block, which needs `COUNTIFS` in the denominator too:
```
=IF(COUNTIFS(Ads!$U:$U, B$2, Ads!$A:$A, "<=50")=0, "N/A",
    COUNTIFS(Ads!$M:$M, $A3, Ads!$U:$U, B$2, Ads!$A:$A, "<=50")
    / COUNTIFS(Ads!$U:$U, B$2, Ads!$A:$A, "<=50"))
```
  Put the per-query status rows under the table. "N/A" marks a query with no loaded ads (skipped or `no_active_ads`), which is different from a real 0%.
- Share is a fairer comparison than raw counts, since queries return very different numbers of ads. Note any query with fewer than ~30 loaded ads as a small sample.

## Step 6 (optional): Findings to share
- Pick 3–4 findings and back each one with a single number, such as "1 in 4 ads opens with proof".
- Make one 16:9 image per finding at 1600×900, which shows uncropped on X.
- Cite the source on each image: Meta Ad Library, the pull date, the pages or keywords, and Jev by TypeSafe.
- Write one post per image.

## Rules and pitfalls
- Call the top ads "most-shown," not "best-performing." The Ad Library ranks by impressions, not results.
- Keep every CTA label and destination URL in the export. Language mining reads `primary_text`, `headline`, `link_description`, and `cta_button_label`.
- Jev sees text only. On a video row, `format` and `template` chosen from that text stay `needs_visual_check` = `yes` until the keyframes or key scenes are reviewed. `media_path` is how that review finds the file.
- Answers under 60% confidence can flip between runs. Treat them as ties.
- Leave UI chrome out of the Jev string. Keep it on the sheet when it is the CTA or the URL.
- In the final output, report the "~N results" count next to the number of ads you actually loaded, for every query, and say when a scope cap is why those numbers differ.
- Use one hook, format, and template set for the whole run, from one pass.

## Scaling
For more than a few hundred ads, or for an `ADVERTISERS` or `KEYWORDS` list, create a key on the TypeSafe **API Keys** page and send the same State and Questions from a script that loops over the queries and their batches. Check TypeSafe's docs for the endpoint and request format. Before starting a list, estimate the total unique versions and confirm the balance covers it. Watch the **Usage** page. If the balance will not cover the rest, stop and say so. That is a blocker, not a check-in.

## Reference run
Ramp: about 560 results listed and 538 loaded, which deduped to 272 unique versions. The analysis took 7 playground runs. That run predates keyword mode, the separate copy columns, and the template labels.
