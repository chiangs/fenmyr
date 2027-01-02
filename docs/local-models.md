<!-- Written by tools/local-models-doc.ts from what the trial of local models found. Change tools/local-trial/page.ts, not this file. -->

# Models on your own computer

Myra can do some of her work with a model that runs on your computer, through [Ollama](https://ollama.com), and what the model is sent stays there. She can rewrite words in a doc this way. She can't change a board with one yet. For anything else she needs Claude Code.

## Which model to use

| What for | Model | Graphics memory it takes | Graphics card |
| --- | --- | --- | --- |
| Rewriting words in a doc | `gemma4:e4b` | 5.5 GB | 12 GB |
| Small changes to a board (not in the app yet) | `qwen3.8:27b` | 19.3 GB | 24 GB |

1. Install Ollama and get the model in a terminal, such as `ollama pull gemma4:e4b`.
2. Check that Settings → Myra → Local models finds the server.
3. Choose the model in the menu in Myra's chat.

Other models work too. One that is smaller than the one recommended is marked **Below the recommended size** in the menu: it can be used, and gets more wrong.

Take what a local model gives you as a first draft to read and put right. The trial below checked that facts are kept and that only the cards you asked about change. It didn't settle how well the words read.

## How each model did

Each model was asked for 34 changes to made-up boards and for 6 rewrites, five times each. A change is right when it does what was asked and touches nothing else. A rewrite is right when every name and number is still there. To be recommended, a model has to get 85% of the changes right, or 95% of the rewrites.

| Model | Graphics memory | Changes right | Time for one | Rewrites right | Time for one |
| --- | --- | --- | --- | --- | --- |
| `muse-glimmer-1.5:30b` | 20.2 GB | 100% | 2.3 s | 100% | 1.9 s |
| `qwen3.8:27b` | 19.3 GB | 96% | 2.0 s | 100% | 0.8 s |
| `gemma4:12b` | 9.9 GB | 79% | 1.1 s | 100% | 0.5 s |
| `gemma4:26b` | 20.2 GB | 76% | 0.8 s | 100% | 0.4 s |
| `ministral-3:14b` | 12.4 GB | 72% | 2.0 s | 97% | 0.8 s |
| `ministral-3:8b` | 9.0 GB | 65% | 1.2 s | 100% | 0.6 s |
| `gemma4:e4b` | 5.5 GB | 55% | 0.4 s | 100% | 0.2 s |
| `ministral-3:3b` | 5.6 GB | 53% | 0.6 s | 77% | 0.3 s |
| `granite4.2:8b` | 8.5 GB | 41% | 0.9 s | 100% | 0.6 s |
| `granite4.2:3b` | 4.1 GB | 18% | 0.5 s | 47% | 0.6 s |

The times are the middle ones, once the model is loaded. Loading takes from a few seconds to half a minute, and longer from a slow disk.

## A bigger window, or thinking first

| Changes right | 8,000 tokens | 16,000 | 32,000 | 16,000, thinking first |
| --- | --- | --- | --- | --- |
| `qwen3.8:27b` | 95% | 96% | 96% | 98%, in 5.3 s |
| `gemma4:12b` | 81% | 79% | 79% | 56%, in 18.8 s |
| `gemma4:e4b` | 52% | 55% | 55% | 83%, in 2.1 s |

A bigger window lets a model see more of a big board at once. It didn't make these answers better. Thinking first takes longer. It helped the smallest of these most, though not enough, and `gemma4:12b`, which was tried that way once and not five times, often ran out of room before it answered. So Fenmyr runs models with 8,000 or 16,000 tokens, by their size, and without thinking.

## How it was tried

- On 1 January 2027, with Ollama 0.40.26 as it comes, on an NVIDIA GeForce RTX 4090. An ordinary graphics card is taken to be three times as slow.
- All of the models are in 4 bits, which is what Ollama gives you unless you ask for another.
- What the models are told was improved while they were being tried, so the figures may be a little kind to them. To see how kind, 12 of the 34 changes were written later by somebody who hadn't read it.
- A Mac with Apple silicon wasn't tried. Its memory is shared, so a model needs about as much of it free as the table says.
- The tasks, every rule and the figures are in the repo, under `tools/local-trial/`.
