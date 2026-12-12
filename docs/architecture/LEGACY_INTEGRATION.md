# 10 · Fleet card settlement with an on-premises utility

**Proposed interface only.** VoltStop currently simulates charging, persists visit state and visit events in PostgreSQL and streams WAL changes through Debezium and Redpanda. There is no fleet credential store, financial ledger, settlement outbox, ERP adapter, VPN, utility contract or real payment. The following design extends that event path without putting a Java SOAP call in the stop workflow.

![Proposed settlement boundary](diagrams/09-erp.png)

## From charging completion to a receipt

1. A future fleet identity service authenticates the driver, validates card entitlement, site, expiry and spending ceiling against utility policy and issues a scoped opaque authorization reference. Reject unknown or expired cards. Never send raw card data to clients, Kafka, the model or logs. A driver may finish an already authorized session during an outage. Decline new fleet credit if authorization cannot be established under an agreed offline limit.
2. Core locks the visit at completion and derives energy and integer paise from the final meter and locked tariff. In **one SQL transaction** freeze the charge, insert a unique bill per session and revision, mark settlement pending and insert an immutable outbox row. A rollback emits nothing. Repeating completion returns the existing bill. Handle corrections as separately approved compensating entries referencing the original.
3. Publish inserts from the outbox through the PostgreSQL publication and Debezium into a restricted Kafka topic. Route by bill ID to maintain order. Validate the event version, allowed site, authorization reference, UTC timestamp, nonnegative integer units and currency. Retain the outbox until delivery and reconciliation are durable. Monitor WAL space separately from topic lag.
4. A private adapter consumes at least once. Commit its Kafka offset only after inserting a durable inbox row unique on event ID and settlement key, or durably quarantining invalid data. A duplicate key with a different canonical payload digest is an incident. Claim work with a time-limited lease. On worker loss treat a dispatched attempt as uncertain before any resend.
5. Map the opaque fleet authorization and site through an approved server-side lookup, convert Wh to decimal kWh and paise to decimal INR without floats. Serialize with generated bindings from a pinned WSDL and local XSD. Validate outbound requests and inbound envelopes, SOAP faults and receipts. Require matching key, amount and currency plus a positive business status. An HTTP 200 alone cannot settle a bill.
6. Save the unique external reference and a receipt event atomically in the adapter ledger and acknowledgement outbox. Relay by CDC to a scoped acknowledgement topic. Core deduplicates the receipt, matches bill revision and amount and advances pending to settled transactionally. A lost acknowledgement can be replayed without resubmitting the bill.

## Illustrative contract

All identifiers, namespaces, values and operations are fictional. The JSON below is the inner business event after CDC envelope extraction. The stable settlement key identifies the business operation across attempts. The event ID identifies this publication.

```json
{
  "type": "fleet.settlement.requested.v1",
  "eventId": "example-event-17",
  "settlementKey": "example-bill-17-v1",
  "billId": "example-bill-17",
  "revision": 1,
  "fleetAuthorizationRef": "example-fleet-approval",
  "siteRef": "example-site",
  "completedUtc": "2026-12-12T09:00:00Z",
  "energyWh": 36000,
  "amountPaise": 72000,
  "currency": "INR"
}
```

```xml
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"
            xmlns:u="urn:example:utility:settlement:v1">
  <s:Body>
    <u:SubmitSettlement>
      <u:RequestId>example-bill-17-v1</u:RequestId>
      <u:Bill>example-bill-17</u:Bill>
      <u:FleetAccount>example-mapped-account</u:FleetAccount>
      <u:Station>example-mapped-site</u:Station>
      <u:CompletedUtc>2026-12-12T09:00:00Z</u:CompletedUtc>
      <u:EnergyKWh>36.000</u:EnergyKWh>
      <u:Amount currency="INR">720.00</u:Amount>
    </u:SubmitSettlement>
  </s:Body>
</s:Envelope>
```

Example verified business response after XML validation and normalization:

```json
{"settlementKey":"example-bill-17-v1","status":"ACCEPTED","receipt":"example-receipt-88","amountPaise":72000,"currency":"INR"}
```

## Trust boundary

Run the adapter in a private subnet with a dedicated role limited to its topics, inbox and certificate secret. Route only the designated utility gateway and port over redundant site-to-site IPsec tunnels. No inbound public ERP access. Enforce certificate chain and hostname verification, rotating mutual TLS identities and least-privilege settlement and inquiry operations. If older Java cannot negotiate approved TLS, terminate mTLS at a utility-managed gateway and require an independently secured, isolated final hop approved by the utility. Block delivery if no approved path exists.

Pin destination, SOAP action, namespaces and schema versions. Reject external entities, DTDs, remote imports and redirects. Bound XML size, depth and parse time. Never concatenate user values into XML. Audit event ID, key, digest, attempt, UTC times, status class, operator and receipt reference in a restricted append-only journal. Redact raw envelopes, authorization material and account mappings from logs. Encrypt retained records and agree retention and access review with the utility.

## Outage walkthrough

![Missing receipt and recovery](diagrams/10-recovery.png)

**Ask the judge what happens if Java commits and the VPN drops before the reply.** The driver can leave with settlement pending. A timeout proves only that the receipt is missing.

| Observation | Adapter decision |
|---|---|
| Known pre-dispatch connection failure or explicit retryable rejection | Example policy: 2 s connect, 8 s response, max four total attempts. Back off 2, 8 and 32 seconds with jitter. Respect longer retry guidance. |
| Timeout, ambiguous server error or restart during submission | Mark UNKNOWN. Inquire by settlement key. Accept only an exact receipt. Retry the same key only with definitive absence and guaranteed ERP deduplication. Without those guarantees freeze for manual inquiry. |
| Duplicate or late receipt | Compare key, amount, currency and external reference. Collapse matches. Quarantine differences. |
| Malformed schema, invalid authorization or business rejection | No blind retries. Record a sanitized reason and restricted dead-letter reference. On certificate failure suspend the channel and alert security. |
| Persistent outage | Open circuit after five consecutive transport failures. Hold the inbox, probe read-only after 60 seconds and resume gradually on recovery. Cap concurrency and retry budget. Send exhausted items to a durable DLQ with age alerts. |

Planning, reservations, existing authorized charging and dining remain available while settlements queue. Surface pending status and outstanding exposure. Stop extending credit before exceeding risk or durable storage limits. Monitor pending count, oldest bill, breaker state, rejection rate and unmatched receipts. Do not discard unpaid bills to clear the queue.

After recovery and daily, compare the utility statement with Core bills and adapter receipts by key, site, business date and currency. Check individual amounts plus counts and totals. Backfill verified missing acknowledgements, investigate unmatched charges, require dual approval for corrected replay and record before/after evidence. Rehearse duplicate delivery, invalid certificate, wrong amount, VPN outage and lost reply against an approved sandbox before any production use. ERP idempotency, inquiry support, schemas and settlement cutoffs remain contract dependencies.
