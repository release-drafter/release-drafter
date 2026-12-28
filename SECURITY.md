# Security Policy

## Supported Versions

Security fixes are released for the latest version of the current major release
line (`v8.x`), covering both the GitHub Actions and the `release-drafter` npm
package. Older major versions (`v7.x` and earlier) are unsupported and do not
receive security backports.

| Version | Supported |
| ------- | --------- |
| 8.x     | Yes       |
| < 8.0   | No        |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues,
pull requests, or discussions.**

Instead, report vulnerabilities privately through
[GitHub Private Vulnerability Reporting](https://github.com/release-drafter/release-drafter/security/advisories/new).

### What to Include

To help maintainers triage and reproduce the issue, please include:

- The affected Release Drafter version or commit SHA and how you run it (GitHub
  Action entrypoint, CLI, or programmatic API)
- The affected component (for example, Drafter, Autolabeler, Check PR, or a
  forge adapter)
- A clear description of the vulnerability and its potential impact
- Minimal reproduction steps, relevant configuration or workflow snippets (with
  secrets redacted), or a proof of concept
- Any suggested fix or mitigation, if you have one

### Triage and Disclosure

Release Drafter is maintained on a best-effort volunteer basis. Maintainers aim
to acknowledge new reports promptly, triage and validate the issue, and keep you
informed as a fix is prepared.

Once a fix is ready, we will publish a patched release and coordinate public
disclosure through a GitHub Security Advisory (requesting a CVE when
appropriate). Please allow reasonable time for remediation before disclosing the
vulnerability publicly.

## Scope

This policy covers vulnerabilities in Release Drafter itself, including its
GitHub Actions, CLI, programmatic API, configuration handling, and forge
adapters.

Security issues caused by misconfigured consumer workflows are outside the scope
of this policy unless they stem from a defect in Release Drafter. Common
examples include checking out and executing untrusted pull request code in a
`pull_request_target` workflow, granting broader `GITHUB_TOKEN` permissions than
the job requires, or exposing secrets to untrusted steps.
