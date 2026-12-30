# Email logs and delivery tracking

Admin → Settings & Logs → **Email logs** lists the emails ally-be sends through SES and what happened
to each: sent, delayed, delivered, bounced, rejected, not sent, or marked as spam. Code:
`src/email-log/`; gate: `FeatureToggleKey.EMAIL_LOGS`, platform-wide admins only.

## How it works

1. `SESService.sendEmail` is the one place emails leave from. After each attempt it hands the result to
   the recorder (`src/aws/type/email-send-recorder.ts`), which writes one `email_logs` row per
   recipient. Recording never delays or fails a send.
2. With `SES_CONFIGURATION_SET` set, SES publishes what happens next to SNS → SQS.
   `EmailEventConsumer` reads `SQS_EMAIL_EVENTS_QUEUE_URL`, updates the row and adds a line to its
   history (`email_log_events`).

A status only moves forward, so late or repeated events are harmless. If the configuration set is
missing or paused, the email is sent without tracking rather than not sent.

"Delivered" means the recipient's mail server accepted it. It can still be in spam or quarantine; SES
cannot see that.

## What is stored

- **Never the body**: it can hold sign-in codes, links and passwords.
- Senders that pass `maskRecipientsInLog` are stored as `***@domain`, with no subject.
- Rows are deleted after 90 days.
- Only emails sent after this was deployed appear; nothing is backfilled.

## Connecting delivery updates (once per environment)

Until this is done the screen works, but emails stay at "Sent" and it says so. Use one configuration
set, topic and queue per environment, or environments will read each other's events.

`$SES_REGION` is the region ally-be sends email from and `$SQS_REGION` is its `AWS_REGION`; they can
differ, and SNS delivers across regions.

```bash
# 1. Queue, with a dead-letter queue
aws sqs create-queue --region $SQS_REGION --queue-name $ENV-email-events-dlq
aws sqs create-queue --region $SQS_REGION --queue-name $ENV-email-events --attributes \
  '{"VisibilityTimeout":"60","RedrivePolicy":"{\"deadLetterTargetArn\":\"<dlq-arn>\",\"maxReceiveCount\":\"5\"}"}'

# 2. Topic, and the queue subscribed to it
aws sns create-topic --region $SES_REGION --name $ENV-email-events
aws sns subscribe --region $SES_REGION --topic-arn <topic-arn> --protocol sqs \
  --notification-endpoint <queue-arn>

# 3. Configuration set publishing to the topic
aws sesv2 create-configuration-set --region $SES_REGION --configuration-set-name $ENV-email
aws sesv2 create-configuration-set-event-destination --region $SES_REGION \
  --configuration-set-name $ENV-email --event-destination-name delivery \
  --event-destination 'Enabled=true,MatchingEventTypes=DELIVERY,DELIVERY_DELAY,BOUNCE,COMPLAINT,REJECT,SnsDestination={TopicArn=<topic-arn>}'
```

The queue's access policy must let the topic write to it:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "sns.amazonaws.com" },
      "Action": "sqs:SendMessage",
      "Resource": "<queue-arn>",
      "Condition": { "ArnEquals": { "aws:SourceArn": "<topic-arn>" } }
    }
  ]
}
```

ally-be's AWS identities need `ses:SendEmail` on the configuration set as well as on the sending
identity (the SES credentials), and `sqs:ReceiveMessage` and `sqs:DeleteMessage` on the queue (the
main AWS credentials).

Then set both variables and restart ally-be:

```bash
SES_CONFIGURATION_SET=<configuration set name>
SQS_EMAIL_EVENTS_QUEUE_URL=<queue url>
```

**Check it:** send yourself a sign-in code; it should turn "Delivered" within about a minute. Then
send to `bounce@simulator.amazonses.com`, which should turn "Bounced".

If emails stay at "Sent", look for "configuration set" warnings in the ally-be log, then at the
dead-letter queue.
