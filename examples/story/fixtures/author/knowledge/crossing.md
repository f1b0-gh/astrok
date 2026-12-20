---
type: Scene
title: Public accounts
x-example-review: { keep: true }
x-astrok-story:
  version: 1
  claims:
    - { id: desertion, subject: ferry, value: allegation, fragment: report, order: 0 }
    - id: baker
      subject: ferry
      value: testimony
      fragment: witness
      order: 1
      links:
        - { predicate: 'scene:challenges', to: desertion }
---

# Public accounts

## Report

The crossing was left unattended.

## Witness

The baker disputes the [report](#report). She saw blankets going aboard the ferry.
