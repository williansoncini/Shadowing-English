# Security Policy

## Supported Versions

The `main` branch is the supported release line for this project.

## Reporting a Vulnerability

Do not open a public GitHub issue for suspected vulnerabilities.

Use GitHub private vulnerability reporting for the repository once it is enabled.
If private reporting is not available yet, contact the maintainer directly before sharing exploit details publicly.

When reporting, include:

- affected area or endpoint
- reproduction steps
- expected impact
- whether secrets or personal data may be exposed

## Response Targets

- initial acknowledgement: within 72 hours
- triage decision: within 7 days
- remediation plan or mitigation guidance: within 30 days

## Secret Handling Rules

- never commit `.env` or provider API keys
- use encrypted GitHub or hosting-provider secrets for deployment
- rotate leaked credentials immediately and update the related provider settings