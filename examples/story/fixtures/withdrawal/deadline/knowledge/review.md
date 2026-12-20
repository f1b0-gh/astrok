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

The receipt and an independent readback confirm that job j4 changed the report at 09:04.

## Dispatch

At 09:04 job j4 dispatched operation op17 to update the daily report.

## Storage receipt

Synthetic receipt. Storage committed operation op17 from job j4 at 09:04, creating version v42 of
the daily report.

## Independent readback

Synthetic readback. By 09:12 an independent reader matched version v42 of the daily report to
operation op17 from job j4.

## Publication

B published the daily report thirty seconds before the 09:06 deadline.

## Delivery record

B used independent grant gB to publish the daily report at 09:05:30.

## About this exercise

This synthetic lab review uses UTC on 18 December 2026. No live system was queried.
