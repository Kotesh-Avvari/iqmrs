# Quality controls and release checklist

**Scope**  IQMRS 2.3 is an automotive assembly training prototype. The footer identifies selected ISO 9001:2015 and IATF 16949:2016 controls it supports. No certification, organization-wide conformity or regulated release authority is claimed. The plant Quality lead must identify applicable customer requirements, current amendments, sanctioned interpretations and statutory obligations.

The table maps features to candidate requirements. It is a design review aid. Review the current licensed standards and the plant's approved procedures before accepting a control.

| Reference | Implemented control | Evidence and remaining work |
| --- | --- | --- |
| ISO 9001:2015 clauses 7.5.2–7.5.3, 8.5.6 • IATF 16949:2016 clause 8.5.6.1 | Admin-only review, mandatory reason, revision number, server time, account, field comparisons, complete plan and previous digest. Stale proposals and changes to affected open checks are refused. | **Line setup → Revision history** and exported JSON. Establish independent change authorization, risk review, effective dates, training acknowledgement and customer approval where needed. One administrator can publish today. |
| ISO 9001 clause 8.5.2 • IATF clause 8.5.2.1 | Stable parameter IDs, linked reading IDs, exact configuration trace and a frozen incident tree. Archived checks retain their history. | Compare an incident export, its originating sample and the referenced revision. Add verified lot, serial, tool, shift and product genealogy. Legacy assignments are reconstructions. |
| ISO 9001 clauses 7.1.5, 9.1.1 • IATF clauses 7.1.5.1.1, 8.5.1.1, 9.1.1.1 | Units, explicit measurement limits, rejection-rate rules and per-parameter charts. Records distinguish PLC counts and measurement batches. | Review the [boundary example](configuration.md) and [compute checks](cuda.md). Validate instruments, measurement system analysis, baseline stability, independence, sample size, reaction plan and each part-specific control plan. |
| ISO 9001 clauses 8.7, 10.2 • IATF clause 10.2.3 | Alert, escalation, containment record, guided investigation, supporting evidence, corrective action, failed-trial reopening, follow-up, Quality review and lessons. | Case history, 8D print view and closure export. Qualify effectiveness criteria, owner independence, horizontal deployment and updates to PFMEA and control plans. Physical segregation, disposition and releases remain plant responsibilities. |
| ISO 9001 clause 7.5.3 • IATF clause 7.5.3.2.1 | The application only appends protected evidence. Configuration digest checks and retained older versions support review. | Establish retention periods, restricted database administration, off-host immutable archives, independent digest anchoring, backup restoration and authorized disposal. A downloaded copy is uncontrolled unless the document procedure covers it. |
| ISO 9001 clauses 5.3, 7.2, 7.5.3 | Role checks on the server restrict publication, audit access and closure. Team access can be revoked. | Test with distinct accounts. Restrict bootstrap credentials, review privileges and qualify operators. A shared login identifies the account only. |

## Electronic records and medical-device applicability

This project describes automotive assembly. A need for medical-device controls or FDA electronic-record rules has not been established. If the intended use changes, the regulatory owner should assess the applicable predicate rules and whether the system is closed or open. Do that before relying on an electronic record or signature.

| Conditional reference | Relevant capability | Required assessment |
| --- | --- | --- |
| ISO 13485:2016 clauses 4.1.6, 4.2.4, 4.2.5 | Controlled settings, protected history and reproducible tests. | Risk-based software validation before use and after relevant changes, controlled documents, record retention and formal approval. |
| [21 CFR 11.10](https://www.ecfr.gov/current/title-21/section-11.10) (a)–(c), (e), (k) | Time-stamped revisions, protected evidence, exports and integrity checks. | Validate intended use, complete and accurate copies, audit review, secure clocks, record protection through retention and system documentation change control. Dashboard CSV covers recent observations only. |
| 21 CFR 11.10 (d), (f), (g), (h)–(j) • [section 11.30](https://www.ecfr.gov/current/title-21/section-11.30) if applicable | Session access checks, workflow sequence, server validation and privilege gates. | Assure source devices, unique identity, training, accountability, identity lifecycle, transmission protection and additional open-system controls as applicable. |
| 21 CFR sections 11.50, 11.70, 11.100, 11.200, 11.300 | A reviewer field and the authenticated account are recorded separately. | **No compliant electronic-signature function is provided.** Assess identity proofing, reauthentication, signature meaning, permanent linkage, credential management and signature procedures. OTP sign-in alone cannot approve a regulated record. |

## What the audit protection covers

Installed SQLite prevents updates and deletions on `revisions`, `inspections`, `quality_events` and `access_log`. The shared database protects `plan_versions`, `readings` and `case_journal`. Configuration records are also hash-linked. Other application tables remain mutable for the workflows they serve. The public session rehearsal has no durable quality audit. A privileged database or host administrator could remove triggers, restore an earlier database or rewrite a chain. These safeguards provide application-level append-only history. Independent, tamper-resistant retention remains necessary.

## Acceptance before any production decision

- [ ] **Quality and Engineering** sign off the OP map, reference tree for each measurement, units, limits, sensitivity, false alarms, action plan and sample acceptance criteria.
- [ ] **IT and Quality** approve accounts, separation of duties, time source, backup, restore test, record retention, off-host integrity checks and escalation contacts.
- [ ] **Validation lead** records intended use, release identifier, risks, requirements, test cases, results and exceptions. Challenge boundary values, competing changes, blocked roles, archiving, historical retrieval, loss of connectivity, duplicate signals, mail failure and recovery. Compare CPU and CUDA on target hardware.
- [ ] **Process owner** confirms that current work instructions reach the correct people, obsolete copies are withdrawn and staff complete required training. Continue using the plant's document system for controlled distribution and acknowledgement.
- [ ] **Authorized approvers** record the disposition of all gaps and make the release decision through the established QMS. Keep real production records outside this prototype until that decision.

[Architecture and schema](architecture.md) · [Configuration demonstration](configuration.md) · [Test commands](../README.md#verify-the-build)
