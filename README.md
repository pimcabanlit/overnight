# Overnight

Morning review of what AI coding agents did overnight. Netlify Unwrapped hackathon, Week 2.

## Claude Code setup

This repo ships Netlify's Claude Code setup: `.claude/settings.json` enables Netlify's official plugin (`netlify-skills@netlify-context-and-tools`), `.mcp.json` adds Netlify's hosted MCP server, and `CLAUDE.md` tells Claude which Netlify skill or tool to use for each job.

First run on each machine:

1. Install the Netlify CLI (`npm install -g netlify-cli`, Node 22.13 or later; Netlify recommends Node 24) and run `netlify login` in your own terminal.
2. Open Claude Code in this repo. Accept the prompt to install the Netlify marketplace and plugin, and approve the `netlify` project MCP server if asked.
3. Run `/mcp`, pick `netlify`, and finish the browser sign-in. Run `/plugin` to confirm `netlify-skills` is enabled.
4. Link the folder: `netlify link` for an existing Netlify project, or `netlify init --skip-agent-setup` for a new one. Plain `netlify init` copies the skills into `.claude/skills/` again and duplicates the plugin.

## Claude Code Projects and other cloud sessions

Cloud sessions don't install plugins from this repo or sign in to `.mcp.json` servers, so they get Netlify through the claude.ai Netlify connector instead:

1. Connect Netlify once at https://claude.ai/customize/connectors.
2. Add this repo to the Claude project under its settings, then start a new thread so it clones the repo and loads `CLAUDE.md`.
3. The connector's `get-netlify-coding-context` tool serves the same content as the 16 Netlify skills; `CLAUDE.md` tells Claude how to use it.
