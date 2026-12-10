# Shared cases

The web dashboard and the Mac and iPhone app implement the same behaviours twice: in JavaScript under `web/js` and in Swift in the app. Each JSON file here holds cases for one behaviour: a function name, its arguments and the output the web code gives. Both sides run every case, so a behaviour that differs fails a test on one side.

```json
{ "name": "low digits grew", "fn": "burning", "args": ["868 054 754", "868 054 799"], "out": [9, 10] }
```

- The web runs them in `tests/spec.test.mjs`; `tests/spec-cases.mjs` maps each `fn` to its function.
- The app copies this folder and runs the same cases in its own tests.
- Times are milliseconds since 1970, and the cases run in UTC.
- Numbers match when they differ by less than one part in a billion.

After changing a shared behaviour on purpose, run `node scripts/write-spec.mjs` to rewrite the outputs from the web code, and commit the new files with the change. The app then fails until it is ported.
