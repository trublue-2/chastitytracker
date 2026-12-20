# Webhooks (self-hosted)

The tracker can send every notification as a JSON `POST` to a URL, for example a
[Home Assistant webhook trigger](https://www.home-assistant.io/docs/automation/trigger/#webhook-trigger).
A webhook is an extra notification path alongside mail, push and Telegram. It is meant for
automations, not people. For deadlines it never counts as "the person was reached": deadline
notifications still go out over mail, push or Telegram as before.

Webhooks are **for self-hosted instances only**. Instances hosted by the portal never send them.

## Configuration (`.env`)

```
# Instance-wide: every notification to every user of this instance.
WEBHOOK_URL=http://homeassistant.local:8123/api/webhook/<your-id>
WEBHOOK_LEVEL=important             # all | important (default) | off

# Personal webhooks: each user can set their own URL under Settings → Webhook.
WEBHOOK_ALLOW_USER_URLS=true        # default off
WEBHOOK_ALLOW_PRIVATE_URLS=true     # let personal URLs point into your own network (default off)

# Optional: signs every request (instance-wide and personal).
WEBHOOK_SECRET=<random string>
```

- `WEBHOOK_URL` comes from the operator, so it may point anywhere, including your LAN.
- A personal URL is entered by a user in the app. By default it must point to a public address:
  no loopback, no private network, no single-label host names. On a home server with Home Assistant
  on the LAN, also set `WEBHOOK_ALLOW_PRIVATE_URLS=true`. Only do that if you trust every user of the
  instance, because they can then make the server send requests into your network.
- Every user picks a level for their own URL: all notifications, important ones only (default), or
  none. Settings → Webhook also has a "Send test" button.

## Request

`POST`, `Content-Type: application/json`:

```json
{
  "event": "inspection_requested",
  "category": "inspection",
  "priority": "deadline",
  "user": "sub1",
  "title": "Inspection requested",
  "body": "Code 48213, deadline 1 h",
  "url": "https://your-instance/dashboard/new/pruefung?code=48213",
  "sentAt": "2026-12-09T10:00:00.000Z"
}
```

| Field | Meaning |
|---|---|
| `event` | Stable event name to trigger on (list below). |
| `category` | `inspection`, `lock`, `orgasm`, `offense`, `penalty`, `task`, `weight`, `entry`, `system`. |
| `priority` | `deadline`, `important` or `info`. `WEBHOOK_LEVEL=important` sends the first two. |
| `user` | The account the notification is for. The instance-wide URL gets one request per recipient, so a notification to two keyholders arrives twice, once for each. |
| `title`, `body` | The same text as on the other channels, in the recipient's language. |
| `url` | Link into the app, or `null`. |
| `sentAt` | Time of sending, UTC. |

No photos or other data are included. Notifications that only appear in the in-app inbox (for
example a newly detected offense) are not sent by mail, push or Telegram, and not by webhook either.

Delivery is best effort: 5 s timeout, no retries, and redirects are not followed. Any answer outside
2xx counts as a failure and is only logged.

### Signature

With `WEBHOOK_SECRET` set, every request carries two headers:

```
X-Webhook-Timestamp: 1796810400
X-Webhook-Signature: sha256=<hex>
```

`<hex>` is HMAC-SHA256 with the secret over `<timestamp>.<raw body>`. Check it and reject old
timestamps (for example older than 5 minutes) to stop replays. Home Assistant webhook triggers also
work without a signature; there, the secret is the webhook ID in the URL.

## Events

Event names are stable and are never renamed. New ones may be added.

| Event | When |
|---|---|
| `inspection_requested` | An inspection with a deadline was requested. |
| `inspection_reminder` | Reminder of an open inspection. |
| `inspection_extended` | The deadline of an inspection was extended. |
| `inspection_confirmed`, `inspection_rejected` | The inspection photo was accepted or rejected. |
| `inspection_withdrawn` | The inspection was withdrawn. |
| `inspection_auto_removed` | A missed inspection was booked automatically. |
| `inspection_joker_used` | The wearer used a deadline joker (to keyholders). |
| `lock_requested`, `lock_request_changed`, `lock_request_withdrawn` | Lock request. |
| `lock_period_set`, `lock_period_changed`, `lock_period_withdrawn` | Lock period. |
| `lock_released` | Released early. |
| `lockbox_code_same`, `lockbox_code_uncertain` | Key-box code checks (to keyholders). |
| `health_hold_started`, `health_hold_ended` | Health hold. |
| `orgasm_instruction`, `orgasm_opportunity`, `orgasm_withdrawn` | Orgasm directive. |
| `task_assigned`, `task_changed`, `task_withdrawn` | Task. |
| `task_awaiting_proof`, `task_proof_reminder`, `task_proof_late` | Task proof due or late. |
| `task_proof_accepted`, `task_proof_rejected`, `task_review` | Task proof reviewed or waiting for review. |
| `task_done`, `task_failed` | Task result. |
| `offense_statement` | The wearer commented on an offense (to keyholders). |
| `penalty_assigned`, `penalty_task_assigned`, `penalty_reported_done` | Penalties. |
| `weight_reminder` | Weighing window reminder. |
| `weight_target_reached`, `weight_target_lost` | Weight target (to keyholders). |
| `weight_release_set`, `weight_release_withdrawn`, `weight_release_opened` | Weight release. |
| `entry_lock`, `entry_unlock`, `entry_inspection`, `entry_orgasm`, `entry_wear_begin`, `entry_wear_end` | A wearer recorded an entry (to keyholders). |
| `test` | "Send test" in the settings. |

Example Home Assistant automation that only reacts to new inspections:

```yaml
trigger:
  - platform: webhook
    webhook_id: <your-id>
    local_only: true
condition:
  - condition: template
    value_template: "{{ trigger.json.event == 'inspection_requested' }}"
action:
  - service: notify.mobile_app_phone
    data:
      title: "{{ trigger.json.title }}"
      message: "{{ trigger.json.body }}"
```
