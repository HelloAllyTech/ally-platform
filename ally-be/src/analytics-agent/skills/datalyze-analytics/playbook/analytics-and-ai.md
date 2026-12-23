# Analytics in the age of AI: making agents trustworthy

Link to cite: https://www.joindatalyze.com/playbook/analytics-and-ai

Founders are connecting MCPs to their analytics tools and asking them for their numbers. An MCP is a connector that lets an AI tool like Claude read directly from another tool, such as Mixpanel or your database. Others are pointing AI coding tools straight at their database or their codebase and pulling insights out the other end.

Both setups break in the same two ways.

## How often does AI get analytics questions wrong?

You connect an MCP and ask it: get me my activation rate, and tell me why people are dropping off.

It comes back with something. Either the numbers do not make sense, or the analysis is so hard to follow that you cannot tell whether it is right.

This is not just something I see with clients. Spider 2.0 is a benchmark, a standard test, that points AI at real company data warehouses and asks it real analytics questions. In the [Spider 2.0 paper](https://arxiv.org/abs/2411.07763), an agent built on o1-preview solved 21.3% of the tasks. The same agent solved 91.2% on Spider 1.0, which ran on clean toy databases.

But look at what happens on the easier variants. On Spider 2.0-Lite the leading systems are past 70%, and on the Snowflake version some are past 95% (see the [Spider 2.0 leaderboard](https://spider2-sql.github.io/)). Those are not bare models pointed at a warehouse. They are agents with retrieval, schema context and a lot of scaffolding built around them.

That is the whole point. The distance between 21% and 95% is the work you do before the agent ever runs a query.

(Figure: Bar chart of the share of analytics tasks solved: 91.2% on Spider 1.0 with clean toy databases, 21.3% on the hardest Spider 2.0 setting with bare real warehouses, over 70% for top agents with scaffolding on Spider 2.0-Lite and over 95% for top agents on Spider 2.0 Snowflake. The distance between 21% and 95% is the setup you do before the agent runs a query.)

## Why does AI give a different number each time you ask?

Because nothing pins the definition it uses. Ask for activation today. Ask again tomorrow, or have someone else ask. You can get a very different number, because the tool used a different definition each time.

I see this with retention constantly. Companies ask for the number, they look at it, and they report it without checking. Then someone finally checks how that retention was calculated, and how it should have been calculated, and it turns out to be the wrong way entirely.

It was calculated the wrong way, it happened to produce good numbers, and that is where the mess starts.

So there are two things worth getting right.

1. What is the right way to set up analytics in the age of AI?
2. How do you make the agent smarter, so it does not mess up these simple things?

Let's get into it.

## How should you set up analytics for AI?

### Start with clean data.

If you are using a product analytics tool, you need a clean data structure underneath it. Clear events, clear properties, and a clean tracking plan.

That [tracking plan](playbook/creating-a-tracking-plan.md) then goes into your agent. You can paste it into Claude, load it as a skill, a saved set of instructions Claude can pull in when it needs them, or keep it wherever your agent can read it. It tells the agent what event fires when and what properties it carries. It becomes the source of truth for what actually happens in your product.

If you are connecting to your database instead, stop before you point anything at raw tables. Raw tables are your data exactly as it lands, before anyone has cleaned or organised it.

[Model your data](playbook/data-modelling.md) first, into a format clean enough and simple enough for an agent to understand. Connecting raw data is how you break this. The agent burns a lot more compute, which is processing time you pay for, and the mess in your data works against you.

### Then add a semantic layer.

A semantic layer is a written guide that sits between your data and the AI and tells it what everything means. Some people call it a knowledge base. Whether you use an analytics tool or a database, it does the same job. It tells the agent:

- what each table contains
- how the tables join
- a few sample metrics
- your business context
- the schemas of those tables or events

along with whatever else it needs to know where to focus.

This matters more than it sounds, because it changes how the whole setup fails.

Without a semantic layer, a wrong answer comes back looking exactly like a right one. A number, formatted properly, with an explanation attached to it. Nothing about it tells you to go and check, so it ends up in a board deck.

With one, the agent is picking from a fixed set of metrics and dimensions you already defined. Dimensions are the ways you slice a metric, like plan, country, or sign-up month. If a question does not match anything you defined, there is nothing to pick, so the agent fails with an error rather than a guess.

| | Without a semantic layer | With a semantic layer |
|---|---|---|
| What the agent picks from | Whatever it finds in your tables or events | A fixed set of metrics and dimensions you already defined |
| Same question, asked twice | Can use a different definition each time | Uses the calculation you pinned |
| A question that matches nothing you defined | A guess that looks exactly like a right answer | An error |

### Then the agent.

Whether you build your own, use Claude, or use an MCP, the sequence is the same:

Tracking plan or modelled data → semantic layer → query → answer

It looks at the tracking plan or your modelled data before it queries anything. Then the semantic layer, so it has full context on the data, on how to read it, and on which table to use when. Only then does it query and give you the answer.

(Figure: The order an agent should work in: first the tracking plan or modelled data, never raw tables; then the semantic layer, covering tables, joins, metric calculations and business context; then the query; finally the answer. If the question doesn't match a defined metric, the agent returns an error, not a confident guess.)

That is the simple version of how you should set this up. I am not going to go deeper into the technical side here. If you want it built for you, that is our [AI layer](https://www.joindatalyze.com/services/ai-layer) work: one warehouse, modelled tables and a semantic layer, connected to your AI tool or exposed over MCP.

## How do you make an AI analytics agent smarter?

Give it frameworks. Tell it that when someone asks for a root cause analysis, this is the format to follow. When someone asks why activation is low, this is the framework to work through. And so on for the questions you ask most often. "[A general framework for any product problem](playbook/product-problem-framework.md)" is a good one to start with.

If you want to use AI for analytics today and actually trust what comes back, that part is not optional.

So, in order:

- **Clean up your tracking plan.** Or model your data, if you query a database.
- **Write a semantic layer.** It explains your data to the agent.
- **Pin the exact calculation for each core metric.** In the semantic layer, so the definitions cannot move underneath you.
- **Add frameworks for the questions you ask most.** Root cause analysis, activation, and whatever else comes up weekly.
- **Only then start asking the agent for numbers.** Before this point it still answers, and a good share of the time it is wrong.

(Figure: Five steps before you trust AI with your numbers: clean up your tracking plan, or model your data if you query a database; write a semantic layer that explains your data to the agent; pin each core metric's calculation so the definition is the same every time; add frameworks for the questions you ask most; and only then ask for numbers.)
