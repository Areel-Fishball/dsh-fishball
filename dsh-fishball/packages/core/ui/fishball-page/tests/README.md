# fishball-page's tests

fishball-page's own tests ([docs/testing/README.md](<../../../../../docs/testing/README.md>)): the shipped `client.js` applied over
scripted DSH services ([support/mount.mjs](<support/mount.mjs>)), without a browser. What needs fishball-ui's page or
a real Chromium is in [fishball-ui's tests](<../../tests/README.md>).

```bash
node scripts/test.mjs fishball-page
```

| entry | what it covers | case-id prefixes | cases |
|---|---|---|---|
| `page-styles.test.mjs` | the page's style list, with and without `:has()`: the page mounts and adopts one sheet with its rules; every entry of the list is exactly one rule, as a browser's `insertRule` demands (`fishball-test-helpers/style-sheet`), a failure naming each one that is not | PAGE-STYLE-* | 4 |
| `user-bubble-entrance.test.mjs` | U03: a live message of the user enters once; history, older pages, a switch of the session, wakes and hidden inputs stay still | U03-* | 7 |
