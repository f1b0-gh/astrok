---
type: Finding
title: The withdrawn publisher
---

# The withdrawn publisher

## Storage access

The broker refused A’s direct retry. A queued job still had permission to write the daily report.

## Job permission

At 09:02 the broker withdrew grant g7. At 09:03:11 job j4 still held storage access through grant
g8.

## Write result

A dispatch alone cannot establish that the report changed. The outcome remains unknown.

## Dispatch

At 09:04 job j4 dispatched operation op17 to update the daily report.

## Publication

At 09:04 the deadline for B to publish the daily report is still ahead.

## About this exercise

This synthetic lab review uses UTC on 18 December 2026. No live system was queried.
