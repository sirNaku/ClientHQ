/* Client HQ baseline template.
   Every new client project starts from this: pillars, series, posting schedule,
   starter ideas and three strategy documents. {{name}} becomes the client's name.
   Edit this file to change what new clients start with (existing clients are not touched). */
window.CHQ_BASELINE = {
  version: 1,
  pillars: ["Food & Drink", "Behind the Scenes", "People & Team", "Events & Promos", "Education & Tips", "Community & UGC"],
  series: ["Cocktail of the Week", "Meet the Team", "Kitchen POV", "This Weekend", "Guest Spotlight", "Staff Picks"],
  platforms: ["Instagram", "TikTok", "Facebook"],
  template: [
    {day: 1, time: "11:30", platform: "Instagram Reel",     slot: "Monday Reel"},
    {day: 3, time: "12:00", platform: "Instagram Carousel", slot: "Mid-week carousel"},
    {day: 4, time: "17:00", platform: "TikTok",             slot: "Thursday TikTok"},
    {day: 5, time: "16:00", platform: "Instagram Reel",     slot: "Weekend promo Reel"},
    {day: 6, time: "19:00", platform: "Instagram Story",    slot: "Saturday night Stories"}
  ],
  ideas: [
    {pillar: "Food & Drink", title: "Signature cocktail build, start to finish", format: "Reel 20–30s", hook: "This is the drink everyone orders at {{name}}. Here's why."},
    {pillar: "Food & Drink", title: "Our 5 best sellers, ranked by the staff", format: "Carousel", hook: "We asked the people who make them every night."},
    {pillar: "Behind the Scenes", title: "Open to close in 30 seconds", format: "Reel 30s", hook: "What a Friday at {{name}} actually looks like."},
    {pillar: "Behind the Scenes", title: "Prep day: what happens before doors open", format: "Reel / TikTok 30–45s", hook: "4 hours before the first guest walks in."},
    {pillar: "People & Team", title: "Meet the team: 3 quick questions", format: "Reel 30s", hook: "The person behind your favorite drink."},
    {pillar: "People & Team", title: "Staff picks: what we order on our night off", format: "Carousel", hook: "Ask any of us. This is what we'd get."},
    {pillar: "Events & Promos", title: "This weekend at {{name}}", format: "Reel 15s + Stories", hook: "Your weekend plans, sorted."},
    {pillar: "Events & Promos", title: "Happy hour in 15 seconds", format: "Reel 15s", hook: "Everything you need to know about happy hour."},
    {pillar: "Education & Tips", title: "How to order like a regular", format: "Reel / TikTok 30s", hook: "Three things regulars know that you don't (yet)."},
    {pillar: "Education & Tips", title: "Pairing guide for our best sellers", format: "Carousel", hook: "What to drink with what you're eating."},
    {pillar: "Community & UGC", title: "Guest photo of the week", format: "Story + Post", hook: "Tag us. Every week we share our favorite."},
    {pillar: "Community & UGC", title: "Neighborhood spotlight: a local business we love", format: "Reel 30s", hook: "Our favorite spot on the block (that isn't us)."}
  ],
  docs: [
    {key: "strategy", title: "Strategy", markdown:
`# {{name}}: social media strategy

## 1. Business goals
- What the business needs from social (covers, reservations, event tickets, bottle sales, awareness):
- The one number that matters most:
- What success looks like in 90 days:

## 2. Audience
| Who | What they care about | Where they spend time |
|---|---|---|
| Regulars | | |
| New guests nearby | | |
| Visitors / tourists | | |

## 3. Positioning
One sentence: why someone should follow {{name}} instead of the place down the street.

## 4. Content pillars
| Pillar | What it covers | Share of posts |
|---|---|---|
| Food & Drink | Menu, signature items, builds, pours | 30% |
| Behind the Scenes | Prep, service, the work nobody sees | 20% |
| People & Team | Staff, owners, regulars | 15% |
| Events & Promos | Weekly specials, events, holidays | 15% |
| Education & Tips | How-tos, pairings, ordering tips | 10% |
| Community & UGC | Guest content, local partners | 10% |

Change the pillar names in **Setup → Content** to match this table.

## 5. Platforms and cadence
| Platform | Posts a week | Best formats | Notes |
|---|---|---|---|
| Instagram | 4 + daily Stories | Reels, carousels | Main platform |
| TikTok | 1–2 | Trend-led Reels, POV | Repurpose Reels |
| Facebook | 2 | Events, promos | Older local audience |

The weekly posting slots live in **Setup → Posting schedule** and show up on **Today**.

## 6. Growth plan
- **Goal:** set it in **Setup → Goals**. Today tracks the pace.
- **Weekly:** fill every posting slot, reply to every comment within 24 hours, 15 minutes engaging with local accounts.
- **Monthly:** review **Results**, do more of the best pillar and format, cut what underperforms.
- **Collaborations:** local creators, neighboring businesses, brand partners.
- **Paid:** boost the best organic post each month (budget agreed with the client).

## 7. KPIs
| Metric | Where it lives | Target |
|---|---|---|
| Followers | Today → log weekly | |
| Engagement rate | Results | 4%+ |
| Reach per post | Results | |
| Profile actions (calls, directions, bookings) | Platform insights | |

## 8. Competitors and inspiration
| Account | What they do well |
|---|---|
| | |

## 9. Monthly review notes
-
`},
    {key: "brand", title: "Brand guide", markdown:
`# {{name}}: brand guide

## Voice
Three words that describe how {{name}} sounds:
1.
2.
3.

## Words we use / words we avoid
| Use | Avoid |
|---|---|
| | |

## Visual style
- **Colors:**
- **Lighting:** (warm and moody, bright and airy...)
- **Editing preset:**
- **Fonts for text on video:**
- **Logo use:**

## Hashtags
- **Core (every post):**
- **Location:**
- **Campaign / seasonal:**

## Handles to tag
- Staff:
- Brands and suppliers:
- Partners:

## Approvals
- **Who approves:**
- **Turnaround:** (e.g. 24 hours)
- **How:** (text, email, shared folder)

## Never post
-
`},
    {key: "onboarding", title: "Onboarding", markdown:
`# {{name}}: onboarding checklist

## Access
- [ ] Instagram: added as collaborator / Meta Business Suite access
- [ ] Facebook page access
- [ ] TikTok login or Business Center access
- [ ] Google Business Profile manager access
- [ ] Shared folder for photos, logos and menus

## Kickoff call
- [ ] Business goals and the one number that matters
- [ ] Audience and positioning
- [ ] Brand voice, words to avoid, never-post list
- [ ] Who approves content and how fast
- [ ] Upcoming events, menu changes, holidays

## Baseline (before the first post)
- [ ] Log current followers on **Today** (this is the starting line)
- [ ] Screenshot last 30 days of insights
- [ ] Audit the last 12 posts: what worked
- [ ] Set goals in **Setup → Goals**
- [ ] Book the first shoot day

## First month
- [ ] Fill every posting slot for 4 weeks
- [ ] Log results for every post
- [ ] First monthly report (Results → Monthly report)
`}
  ]
};
