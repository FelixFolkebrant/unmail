**Idea**
The primary goal is to just clean up my inbox. We do this through sorting all unimportant mail into their correct categories and move them outside of the mailbox. Any mail that is important requires some kind of action or has some kind of information

---

# Technical details

For both:

- biome
- pnpm
### Backend

- Typescript? Same langauge -> Compatibility
- Gmail API
- JEV for first cheap classification
- Openrouter -> GPT-Luna and GPT-Terra based on task and escalation. Luna should be enough to reason about mail classification or reclassification etc. You probably want Terra or similar when writing mails. Models not set in stone as we have openrouter.

#### Pipeline

Event driven, when a new mail appears.
**1. JEV classification**

```json
{
  "category": "tracking",
  "category_probability": 0.93,
  "requires_reply_probability": 0.04,
  "requires_action_probability": 0.12,
  "important_information_probability": 0.96
}
```

**2. GPT6-Luna**
For all mails that are not clearly unimportant. Double checks classification and then writes summary and other AI generated things such as maybe a draft reply etc. This format needs to be specified for different categories.

### Frontend

- React
- Typescript
- vite

---

# Views

### Categories

Each category gets its own view

### Overview

Like a dashboard for a glance of each category.
I want overview to get a notification if we are completly unsure of a mail. Then we show them as unsure and ask the user to pick what it is.

### All mails

Just a normal compact gmai type view of all mails. Here the goal of this menu is to make sure that all mails are categorized correctly, so we want to be able to see the category quickly.

### Settings

Lets not worry too much about settings for now. Just open an empty settings page

### Account

Just an gmail account selector to add or log out account.

---

# Categories

### Updates

What: Needs to be acknowledged - Updates to application, new policy? Confirmations?
Sollution: Group information and present quickly.

Digest like feed

- Who
- What, title
- What, explaination
- When

Updates should be grouped. If registered for multiple courses, or a 4 github commits where merged etc.

### Tasks

Example could be "your subscription is running out". It is information, and will be only one mail probably, but require an action.

- Who
- What to do
- Why, what it is. Link
- Deadline (if found)
- When last message was received
- Checkbox

### Tracking

Threads of mail that I receive, but won't need responding. Info here can still be urgent.

- Deliveries

Items stay in the inbox until resolved. A project can group tracking items with related tasks, updates, and conversations.

**What do you need to know at a glance?**

- **What?** Summary AI generated, not title
- **Stage**: Progress of what stage the package is at.
- **Time**: Of last update. Maybe checkpoints?

### Conversations

Threads of mail where I have to respond. Draft if it makes sense. Never autosend.
The title is a generated summary that describes the conversation (like a chatGPT convo title).
Your next suggested action is calculated by the AI and displayed (answer, book a meeting, done). The user has the final say if a conversation is "done" and closed. The user can at any time do this of course.

**What do you need to know at a glance?**

- **Summary**: (not title)
- **Text**: Start of message. Maybe cut out "Hi!...". My messages: "You: text"
- **Who**: Who sent? Icon as well?
- **Time**: Of last reply.

---

# Clarifications

**Categories vs states**

- Categories: Updates, Tasks, Tracking, Conversations, Unimportant
- States: Unseen, Waiting for reply, Completed, Resolved, Uncertain

**Category can change**
Examples:
Tracking -> Conversations -> Tracking
Application submitted → interview invitation → you confirm → waiting for their next decision.
Updates -> Tasks
Renewal notice → payment fails

**Inbox rules**
The tags should transfer to gmail, however the app is nondestructive. All mail stays in the inbox apart from the unimportant, these are categorized and removed from inbox (not deleted, just moved so that they are still searchable)

**What happens with existing mailbox**
Lets not worry too much about this. When beta testing this as we are creating it now, just leave it as it is. As I want to test it on real mails, the option should be to backfill X amount of mails from the history, just grab the X most recent that haven't been classified.

**Lifecycle**

- An Update marked seen gets another mail -> Now it is a thread that needs seeing again.
- A Task marked completed gets another relevant mail -> Reopen the task and add an item
- Tracking reaches delivery -> Not solved until the user has picked it up and has explicitly told that it is done
- Done conversation gets a new mail -> Auto reopen even though it might just be a confirmation, then prompt the user to close it after reading the confirmation.

### Cases

Cases can contain multiple Gmail threads. Cross-thread grouping initially uses deterministic matching and manual merging.
**Matching**

1. If a Gmail thread is already associated with a Case, use that Case.
2. Otherwise, look for exact matches using normalized identifiers (order numbers, tracking numbers, reference numbers), including their type and issuer to prevent collisions.
3. If no strong match exists, create a new Case.
4. Related Case suggestions can be generated using shared entities, topics, subjects, participants and recency. Similarity alone never triggers an automatic merge.

**Stored information**
During normal LLM classification/extraction, also extract structured identifiers, entities and descriptive topics useful for future matching. No separate LLM call is needed specifically to generate search terms.
Store Case-to-thread associations permanently, including manual corrections. Closed Cases remain searchable. Linking or merging Cases must be reversible and must not alter Gmail's original thread structure.

**Later improvements**

- Deterministic suggestions using indexed metadata.
- LLM verification of a small shortlist of plausible matches.
- Vector search if simpler retrieval proves insufficient.
  Do not implement autonomous search agents or full-mailbox semantic comparisons in V1.

# To implement later

### Projects

Maybe add projects for shared context and a way to easily group mails? Then you can add documents and other stuff and easily @ them in a chat since they are in the project

### Calendar integration

For time suggestions. When a mail is sent for a time suggestions, they get booked up as preliminary.

### Full conversation mail client support

The full view is the most complicated, as we need to be able to answer and forward etc. Becomes more of a heavy client. Maybe just add an "open in gmail" button for now?

### Advanced tracking

The app automatically following tracking through the carrier website. Updates might not be sent with new mails each time, sometimes you just get a tracking link.

### Writing style adaptation

AI learns your writing style based on previous mails or an assortment of mock mails you have written.

### Other clients than just gmail

Requires creating custom mail server. Just not needed atm.
