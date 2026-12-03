# Security policy

Beni 3D is a static site, but it can ask for your microphone and it runs in your browser, so
security reports are taken seriously.

## Reporting a vulnerability

> [!IMPORTANT]
> Please do not open a public issue for a security problem.

Report it privately through
[GitHub's private vulnerability reporting](https://github.com/vinaybothra/beni-3d-web/security/advisories/new).
Include what an attacker could do, the steps to reproduce, and the commit or page you tested.

You can expect an acknowledgement within a week. Once a fix is ready, it is published and the
advisory is released, with credit to you unless you prefer otherwise.

## Supported versions

| Version | Supported |
| --- | --- |
| `main` and the live site | Yes |
| Anything older | No |

## Scope

In scope: the pages and scripts in this repository and the live site at
<https://vinaybothra.github.io/beni-3d-web/>, including how the Mic switch uses the microphone
and what the pages keep in your browser's storage.

Out of scope: Three.js and the CDN it is loaded from, GitHub Pages, and browsers themselves.
Report those to their makers.
