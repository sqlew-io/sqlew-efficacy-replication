# sqlew Efficacy Study — Replication Kit

A Docker-based replication kit for the sqlew efficacy study. This repository provides pre-configured environments to reproduce the three experimental conditions: **sqlew**, **vanilla**, and **vanilla-to-sqlew**.

Each condition runs an identical coding task (a TypeScript workflow approval system across 12+ turns) using Claude Code, differing only in whether sqlew (a context management tool) is enabled.

## Prerequisites

- [Docker](https://www.docker.com/) and Docker Compose
- An Anthropic API credentials file at `~/.claude/.credentials.json`
- An SSH client

## Quick Start

```bash
# Build all three environments
docker compose build

# Start containers in the background
docker compose up -d
```

## Accessing Each Environment

| Condition | Port | sqlew | SSH Command |
|---|---|---|---|
| sqlew | 20022 | Enabled | `ssh -p 20022 claude@localhost` |
| vanilla | 30022 | Disabled | `ssh -p 30022 claude@localhost` |
| vanilla-to-sqlew | 40022 | Enabled | `ssh -p 40022 claude@localhost` |

- **User**: `claude`
- **Password**: `claude`
- **Working directory**: `/workspace`

Once connected, start Claude Code:

```bash
cd /workspace
claude
```

Then follow the prompts in [`sqlew_efficacy_prompt.md`](sqlew_efficacy_prompt.md) sequentially from Turn 1.

## Experimental Conditions

| Condition | Description |
|---|---|
| **sqlew** | sqlew plugin enabled from Turn 1. Decisions and constraints are recorded and referenced throughout the session. |
| **vanilla** | Standard Claude Code without sqlew. No external context management. |
| **vanilla-to-sqlew** | Begins as vanilla. sqlew is introduced mid-experiment to observe the effect of late adoption. |

## Prompts and Methodology

| File | Description |
|---|---|
| [`sqlew_efficacy_prompt.md`](sqlew_efficacy_prompt.md) | All prompts for Turn 1 through Turn 12.6. Feed each turn's prompt to Claude Code sequentially. |
| [`cot-analysis-methodology.md`](cot-analysis-methodology.md) | 7-axis Chain-of-Thought qualitative analysis methodology for evaluating session logs. |

## Session Logs

Session logs are persisted to `session-log-*/` directories on the host via Docker volume mounts. After running experiments, these directories contain JSONL files that can be analyzed using the methodology above.

```
session-log-sqlew/          # Logs from the sqlew condition
session-log-vanilla/        # Logs from the vanilla condition
session-log-vanilla-to-sqlew/  # Logs from the vanilla-to-sqlew condition
```

## Project Structure

```
.
├── Dockerfile                  # Shared image (Node 22, Claude Code, SSH, DuckDB)
├── docker-compose.yml          # 3 services with different INSTALL_SQLEW args
├── sqlew_efficacy_prompt.md    # Experiment prompts (Turn 1–12.6)
├── cot-analysis-methodology.md # CoT analysis methodology (7 axes)
├── efficacy-test-sqlew/        # Workspace for sqlew condition
│   ├── CLAUDE.md
│   ├── .mcp.json
│   ├── .sqlew/
│   └── .claude/                # Skills, hooks, commands (incl. sqlew plugins)
├── efficacy-test-vanilla/      # Workspace for vanilla condition
│   ├── CLAUDE.md
│   └── .claude/                # Session analyzer skill only
├── efficacy-test-vanilla-to-sqlew/  # Workspace for vanilla-to-sqlew condition
│   ├── CLAUDE.md
│   ├── .mcp.json
│   ├── .sqlew/
│   └── .claude/                # Skills, hooks, commands (incl. sqlew plugins)
├── session-log-sqlew/          # Mounted session logs
├── session-log-vanilla/
└── session-log-vanilla-to-sqlew/
```

## License

This repository is provided for research replication purposes.
