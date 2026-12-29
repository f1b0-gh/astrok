---
okf_version: '0.3'
title: Astrok
description:
  Write your docs once in Markdown. Publish a website for people and exact sources for AI agents.
---

# Astrok

**Write your docs once, in Markdown. Astrok publishes them as a website for people and as clean,
linkable sources for AI agents.**

Keep one folder of Markdown. Astro turns it into readable pages, while Astrok publishes the original
files, stable IDs and metadata for assistants to find and cite. Add Solid 2 components wherever a
page needs interaction.

## What you're looking at

This site is built with Astrok. Its reading pages come from the Markdown in
[the example's knowledge folder](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3/examples/workspace/knowledge).
Use **View Markdown** and **Agent manifest** below to compare a page with its published source. The
interactive demos show what you can add to those pages.

In the editor, type a heading and open the outline. Select the heading to jump back to its source.
The
[application guide](https://github.com/f1b0-gh/astrok/blob/main/knowledge/getting-started.md#add-help-to-an-interactive-application)
explains how to reuse an article as in-app help and check an example before displaying its result.

- [Workspace guide](guide.md) — Shared controls, local state and optional data requests.
- [For AI agents](agents.md) — A ready-to-use prompt and links to exact sources.

## Try Astrok locally

Use Node 26. Update the tagged lockfile before installing to get the fixes for DOM traversal and CSS
selector parsing.

```sh
git clone --branch v0.2.0-beta.3 https://github.com/f1b0-gh/astrok.git
cd astrok
npm pkg set overrides.svgo.css-select=7.0.0
npm update domutils postcss-selector-parser --package-lock-only --ignore-scripts
npm ci
npm run dev
```

Open `http://127.0.0.1:4341/workspace/` for the interactive example. The pages and source downloads
remain readable without JavaScript.

To add Astrok to an existing Astro project, follow the
[installation instructions](https://github.com/f1b0-gh/astrok/blob/main/knowledge/getting-started.md#use-it-in-your-astro-project).
The integration uses `@astrokjs/astro` and `@astrokjs/okf`, both published as `0.2.0-beta.3` on npm.
The guide includes the configuration and page route needed to use them.
