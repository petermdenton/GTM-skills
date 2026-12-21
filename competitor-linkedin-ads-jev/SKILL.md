---
name: competitor-linkedin-ads-jev
description: Classify one or more competitors' LinkedIn ads by hook and creative style with Jev (TypeSafe), then build Ads, Summary, and (for several advertisers) Comparison sheets. For ads shown in the EU or Brazil, also pulls each ad's impressions, country split, run dates, and targeting to show what people saw most. Use when asked to analyze, audit, or benchmark a competitor's or a list of competitors' LinkedIn ads, or their LinkedIn impressions and reach.
---

# Competitor LinkedIn ad analysis with Jev

## Goal
Turn one competitor's, or a list of competitors', recent LinkedIn ads into:
1. An **Ads** sheet with one row per ad, showing its hook and creative style as Jev labeled them, next to the ad format LinkedIn reports.
2. A **Summary** sheet that counts hooks, styles, and LinkedIn formats, overall, for the newest ads, and for thought-leader ads.
3. In multi-advertiser mode, a **Comparison** sheet that sets the advertisers side by side.
4. In reach mode (ads shown in the EU or Brazil), **Most seen**, **Countries**, and impression-weighted Summary columns that show which themes and hooks people actually saw most, and where.
5. Optionally, 3–4 findings ready to share.

This is the LinkedIn counterpart of `competitor-meta-ads-jev`. The Jev steps are the same; the pull, the columns, and the ranking are different, because LinkedIn's Ad Library works differently (see How LinkedIn's Ad Library differs).

## Inputs (ask the user for anything missing)
Provide **either** a single advertiser **or** an `ADVERTISERS` array.

Single advertiser:
- `COMPETITOR`: brand name as it appears on LinkedIn, and what it sells.
- `COMPANY_ID` (optional): the numeric LinkedIn company ID. If it's missing, find it in Step 1 and confirm it with the user.

Multiple advertisers (optional):
- `ADVERTISERS`: an array with one object per advertiser. `company_id` is optional, as above.
```json
[
  { "name": "Acme",     "sells": "expense management software", "company_id": "1234567" },
  { "name": "Globex",   "sells": "expense management software" },
  { "name": "Initech",  "sells": "accounts payable automation" }
]
```

Shared:
- `WINDOW`: which ads to include, by when they ran. Default `last-30-days`. Other options: `current-month`, `current-year`, `last-year`, or a custom `start`/`end` date. LinkedIn has no "active now" filter, so the window stands in for it.
- `COUNTRY`: two-letter country code. Default `US`.
- `SCOPE`: `newest100` for a quick test or `all` for every ad in the window. Default to `all`, but confirm first when the result count is above ~300 (see Step 1). In multi-advertiser mode, `SCOPE` applies to each advertiser unless an object sets its own `"scope"`.
- `REACH`: `true` to pull impressions, the country split, run dates, and targeting from every detail page and weight the analysis by them (see Reach mode). Default `true` when `COUNTRY` includes an EU country or Brazil (for example `countries=AT,CH` or `DE`), otherwise `false`. `COUNTRY` accepts a comma-separated list.
- `INCLUDE_THOUGHT_LEADERS`: keep ads that employees or creators run on the brand's behalf ("Promoted by BRAND"). Default `true`; they're labeled separately.
- Access to the Jev playground at https://console.typesafe.ai/playground with `jev-latest` selected and a positive balance. Use the API instead for runs above a few hundred unique ads (see Scaling).
- The spreadsheet that will hold the output.

## How LinkedIn's Ad Library differs from Meta's
- **No impressions sort.** Results sort only by date (newest or oldest first). The search page has no "most-shown" ranking; for EU and Brazil ads you build one yourself from each detail page (Reach mode).
- **Impressions, dates, and targeting only for EU and Brazil.** For those ads, each detail page shows total impressions as a range ("< 1k", "10k-20k"), each country's share of them, the run dates, and the main targeting. For ads shown elsewhere, it lists only the creative, the format, the advertiser, and the payer. Don't promise impression or date data for a US-only pull.
- **The payer can be an agency.** "Paid for by" is sometimes an ABM or media agency (one run showed Influ2), not the brand. Match ads on the advertiser's company ID, and treat an agency payer as a finding.
- **Name search is fuzzy.** Searching an advertiser name also returns similarly named companies and people (searching "Acme" can return "Acme Robotics" and a person with "ACME" in their headline). Filter every ad by advertiser or payer in Step 2.
- **LinkedIn names the format.** Each detail page says the format outright (Single Image Ad, Video Ad, Carousel Ad, Document Ad, Message Ad, Text Ad, and so on). Record it as-is. Jev's second question is therefore about **creative style**, not format.
- **Cards are truncated.** The results list cuts the body copy at about 120 characters. The full copy is on each ad's detail page.
- **It rate-limits quickly.** Parallel requests, or a fast run of detail pages, return HTTP 429 and lock you out for a while (see Step 1).
- **History is limited.** Search covers ads created on or after June 1, 2023, and an ad stays in the library for one year after its last impression. Dates are in UTC.
- **No account needed.** The library is public; don't sign in to use it.

## Step 1: Pull the ads
Open this URL with the values filled in (URL-encode the name):
```
https://www.linkedin.com/ad-library/search?accountOwner=COMPETITOR&countries=COUNTRY&dateOption=WINDOW
```
For a custom window, use the Date filter's "Select date range" in the page instead of `dateOption`.

- Record the "N ads match your search criteria" count. It includes other advertisers that matched the fuzzy name search, so it is an upper bound.
- Scroll to the bottom repeatedly; each scroll loads about 24 cards. Stop when no new cards load.
- For every card, capture:
  - `list_position`: its position in the newest-first search results, starting at 1 (used only to keep recency order; it is not the final `order`)
  - `ad_id`: the number in the card's `/ad-library/detail/AD_ID` link, stored as text
  - `card_name`: the name at the top of the card (a company, or a person for thought-leader ads)
  - `promoted_by`: the company in "Promoted by COMPANY", if the card shows it
  - `preview`: the card's visible text (headline, truncated body, CTA)
- If the loaded count stalls below N, record the gap. Don't claim you have every ad.
- Don't apply `SCOPE` yet. The results include other advertisers, so a cap here would cut the competitor's ads, not the search results. Scope is applied in Step 2, after filtering.

**Rate limits.** Load pages one at a time, never in parallel, and pause about 3–5 seconds between detail pages. If a page comes back with HTTP 429 or a blank body, stop, wait several minutes, then resume from the last ad you finished. Don't retry in a tight loop; that extends the lockout.

**Scripted pull.** `scripts/ad_library_pull.js` does Steps 1 and 2's page work inside the open search tab: `LAL.collect()` scrolls and records every card, `LAL.details()` then fetches each detail page one at a time (4 seconds apart, with a 5-minute back-off on 429) and parses format, advertiser and company ID, payer, run dates, impressions, the country split, full copy, CTA, destination URL and its `utm_source`, and targeting. Progress is saved in the tab's `localStorage`, so pasting the script again and calling the same step resumes. Expect about an hour per 750 ads. Read results back with `LAL.rows(start, count)` in slices of about 50 and save them as one JSON array. Use it whenever there are more than a few dozen ads, and always in reach mode.

**Finding `COMPANY_ID`.** Open the detail page of any ad that is clearly the competitor's. Its advertiser link is `linkedin.com/company/COMPANY_ID`. Confirm with the user if more than one company with a similar name shows up.

## Step 2: Filter, open details, scope, clean, and dedupe
Work through the cards in `list_position` order (newest first).

1. **Pre-filter on the card.** Set aside every card whose `card_name` isn't the competitor and that doesn't show "Promoted by COMPETITOR". These can't be the competitor's ads, so they don't need a detail page. Count them as dropped. Keep every other card as a candidate; the card alone doesn't prove the advertiser or payer.
2. **Open the detail page** (`https://www.linkedin.com/ad-library/detail/AD_ID`) for **each** candidate, one at a time, and capture:
   - `linkedin_format`: the format under "About the ad"
   - `advertiser`: the "Advertiser" value, and the `/company/` ID it links to when there is one
   - `paid_for_by`: the "Paid for by" value
   - `copy`: the full body, headline, and CTA headline, joined with ` | `
   Never copy one ad's detail result onto another ad, even when their cards look identical: a creator can run matching posts promoted by different companies.
3. **Confirm the advertiser.** Keep an ad when its advertiser company ID is `COMPANY_ID`, or when the card shows "Promoted by COMPETITOR" and its advertiser or payer on the detail page is the competitor. Drop everything else and add it to the dropped count.
4. **Label the ad type.** `company` when the advertiser is the company page; `thought_leader` when the advertiser is a person promoted by the company. Drop `thought_leader` ads now if `INCLUDE_THOUGHT_LEADERS` is `false`.
5. **Number the kept ads.** Give the kept ads `order` 1, 2, 3, ... consecutively in `list_position` order, so `order` 1 is the competitor's newest kept ad. The Summary's "Newest 50" counts depend on this.
6. **Apply `SCOPE`.** For `newest100`, keep `order` 1–100. You can stop opening detail pages once 100 ads are kept. If `all` would mean more than ~300 detail pages, tell the user the count and roughly how long it will take before opening them.
7. **Clean the copy.** Remove "…see more", "Learn more" and other CTA button labels, "Promoted", "Promoted by …", the "this ad may have multiple versions" notice, and any person's headline line on thought-leader ads.
8. **Dedupe.** Only now, after filtering and scoping, group ads whose `advertiser`, `linkedin_format`, and cleaned `copy` are identical. Give each unique version an ID (`U1`, `U2`, ...) and record every ad that shares it.
9. Send only the unique versions to Jev. Jev reads text only, so identical copy gets identical answers.

## Reach mode (EU and Brazil)
Use this when `REACH` is `true`. It answers "what did people see most, and where," which the date-sorted search can't.

1. **Pull every detail page.** Reach needs the impressions from each ad's own page, so don't use `SCOPE` to cap the pull, and don't infer one ad's reach from another with the same copy: identical copy often runs as many separate ads with very different reach.
2. **Convert the ranges.** Turn each total into three numbers: `< 1k` is low 0, high 1,000, mid 500; `10k-20k` is 10,000 / 20,000 / 15,000. An open top range such as `1M+` is low = high = mid = its floor, flagged as open. "Less than 1%" for a country counts as 0.5%.
3. **Spread by country.** For each ad and country, estimated impressions = the ad's low, high, or mid × the country's share.
4. **Label as usual.** Jev still labels unique copy versions (Steps 3–4). Impressions aren't sent to Jev; they weight the results afterwards.
5. **Build the tables.** `scripts/reach_tables.py rows.json labels.csv OUT_DIR --company-id COMPANY_ID --competitor NAME` filters to the competitor, converts the ranges, and writes `ads.csv`, `countries.csv` (one row per ad × country), `versions.csv` (impressions summed per unique copy version), and `dropped.csv`. `labels.csv` holds `ad_id, unique_id, hook, hook_confidence, style, style_confidence`, expanded to every ad.
6. **Look for delivery patterns.** Many ads with the same copy, each under 1k impressions, an agency payer, and a `utm_source` naming that agency usually mean account-based ads aimed at a list of target companies. Report them as their own group so they don't drown out the broad campaigns.

## Step 3: Build the questions
For each unique version, ask two `choice` questions with mutually exclusive options. Each question asks for the **primary** angle. Include **every** option in each question's `criteria`. Adapt the option descriptions to the competitor's category.

Hook criteria (same set as the Meta skill, so results compare across channels):
```json
{
  "savings_money": "Leads with saving money, earning yield, cashback, or financial return",
  "time_automation": "Leads with saving time or automating manual work",
  "control_visibility": "Leads with catching mistakes, policy control, or real-time visibility",
  "ai_future": "Leads with AI, agents, or the AI economy as the main idea",
  "social_proof_momentum": "Leads with customer counts, named customers, funding, valuation, or growth stats",
  "free_gift_incentive": "Leads with a free gift, perk, trial, or bonus for taking a demo or signing up",
  "education_benchmark": "Leads with a report, benchmark data, training, news content, or an event",
  "relatable_pain_scenario": "Leads with a specific, relatable problem moment the viewer recognizes",
  "product_feature_label": "Simply names a product or feature with little or no angle"
}
```

Creative style criteria:
```json
{
  "product_demo": "Shows or walks through the product in use",
  "founder_or_exec_voice": "Written in the first person by a founder, executive, or employee",
  "customer_story": "Tells a named or specific customer's story or result",
  "company_announcement": "Announces company news, a launch, or a milestone",
  "offer_promo": "Promotion built around a trial, gift, bonus, or incentive",
  "lead_magnet": "Offers a report, guide, webinar, or other content in exchange for signup",
  "problem_story": "Tells a story about a problem and how it gets resolved",
  "brand_statement": "Broad positioning claim about the company or platform"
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
  "ad_001_style": {
    "type": "choice",
    "instructions": "What creative style best describes `ad_001`?",
    "criteria": { "...": "all creative style options" }
  }
}
```
The backticks around `ad_001` tell Jev to read that key from the State.

## Step 4: Run in batches
- Put about **44 unique ads per run** (88 questions).
- **State** editor:
```json
{
  "context": "LinkedIn ads from COMPETITOR (WHAT_THEY_SELL). Each ad lists LinkedIn's format name, the ad type (company page, or a thought-leader post by a person that the company promoted), and the ad copy. Only the copy text is available, not the visuals.",
  "ad_001": "Format: Video Ad. Type: company. Copy: ...",
  "ad_002": "Format: Single Image Ad. Type: thought_leader. Copy: ..."
}
```
- **Questions** editor: paste the hook and style pair for every key in the batch.
- Before you run, check that the issues counter next to Questions reads 0 and that the Response panel lists every question.
- Press **Run** (⌘↵). For each question, record the top option and its **Confidence** score, keyed by unique ID.
- Repeat until every unique version is done. Run everything in a single pass so the results are consistent.

## Multi-advertiser mode
When `ADVERTISERS` is given, work through the list one advertiser at a time, running Steps 1–4 in full for each before moving to the next. Then build the sheets once, in Step 5, from all of them.

1. **Lock one label set before the first advertiser.** Build the hook and style criteria once and reuse them unchanged for every advertiser. If the advertisers sell very different things and one set won't fit, tell the user and ask whether to split them into separate lists.
2. **Normalize the list.** Give each advertiser a short slug (`acme`, `globex`) and resolve any missing `company_id`. Drop exact duplicates of a `company_id`.
3. **Loop.** For each advertiser in order:
   - Run Step 1 and Step 2 with that advertiser's name, `company_id`, and scope. `order` restarts at 1 for each advertiser's kept ads.
   - Keep the same `WINDOW` and `COUNTRY` for every advertiser, or the comparison isn't like for like.
   - Prefix unique IDs and State keys with the slug: `acme_U1`, `acme_ad_001`.
   - Keep each Jev batch to one advertiser.
   - Record a status row: `Advertiser | Company ID | N matched | Loaded | Kept after filter | Unique versions | Jev runs | Status | Notes`.
4. **Don't stop the list on one failure.** If an advertiser can't be found, has no ads in the window, or the pull stalls, mark its status (`not_found`, `no_ads_in_window`, `partial`) with a note and move on. Report every skipped or partial advertiser at the end.
5. **Resume, don't restart.** Keep the status rows and recorded answers as you go. After an interruption or a rate-limit pause, pick up at the first advertiser not marked `done`, and don't re-run finished advertisers.

## Step 5: Build the sheets
**Ads** sheet: expand each unique version's answers back to every ad that shares its copy. Use these columns, in this order:

`Order | Hook | Hook confidence | Style | Style confidence | LinkedIn format | Advertiser | Paid for by | Ad type | Copy | Ads sharing this copy | Ad Library link | Ad ID`

- Ad Library link = `https://www.linkedin.com/ad-library/detail/` + Ad ID.
- Store Ad ID as **text**.
- Flag every row where either confidence is **below 60%**. Treat those rows as ties that need a human check.

**Summary** sheet: list one hook, style, or LinkedIn format label per row, starting in A3.
```
Ads:            =COUNTIF(Ads!B:B, A3)
Share:          =IF(COUNT(Ads!A:A)=0, "N/A", B3/COUNT(Ads!A:A))
Newest 50:      =COUNTIFS(Ads!B:B, A3, Ads!A:A, "<=50")
Thought leader: =COUNTIFS(Ads!B:B, A3, Ads!I:I, "thought_leader")
```
For style, count column D instead of B; for LinkedIn format, column F. Compare the newest 50 with the rest to see what the competitor has shifted toward recently, and compare company-page ads with thought-leader ads.

### Reach-mode sheets
In reach mode, the **Ads** sheet always has `Competitor` in column **N** (even for one advertiser), then these columns from **O**, in this order, as `reach_tables.py` writes them:

`Impressions | Impr low | Impr high | Impr mid | Open range | Ran from | Ran to | Top country | Top country share | Countries | Destination | UTM source | Targeting`

So `Impr low` is column P, `Impr high` is Q, and `Impr mid` is R. Add to the **Summary** sheet, per label in A3:
```
Impr (mid):       =SUMIFS(Ads!R:R, Ads!B:B, A3)
Share of impr:    =IF(SUM(Ads!R:R)=0, "N/A", F3/SUM(Ads!R:R))
Impr range:       =TEXT(SUMIFS(Ads!P:P, Ads!B:B, A3), "#,##0") & "–" & TEXT(SUMIFS(Ads!Q:Q, Ads!B:B, A3), "#,##0")
```
(These assume the Summary's existing columns are A–E, so Impr (mid) lands in F. For style, swap `Ads!B:B` for `Ads!D:D`; for LinkedIn format, `Ads!F:F`.) Put "share of ads" next to "share of impressions": the gap between them is the story, such as a hook with 10% of ads and 40% of impressions.

- **Most seen** sheet: paste `versions.csv`, already sorted by summed mid impressions. Show the top 25 with their range, number of ads, hook, style, format, and an example link.
- **Countries** sheet: paste `countries.csv`. Build a country × hook matrix with countries down column A (from A3) and hooks across row 2 (from B2):
```
=SUMIFS(Countries!$J:$J, Countries!$F:$F, $A3, Countries!$C:$C, B$2)
```
  Divide by each country's total to get the hook mix by country. Repeat with column D for style.
- Always show the low–high range next to any total: most ads report "< 1k", so the mid estimates carry real uncertainty.

### Multi-advertiser sheets
- **Ads** sheet: one combined sheet. Keep the 13 columns above in the same order and add `Competitor` (the advertiser from your list) as column **N**, so the formula columns don't move. `Order` is each advertiser's own order.
- **Summary** sheets: one tab per advertiser, named `Summary – <Advertiser>`, with the advertiser's name in `B1` and labels from A3 down:
```
Ads:            =COUNTIFS(Ads!B:B, A3, Ads!N:N, $B$1)
Share:          =IF(COUNTIF(Ads!N:N, $B$1)=0, "N/A", B3/COUNTIF(Ads!N:N, $B$1))
Newest 50:      =COUNTIFS(Ads!B:B, A3, Ads!A:A, "<=50", Ads!N:N, $B$1)
Thought leader: =COUNTIFS(Ads!B:B, A3, Ads!I:I, "thought_leader", Ads!N:N, $B$1)
```
  Don't stack several advertisers' blocks on one tab: a copied block would still point at the same `$B$1`.
- **Comparison** sheet: labels down column A (starting in A3), advertisers across row 2 (starting in B2). Each cell is that advertiser's share of the label:
```
=IF(COUNTIF(Ads!$N:$N, B$2)=0, "N/A",
    COUNTIFS(Ads!$B:$B, $A3, Ads!$N:$N, B$2) / COUNTIF(Ads!$N:$N, B$2))
```
  Add blocks for style (`$D:$D`) and LinkedIn format (`$F:$F`), and a row with each advertiser's thought-leader share:
```
=IF(COUNTIF(Ads!$N:$N, B$2)=0, "N/A",
    COUNTIFS(Ads!$I:$I, "thought_leader", Ads!$N:$N, B$2) / COUNTIF(Ads!$N:$N, B$2))
```
  Put the status rows under the table. "N/A" marks an advertiser with no ads kept, which is different from a real 0%.
- In reach mode, add an impression-weighted Comparison block next to the ad-count one:
```
=IF(SUMIFS(Ads!$R:$R, Ads!$N:$N, B$2)=0, "N/A",
    SUMIFS(Ads!$R:$R, Ads!$B:$B, $A3, Ads!$N:$N, B$2) / SUMIFS(Ads!$R:$R, Ads!$N:$N, B$2))
```
- Share is fairer than raw counts, since advertisers run very different numbers of ads. Note any advertiser with fewer than ~30 kept ads as a small sample.

## Step 6 (optional): Findings to share
- Pick 3–4 findings and back each one with a single number, such as "1 in 3 ads is a thought-leader post".
- Make one 16:9 image per finding at 1600×900.
- Cite the source on each image: LinkedIn Ad Library, the window and country, the pull date, and Jev by TypeSafe.
- Write one post per image.

## Rules and pitfalls
- Don't call any ad "top," "most-shown," or "best-performing." LinkedIn's library ranks only by date. Say "newest" or "recent."
- Don't report impressions, run dates, or targeting for ads outside the EU and Brazil; LinkedIn doesn't publish them.
- In reach mode, call ads "most seen" by estimated impressions, and always give the range. Don't call them "best-performing"; impressions aren't results.
- The country split covers the impressions LinkedIn reports for that ad, which can include countries outside the search filter (an ad found with `countries=AT,CH` reported 100% United Kingdom). Report it as LinkedIn shows it, and don't read the search filter as where ads were shown.
- Impressions are cumulative for the ad's whole run, as of the pull date. Note the pull date next to every number.
- Always filter by advertiser or payer. The fuzzy name search pulls in unrelated companies and people.
- Jev sees text only. LinkedIn's own format label is reliable; the creative style is an inference from the copy.
- Answers under 60% confidence can flip between runs. Treat them as ties.
- Scrub UI labels before sending, or they skew the answers.
- Go slowly: one page at a time, with pauses. A 429 means wait, not retry.
- In the final output, report the "N ads match" count, the number loaded, the number dropped by the filter, and the number kept, for every advertiser.
- Filter and number the competitor's ads before applying any scope or dedupe, and verify every kept ad on its own detail page.
- In multi-advertiser mode, never compare advertisers labeled with different criteria sets, windows, or countries, or in different passes.

## Scaling
For more than a few hundred unique ads, or for an `ADVERTISERS` list, create a key on the TypeSafe **API Keys** page and send the same State and Questions from a script that loops over the advertisers and their batches. Check TypeSafe's docs for the endpoint and request format. Estimate the total unique versions before starting and confirm the balance covers it. The Ad Library pull itself can't be sped up much because of LinkedIn's rate limits, so budget time for Step 2 on large pulls.
