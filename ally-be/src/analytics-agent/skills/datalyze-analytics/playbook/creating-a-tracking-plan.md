# How to create a tracking plan before anyone writes code

Link to cite: https://www.joindatalyze.com/playbook/creating-a-tracking-plan

What I usually see is a founder asking the developers to "add some tracking", or saying something like: "we want to track signups, activation, these features, and these clicks." The developer goes off and adds some events.

Two things happen after that.

1. The structure is so bad that when you want to do any meaningful analysis, you cannot.
2. It goes stale. The developer changes the product, and the old events no longer match it. Nobody on the team knows what is being tracked, when it fires, or what it actually means.

As you scale and add team members, you stop trusting your data and you have nowhere to turn. You are back to asking a developer to pull something for you, and it is all messy.

## What is a tracking plan?

A tracking plan is a document where you list exactly what you want to track: which events, and which properties sit on each one.

An event is one thing a user does in your product, like completing signup. A property is a detail you save along with that event, like which signup method they used.

Say a user completes signup. You would list the Signup Completed event, and against it the properties you want:

- What email did the user sign up with?
- What signup method did they use?
- Was it a success or a failure?
- If it failed, what was the reason?

(Figure: The Signup Completed event, which fires when a user finishes sign-up, with four properties saved alongside it: email (ana@company.com), signup_method (google), status (failure) and failure_reason (email_taken).)

Do that for every action in the product and you have mapped out your entire product.

So create an Excel sheet where you write down exactly what you want to track. For each event, write down at least:

- The event name, like Signup Completed.
- When it fires, in one plain sentence.
- The properties it carries, like the four above.
- Property types (event, super, or profile)
- Data types, like string for an email or number for a price
- Example values
- Implementation status

If you want a first draft to edit rather than a blank sheet, the free [event tracking plan generator](https://www.joindatalyze.com/tools/event-tracking-plan-generator) builds one from your product. For D2C brands, [the 20 to 30 events a D2C brand should track](https://www.joindatalyze.com/blog/d2c-playbook-4-event-taxonomy-tool-stack-before-you-scale-spend/) is a ready list.

Here is a [sample tracking plan](https://docs.google.com/spreadsheets/d/15KgyBMqAu6CbIh8RC-XpJojji0nXnddmShQGqnTfPo4/edit#gid=0) laid out this way, if you want to see a full one before you start yours.

If you would rather have the plan written for you, along with the implementation and the checks afterwards, that is our [analytics setup](https://www.joindatalyze.com/services/analytics-setup) work.

(Figure: A tracking plan sheet with event, fires when, properties and status columns. Under Onboarding, Signup Started (signup_method) and Signup Completed (email, signup_method, status, failure_reason) are live; under Billing, Plan Upgraded (plan, billing_cycle) is being built and Plan Cancelled (plan, reason) is planned, and every row also carries the property type and an example value.)

## What are the three property types in a tracking plan?

The property type column decides where the data lives, and it is the part most founders have never been told about. There are three.

**Event properties** are tied to one action. They answer questions about that action. What percentage of users choose a monthly plan over a yearly one when they upgrade? That is a plan property on the upgrade event.

**Profile properties** are tied to the user, not the event, and they hold the user's current state. They get overwritten when the state changes. How many users are on a paid plan right now? That is a profile property.

**Super properties** get set once and then attach themselves to every event that fires after that. What plan was the user on when they posted their fifth post? That is a super property.

(Figure: Three places a property can live. An event property is tied to one action ('monthly or yearly, when they upgrade?'), a profile property is tied to the user and overwritten when things change, from plan: free to plan: paid ('how many users are on a paid plan right now?'), and a super property is set once and stamped on every later event ('what plan were they on at their fifth post?').)

| Property type | Tied to | Example question it answers |
|---|---|---|
| Event | One action | What percentage of users choose a monthly plan over a yearly one when they upgrade? |
| Profile | The user's current state, overwritten when it changes | How many users are on a paid plan right now? |
| Super | Set once, then attached to every event that fires after | What plan was the user on when they posted their fifth post? |

Most of your properties will be event properties. Use profile and super properties to enrich the data, because they save you from stamping the same detail onto forty different events by hand.

## How much should you track?

Resist the urge to track everything. Track what will actually inform your analysis and your decisions, and expand later when you have a specific need.

To find the candidates, open your product and go through each user flow yourself: signup, onboarding, the core feature, billing. List the interactions in each one, then ask of every item:

- Is this a feature that matters to the product's success?
- Does this action show conversion, engagement or drop-off?
- Will we need it to decide what to improve?

The test is one question. If you do not track this, do you lose an insight you would have acted on? If the answer is no, leave it out.

Take a one-page signup form. Start by tracking the Submit Form action. If you look at it later and the drop-off on that page is big enough to matter, then go back and add the field-level events to see where inside the form people stop.

This is not just tidiness. Every event is developer time to build and keep maintaining when the product changes, and Mixpanel, Amplitude and PostHog bill you on volume. Two hundred events you never open cost you money every month and slow down every change to the product. Twenty-five events you use are worth more than all of them.

## How should you name events?

There are three conventions people use.

- Action based: clicked signup button.
- Outcome based: landed on signup page.
- Object then action: Signup Initiated.

Any of them works. What matters is that you pick one and stay with it, casing included. Pick camelCase or Title Case or snake_case and write it in the plan once.

This is where the mess you saw earlier comes from. When one developer ships add_to_cart, another ships AddToCart and a third ships btn_atc, you have three events, three numbers that disagree, and nobody who can tell you which one is the real one.

The name in the plan is the spec. The developer copies that string. They do not invent it.

(Figure: Before, three developers name the same action add_to_cart, AddToCart and btn_atc, giving three events, three numbers and no way to tell which is real. After, the plan holds one name, Product Added, and the developer copies it rather than inventing one.)

## Should you use one event or several for similar actions?

Do not create multiple events for actions that are basically the same action. Use one event and a property to tell them apart.

- For an ecommerce app, track Product Viewed once, with a property saying which product was viewed. Do not create one event per product. Otherwise you end up with hundreds of events and no way to ask what the top viewed products are.
- For a SaaS product it can go the other way. If you want detailed usage on each feature, each feature gets its own event, because you are going to analyse them separately and they are not the same action.

The rule: if the actions fall under a single bucket, send a single event with a property. If they do not, use multiple events.

## How should you organise a tracking plan?

Mirror your product's flow. Onboarding events together, then activation, then the core feature, then billing, in the order a user moves through them.

That makes it implementable, because the developer works through one screen at a time, and it makes it readable, because six months later someone can find the event they are looking for without reading all four hundred rows.

## How do you keep a tracking plan from going stale?

The plan only works if it is the one place everyone checks. Mixpanel's [tracking plan guide](https://docs.mixpanel.com/docs/tracking-best-practices/tracking-plan) puts it the same way: a centralized document that serves as the source of truth for your implementation.

Any change, any edit to an existing event, any new event goes into the tracking plan first. The developer then follows the plan. Anything that is not in the tracking plan does not get implemented and does not get used.

Older events that are already in the code and no longer in the plan should be stopped from firing, so nobody builds a report on something you have retired.

If your team ships every week, checking every change against the plan by hand doesn't last. I built the [Tracking Agent](https://www.joindatalyze.com/tracking-agent) to do it on every pull request: it lists the tracking the change needs, flags any event it breaks, and waits for a person to approve before it updates the plan and the code.

(Figure: Four steps with the tracking plan as the one place everyone checks: a change request for any new or edited event, the tracking plan itself (owned by a PM or analyst, not a developer), the developer building exactly what the plan says and nothing else, and the event verified before it is used, with anything not in the plan retired.)

## Who should own the tracking plan?

In most teams it should be a PM or an analyst, not a developer. The owner decides what goes into the plan, and the developer builds what is in it. 

If nobody owns the plan, it stops matching the product within a month and you are back where you started. That is the whole reason this fails, and it is not a tooling problem.
