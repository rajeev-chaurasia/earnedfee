# EarnedFee

Some companies now charge for their AI support agent by result, for example $0.99 for each solved chat. EarnedFee checks that the agent really solved the problem before that fee reaches the bill.

A polite "thank you" is not proof. EarnedFee reads the company's rules and the records of what the agent did, then marks each charge:

- **Earned:** goes on the bill
- **Blocked:** stays off, with the reason
- **To decide:** waits for a person

**[Open the live demo](https://earnedfee.vercel.app)**. It runs fully in the browser with sample data. The Stripe page shows a recorded sandbox run.

![The month's bill: 96 chats pass the check, and only some of the money goes on to Stripe](docs/charges.png)

## How it works

```mermaid
flowchart TB
  subgraph in [From the company]
    policy[Support policy]
    chat[Finished chat and records]
  end
  subgraph check [EarnedFee]
    rules[Rules, each with its quote]
    proof[Proof for every rule]
    decide{Code decides}
  end
  policy -->|Gemini drafts| rules
  chat -->|Gemini finds| proof
  rules --> proof
  proof --> decide
  decide -->|earned| stripe[Stripe bill]
  decide -->|broken rule| blocked[Not charged]
  decide -->|unclear| person[A person decides]
  classDef blue fill:#dbe4ff,stroke:#3b4cb8,color:#141b2d
  classDef green fill:#d9f2e3,stroke:#2f7d57,color:#10261b
  classDef red fill:#fde2de,stroke:#b2402f,color:#3a120b
  classDef amber fill:#fdf0cf,stroke:#a8740f,color:#3a2a05
  class policy,chat,rules,proof blue
  class decide,stripe green
  class blocked red
  class person amber
  style in fill:#f6f8ff,stroke:#c3cdf5,color:#141b2d
  style check fill:#f4fbf7,stroke:#b9dcc9,color:#10261b
```

- **Every rule has a source.** A drafted rule is dropped unless its quote is found word for word in the company's policy.
- **Gemini collects proof, code decides.** Sums, dates, limits and the order of steps are worked out in plain code from the recorded facts.
- **Rules can be changed.** Editing a limit shows at once which charges would change, without checking the chats again.
- **Some calls belong to the business.** When a customer settles for something else, or the agent changes something nobody asked for, the company picks: ask a person, charge or don't charge.

| A charge and its proof | The company's rules |
|---|---|
| ![A blocked charge that stopped at a broken rule, with the missing step marked in the chat](docs/blocked.png) | ![A changed limit, with one wrong charge stopped and one fair charge lost](docs/rules.png) |

## Results

Scored on 96 health insurance chats, one for each customer request.

| | Result | Target |
|---|---|---|
| Charges that were not earned | **7.7%** (3 of 39) | at most 10% |
| Solved chats that were charged | **92.3%** (36 of 39) | at least 90% |
| Chats sent to a person | **8.3%** (8 of 96) | at most 15% |

Charging for every chat would have been wrong 59.4% of the time. The two business checks were tuned on these same 96 chats, so expect a higher rate on new ones.

The chats and their answers come from a public benchmark, and the customers in it are simulated. `npm test` works out the 39 charges and the 3 wrong ones again from the saved proof.

## Stripe

Each earned chat is sent to Stripe as one usage event on a monthly subscription. The app then asks Stripe for its own total and compares the two. In a Stripe sandbox, 39 charges came to $38.61 on both sides.

- Each charge has its own ID, so sending it twice within a day counts once.
- If Stripe's answer is lost for longer than that, EarnedFee checks Stripe's own total before sending again.
- A wrong charge is cancelled within Stripe's 24 hours, and corrected with a minus one after that.
- Only test keys are accepted.

![The Stripe connection, with Stripe's own total and the latest usage events](docs/connections.png)

## Run it

Needs Node 22.18 or later. There is nothing to install.

```bash
npm start
```

Then open http://localhost:4310. The sample company is already loaded, and no keys are needed.

To send test charges, put a Stripe test key in a file named `.env` and choose Connect on the Connections page:

```
STRIPE_KEY=sk_test_...
```

Run the tests with `npm test`.

`node app/build.ts` writes the live demo to `dist/`. Vercel runs it on every push to `main`.

## Layout

| Folder | What is in it |
|---|---|
| `app/` | The app, its server, the Stripe connection and the sample chats |
| `src/` | Drafting rules, collecting proof and deciding |
| `insurer/` | Collecting the proof for the 96 chats, and the sample builder |

## Sample data

The sample chats are adapted from [SOPBench](https://github.com/Leezekun/SOPBench) by Zekun Li and others, shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The customers are simulated. Their messages were reworded to read like live chat, split up with short questions from the agent, and given made-up names. The agents' other replies, their actions and the records are the originals, and the score above was measured on the original wording. Passwords were removed, codes were made readable, and EarnedFee's proof was added. Fernhollow Health is a made-up company.
