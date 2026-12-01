# P6.0 Pi Agent Spike

Minimal proof that Pi (`@earendil-works/pi-coding-agent`) can run inside an
Electron `utilityProcess` with:

- Ollama via its OpenAI-compatible endpoint
- built-in tools disabled (`noTools: 'builtin'`)
- one custom tool (`echo_probe`)
- streaming events and persistent sessions in an app-owned directory

## Run

```bash
# Plain Node first (faster feedback, Node >= 22.19)
PI_SPIKE_MODEL='fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b' \
  pnpm --filter desktop spike:pi:node

# Electron utilityProcess
PI_SPIKE_MODEL='fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b' \
  pnpm --filter desktop spike:pi
```

`PI_SPIKE_MODEL` must name a model present in Ollama. The default matches the
model installed on this machine.

## What to look for

- `step=runtime` lists the Ollama model
- `step=session-created` with a system prompt that does not include bash/read
- `step=tool-start` / `step=tool-execute` / `step=tool-end` for `echo_probe`
- streamed assistant text
- `step=final` with the tool result
- `step=reopen` with a persisted session

Artifacts live under `.tmp/agent-<timestamp>/` (gitignored).

See [RESULTS.md](RESULTS.md) for the verified results, timings, memory, package
size, and go/no-go decision.
