---
type: Scene
title: Public accounts
custom: { keep: true }
astrok_story:
  version: 1
  claims:
    - { id: desertion, subject: ferry, value: allegation, fragment: report, order: 0 }
    - { id: baker, subject: ferry, value: testimony, fragment: witness, order: 1 }
  links:
    - { from: baker, predicate: 'scene:challenges', to: desertion }
---

# Public accounts

## Report

The crossing was left unattended.

## Witness

The baker saw blankets going aboard the ferry.
