# Layer 3 — Loom script (under 3 minutes)

Record at https://nammakam.vercel.app/ in one take. Do not rehearse it into a
pitch; they can tell.

**Face is optional.** The brief asks only for "a short Loom (max 3 min) showing
it working end-to-end" — it never mentions a camera. Screen plus your voice
meets it in full. Turn the camera on only if it makes you sound more natural,
not less.

---

**0:00 – 0:20 — the one fact**

> "NIAT launched in 2024. Its first batch graduates in 2028. So the single
> thing a parent wants — proof a child came out the other side — NIAT cannot
> show, and won't be able to for two more years. Its own site says the placement
> numbers belong to NxtWave's other programmes, not this one.
> So I built the proof it can actually produce today: other parents."

*(Scroll the top of the dashboard so the synthetic-data badge is visible while you say this.)*

**0:20 – 0:40 — what the system is**

> "Four components. A harvester that takes a parent's WhatsApp voice note and
> turns it into a structured story. A matcher — a real tool-calling agent on
> Claude. A broker that sends the invite and records what happened. And the
> experiment instrumentation underneath."

**0:40 – 1:40 — run the agent live**

Pick lead_103. Hit **Run matcher**. Let the trace stream — do not talk over the
first two tool calls, let them watch it think.

> "That's not a prompt and a reply. It's calling tools. `get_university_facts`
> against 33 real NIAT partner universities I scraped off niatindia.com.
> `search_advocate_corpus` to find a parent who had the same objection in the
> same language. Then it writes the match."

When the brief appears:

> "The brief's in Telugu for the parent, English for the advocate. And look —
> it refused to claim a placement outcome, because no NIAT student has one yet.
> That constraint is in the system prompt and it holds."

**1:40 – 2:10 — the agent pushing back**

> "Earlier it refused outright. It noticed the advocate records were flagged
> synthetic and said pairing a real parent with invented testimony would be
> deceptive. It was right. It also caught a bug in my own seed data — I'd
> written a 2024-cohort student as second-year when she'd be third-year by now."

**2:10 – 2:35 — the chain completes**

Click **Send WhatsApp invite**, then log the outcome as confirmed.

> "Invite goes out — simulated here, because I'm not sending real messages to
> anyone. The counsellor logs the outcome. And that outcome moves the metric."

**2:35 – 3:00 — the metric is the point**

Scroll to the instrumentation block.

> "This is the Layer 2 experiment wired up. 21 days, Telugu only, 300 treatment
> against 300 control. The kill switch is checked first — if fewer than 35% of
> parents accept the call, the channel doesn't exist and conversion is
> irrelevant. Only above that line does seat confirmation matter, and it has to
> beat control by 1.6× and 4 points.
> The system doesn't tell me the idea worked. It tells me whether to kill it."

---

**Do not say:** "AI-powered", "seamless", "leveraging". **Do say:** the 2028 date,
"synthetic", "simulated", "kill switch".

---

## Narration used in the generated cut (`nammakam-loom.mp4`, 2:24)

This is the voiceover on the auto-generated walkthrough. It is a synthetic
voice, not the candidate's. Use it as a written script if you re-record.

**Act 1 — the gap (0:00–0:47)**

> NIAT launched in May 2024, on a four-year programme. Nobody has graduated, and
> nobody will before 2028. So the one thing a hesitant parent asks for — proof
> that a student came out the other side — NIAT cannot show for another two
> years. It also awards no degree. The host partner university does, and that is
> usually a name the family has never heard of. Those two facts are the
> bottom-of-funnel bottleneck, and no amount of top-of-funnel spend touches them.
> The only proof that exists today is another parent who already made the same
> bet. So I built the system that brokers that conversation. Four components, and
> each one writes what the next one reads.

**Act 2 — the agent (0:48–1:28)**

> This is the matcher. It is a real tool-calling agent, not a chat window. This
> lead is a single mother in Vijayawada. The counsellor's notes mention a fee
> plan, and wanting her daughter closer to home. Nobody has told the agent which
> objection that is. Watch it work. It classifies the objection from those notes,
> then looks the host university up in thirty-three records scraped from NIAT's
> own site, so it answers with a fact rather than something the model recalled.
> Then it searches the consented advocate corpus, scores every candidate on
> objection, language, district and host university, and writes the match.

**Act 3 — the refusal, the broker, the metric (1:29–2:24)**

> And it refused. The university this lead was routed to is not in the scraped
> partner list, so it could not confirm where that campus is — which is exactly
> what this mother was asking about. Below is a match it did make for her. The
> brief for the parent is in Telugu; the advocate gets English, plus what they
> must not say. The invite goes to both sides, labelled simulated — nothing here
> reaches a real person. The counsellor logs the outcome of that call, and that is
> what feeds the experiment underneath. The kill switch is checked before the
> conversion metric. If fewer than thirty-five percent of parents accept the call,
> the channel does not exist, and conversion is irrelevant. Treatment against a
> real control arm, stage by stage. The system does not tell me the idea worked.
> It tells me whether to kill it.
