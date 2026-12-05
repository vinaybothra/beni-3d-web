# Contributing

Thanks for helping make Beni 3D better. Bug reports, ideas, fixes and documentation all count.

## Ways to help

| You want to | Start here |
| --- | --- |
| Report something broken | [Bug report](https://github.com/vinaybothra/beni-3d-web/issues/new?template=bug_report.yml) |
| Suggest an improvement | [Feature request](https://github.com/vinaybothra/beni-3d-web/issues/new?template=feature_request.yml) |
| Ask a question or show what you made | [Discussions](https://github.com/vinaybothra/beni-3d-web/discussions) |
| Report a security problem | [Private advisory](https://github.com/vinaybothra/beni-3d-web/security/advisories/new), see [SECURITY.md](SECURITY.md) |
| Fix something | Look for [`good first issue`](https://github.com/vinaybothra/beni-3d-web/labels/good%20first%20issue) or [`help wanted`](https://github.com/vinaybothra/beni-3d-web/labels/help%20wanted) |

> [!TIP]
> For a larger change, open an issue or a discussion first so we can agree on the approach
> before you spend time on it.

## Making a change

```mermaid
flowchart LR
  F["<b>Fork</b><br/>and branch from main"] --> C["<b>Change</b><br/>and look at it"]
  C --> T["<b>Test</b><br/>npm test"]
  T --> P["<b>Pull request</b><br/>CI runs"]
  P --> R["<b>Review</b><br/>and merge"]
```

1. Fork the repository and create a branch from `main`: `feature/…`, `fix/…` or `docs/…`.
2. Serve the folder with `python3 -m http.server 8000` and open <http://localhost:8000>. That is
   the realistic Beni in `v2/`; the cute one is in `v1/`. Each folder has only its pages and its
   robot (`beni-model.js`); everything else is in `shared/`, so a fix there reaches both.
3. Make the change and look at it in a browser, on a phone-sized window as well as a wide one. If it
   touches drawing or input, check Safari or Firefox too.
4. Run the checks below.
5. Open a pull request and fill in the template. CI runs the same checks.

### Checks

```bash
npm ci
npx playwright install --only-shell chromium
npm run lint
npm test
```

The lint runs ESLint's recommended rules. The smoke test opens the pages of both versions in
headless Chromium and fails on any error or warning in the console.
Screenshots of every check land in `test-results/`, which is ignored by Git.

## Ground rules

| Rule | Why |
| --- | --- |
| No build step and no runtime dependencies beyond Three.js | Anyone can serve the folder and open it |
| Keep downloads small: build new details in code, and keep the realistic version to its one 3D file | The pages open fast, even on a phone |
| Keep the microphone to a loudness number, with nothing recorded or sent | People switch the Mic on trusting the README |
| Check the frame rate on a phone, not only on a computer | A phone is far slower; an effect that stutters there is dropped |
| Respect the trademark line | The Beni and Mondo names and the wordmark belong to Mondo Robotics |
| Update the README in the same pull request | The docs describe what the code does today |

Commit messages say what changed and why, in the imperative: "Keep the wheels planted while
crouching", not "fixed stuff".

## Code of conduct

Everyone taking part agrees to the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing you agree that your contribution is licensed under the
[MIT License](LICENSE).
