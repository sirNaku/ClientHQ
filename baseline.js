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

/* ---------------------------------------------------------------
   Project types (v1.1). Each new project starts from one of these.
   Placeholders: {{name}} project, {{client}} client (or "Standalone"),
   {{start}} {{launch}} {{end}} dates, {{type}} project type.
   Deliverable due dates are offsets in days from the project's
   start, launch (go-live) or end date.
   --------------------------------------------------------------- */
window.CHQ_BRIEF = `# {{name}}: project brief

| | |
|---|---|
| **Client** | {{client}} |
| **Type** | {{type}} |
| **Start** | {{start}} |
| **Go-live** | {{launch}} |
| **End** | {{end}} |

## 1. Overview
What this project is, why it exists, and what success looks like in one sentence.

## 2. Objectives and KPIs
- **Primary objective:**
- **Secondary objectives:**
- Targets live in **Setup → Targets**. **Results** tracks them against the actual numbers.

## 3. Audience
- **Who:**
- **What they care about:**
- **Where they are:**

## 4. Key message and hook
- **One message:**
- **Hook ideas:**
- **Call to action:**

## 5. Deliverables
Tracked in the **Deliverables** tab: every asset, its format, due date and status.

## 6. Timeline
| Phase | Dates | What happens |
|---|---|---|
| Pre-production | | Brief, concepts, shot list, approvals |
| Production | | Shoot day(s) |
| Post-production | | Edit, captions, client review |
| Live | {{launch}} → | Posting, engagement, stories |
| Wrap | {{end}} → | Results, wrap report, lessons |

## 7. Platforms and formats
| Platform | Formats | Notes |
|---|---|---|
| | | |

## 8. Budget
| Item | Amount |
|---|---|
| Production | |
| Paid boost | |
| Talent / creators | |

## 9. Approvals
- **Who approves:**
- **Turnaround:**

## 10. Publishing checklist
- [ ] Hashtags
- [ ] Links and UTMs
- [ ] Approved creative assets
- [ ] Tags and mentions
- [ ] Spellings of names, products and places

## 11. Wrap notes
What worked, what didn't, what to repeat next time. This section goes into the wrap report.
- 
`;

window.CHQ_PROJECT_TYPES = [
  {key:"campaign", label:"Campaign / launch", blurb:"A launch or campaign with a teaser, launch and sustain phase.",
    targets:[{metric:"reach", target:25000}, {metric:"interactions", target:1500}, {metric:"custom", label:"Sales / sign-ups", target:100}],
    slots:[],
    deliverables:[
      {name:"Teaser Reel", format:"Instagram Reel 15s", from:"launch", days:-7},
      {name:"Countdown Stories (3)", format:"Instagram Story", from:"launch", days:-3},
      {name:"Launch Reel", format:"Instagram Reel 30s", from:"launch", days:0},
      {name:"Launch carousel", format:"Instagram Carousel", from:"launch", days:0},
      {name:"Launch-day Stories set", format:"Instagram Story", from:"launch", days:0},
      {name:"TikTok cut", format:"TikTok", from:"launch", days:1},
      {name:"Sustain post: FAQ / reviews", format:"Instagram Carousel", from:"launch", days:7}],
    ideas:[
      {title:"Countdown teaser: 3 seconds of the reveal", format:"Reel 15s", hook:"Something new is coming to {{client}}."},
      {title:"Behind the build", format:"Reel 30s", hook:"How {{name}} came together."},
      {title:"Launch-day POV", format:"Reel / TikTok", hook:"Day one. Doors open."},
      {title:"FAQ carousel", format:"Carousel", hook:"Everything you've asked about {{name}}."}],
    extra:{key:"plan", title:"Launch plan", markdown:`# {{name}}: launch plan

| Phase | Dates | Goal | Content |
|---|---|---|---|
| Teaser | before {{launch}} | Build curiosity | Countdown Stories, teaser Reel |
| Launch | {{launch}} | Maximum reach | Launch Reel, carousel, Stories, TikTok |
| Sustain | after {{launch}} | Keep it going | FAQ, reviews, UGC reposts |

## Launch-day run sheet
| Time | Action | Who |
|---|---|---|
| | Post launch Reel | |
| | Stories every 2–3 hours | |
| | Reply to every comment for the first hour | |

## Paid support
- Boost the best organic post after 48 hours:
`}},
  {key:"event", label:"Event coverage", blurb:"Promote, cover live and recap an event.",
    targets:[{metric:"reach", target:15000}, {metric:"custom", label:"Tickets sold / attendance", target:150}],
    slots:[],
    deliverables:[
      {name:"Announcement post", format:"Instagram Carousel", from:"launch", days:-14},
      {name:"Promo Reel", format:"Instagram Reel 20s", from:"launch", days:-7},
      {name:"Countdown Stories", format:"Instagram Story", from:"launch", days:-1},
      {name:"Live Stories during the event", format:"Instagram Story", from:"launch", days:0},
      {name:"Edited photo set (30)", format:"Photos", from:"launch", days:2},
      {name:"Recap Reel", format:"Instagram Reel 30s", from:"launch", days:3},
      {name:"Thank-you post", format:"Instagram Post", from:"launch", days:4}],
    ideas:[
      {title:"Setup time-lapse", format:"Reel 15s", hook:"Two hours before doors."},
      {title:"Meet the talent", format:"Reel 30s", hook:"Who you're seeing at {{name}}."},
      {title:"Best moments recap", format:"Reel 30s", hook:"If you missed {{name}}, here it is."}],
    extra:{key:"runofshow", title:"Run of show", markdown:`# {{name}}: run of show

**Date:** {{launch}} · **Venue:** · **Contact on site:**

| Time | Moment | Shot to get | Who |
|---|---|---|---|
| | Doors / arrivals | Wide of the room filling up | |
| | Signature drink / dish | Macro pour, hands, garnish | |
| | Main moment | Crowd reaction, stage, faces | |
| | Peak of the night | B-roll, energy, Stories | |
| | Close | Thank-you, team photo | |

## Must-get shots
- 

## Delivery specs
- Photos: edited, 4:5 and 9:16 crops
- Video: 9:16, captions burned in
`}},
  {key:"series", label:"Content series", blurb:"A recurring series with episodes on a weekly slot.",
    targets:[{metric:"views", target:20000}, {metric:"follows", target:150}, {metric:"posts", target:6}],
    slots:[{day:3, time:"18:00", platform:"Instagram Reel", slot:"Series episode"}],
    deliverables:[
      {name:"Series trailer", format:"Instagram Reel 15s", from:"start", days:7},
      {name:"Cover / thumbnail template", format:"Design", from:"start", days:5},
      {name:"Episode 1", format:"Instagram Reel", from:"start", days:10},
      {name:"Episode 2", format:"Instagram Reel", from:"start", days:17},
      {name:"Episode 3", format:"Instagram Reel", from:"start", days:24},
      {name:"Episode 4", format:"Instagram Reel", from:"start", days:31}],
    ideas:[
      {title:"Trailer: what this series is", format:"Reel 15s", hook:"Every week on {{name}}..."},
      {title:"Episode: a viewer question answered", format:"Reel 30–45s", hook:"You asked, so we're answering."}],
    extra:{key:"episodes", title:"Episode list", markdown:`# {{name}}: episode list

**Format:** · **Length:** · **Posts:** weekly

| Ep | Title | Hook | Shoot date | Post date |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |

## Series rules
- Same open, same cover style, same end card every episode.
- Hook in the first 2 seconds.
- End with the next episode's tease.
`}},
  {key:"collab", label:"Brand collaboration", blurb:"Sponsored or partner content with deliverables, usage and terms.",
    targets:[{metric:"reach", target:20000}, {metric:"er", target:5}, {metric:"clicks", target:200}],
    slots:[],
    deliverables:[
      {name:"Concept for brand approval", format:"Doc / moodboard", from:"start", days:5},
      {name:"Draft for approval", format:"Instagram Reel", from:"launch", days:-5},
      {name:"Final sponsored Reel", format:"Instagram Reel", from:"launch", days:0},
      {name:"Stories with link (3)", format:"Instagram Story", from:"launch", days:0},
      {name:"Insights report to brand", format:"Report", from:"launch", days:7}],
    ideas:[
      {title:"Product in a real moment", format:"Reel 30s", hook:"How we actually use it."},
      {title:"Signature drink with the partner product", format:"Reel 20s", hook:"We made something with them."}],
    extra:{key:"terms", title:"Terms & usage", markdown:`# {{name}}: terms and usage

| | |
|---|---|
| **Brand / partner** | |
| **Contact** | |
| **Fee / trade** | |
| **Payment terms** | |
| **Usage rights** | (organic only / paid usage, how long) |
| **Exclusivity** | |
| **Approval rounds** | |

## Required in every post
- Disclosure: paid partnership label / #ad
- Tags and handles:
- Link / code:

## Brand do's and don'ts
- 
`}},
  {key:"shoot", label:"Shoot / media job", blurb:"A photo or video job with a delivery list and specs.",
    targets:[{metric:"custom", label:"Deliverables on time", target:100}],
    slots:[],
    deliverables:[
      {name:"Shot list approved", format:"Doc", from:"start", days:-2},
      {name:"Edited photos (25)", format:"Photos 4:5 + 9:16", from:"start", days:5},
      {name:"Recap Reel 30s", format:"Video 9:16", from:"start", days:7},
      {name:"Short clips (3)", format:"Video 9:16", from:"start", days:7},
      {name:"Raw selects gallery", format:"Gallery link", from:"start", days:7}],
    ideas:[],
    extra:{key:"shotplan", title:"Shot plan", markdown:`# {{name}}: shot plan

**Shoot date:** {{start}} · **Location:** · **Call time:** · **On-site contact:**

## Shot list
### Food & drink
- 
### Space and atmosphere
- 
### People
- 

## Gear
- 

## Delivery specs
| Asset | Ratio / size | Count | Due |
|---|---|---|---|
| Photos | 4:5, 9:16 | 25 | |
| Reel | 9:16, 30s | 1 | |

**File naming:** client_project_date_##  ·  **Delivery link:**
`}},
  {key:"holiday", label:"Holiday promo", blurb:"A holiday or seasonal push: offer, countdown, day-of, recap.",
    targets:[{metric:"reach", target:15000}, {metric:"custom", label:"Reservations / bookings", target:80}, {metric:"custom", label:"Sales / gift cards", target:50}],
    slots:[],
    deliverables:[
      {name:"Announcement post", format:"Instagram Carousel", from:"launch", days:-14},
      {name:"Offer / menu carousel", format:"Instagram Carousel", from:"launch", days:-10},
      {name:"Holiday drink Reel", format:"Instagram Reel 20s", from:"launch", days:-7},
      {name:"Booking / gift card push", format:"Instagram Story", from:"launch", days:-5},
      {name:"Countdown Stories", format:"Instagram Story", from:"launch", days:-2},
      {name:"Day-of post", format:"Instagram Reel", from:"launch", days:0},
      {name:"Thank-you / recap", format:"Instagram Post", from:"launch", days:2}],
    ideas:[
      {title:"The holiday drink, start to finish", format:"Reel 20–30s", hook:"The {{name}} drink, made in 20 seconds."},
      {title:"Staff holiday picks", format:"Carousel", hook:"What our team is ordering this season."},
      {title:"Last-call reminder", format:"Story", hook:"Last chance to book."}],
    extra:{key:"promo", title:"Promo calendar", markdown:`# {{name}}: promo calendar

**Holiday / date:** {{launch}} · **Offer:** · **Booking link:**

| Date | Moment | Post | Offer / CTA |
|---|---|---|---|
| | Announce | Carousel | Save the date |
| | Offer reveal | Carousel | Book / buy |
| | Countdown | Stories | Last chance |
| {{launch}} | Day of | Reel + Stories | Walk in / book |
| | Thank you | Post | See you next year |

## Offer details
- What:
- Price:
- Limits / dates:
`}}
];
