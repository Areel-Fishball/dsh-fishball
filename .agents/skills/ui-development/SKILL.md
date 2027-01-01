---
name: ui-development
description: Read this before you write, change or review anything a person sees in Fishball - a page, a button, a text, an icon, a style - on the web pages, the desktop app, iOS, Android, a terminal or the website.
---

# UI development

The owner's rules (2027-01-01). The same file stands in `dsh-fishball` and `fishball-desktop`: change both.
Words have examples in [words.md](words.md). Read it when you write or translate a text.

## Words

1. **A status is its result only:** two to five Chinese characters, one or two English words. No cause, no story. 未安装 / Not Installed.
2. **No subject.** Leave out Fishball, "this computer", "it".
3. **Do not explain the interface.** If a switch or button says it, the description goes.
4. **Where the reader has to act, name the place and nothing else:** 前往「设置 > Fishball > 连接」更改. No 请, no reason.
5. **Under way is ……中, gone wrong is ……失败:** 加载中……, 保存失败. No "try again": the button beside it says so.
6. **One sentence at most,** and two sentences joined with a comma are two.
7. **A danger is said once:** the effect in one sentence, then （危险）. Never shorten away what is lost for good.
8. **One thing has one name everywhere:** 智能体 / agent, 外部智能体 / external agent, 子实例 / child instance.
9. **Never tried is (beta):** it works as usual. Only when it fails does it say 不支持 / Not Supported.
10. **No full stop at the end.** English: each word of a status, title or button begins with a capital; a line that tells what to do is an ordinary sentence.

A button's word says what happens when it is pressed.

## Look

1. Colour, spacing, corner and text size come from shared variables. Never write a value by hand. If none fits, add a variable where the variables are defined.
2. An area with a background has no border.
3. What appears or disappears does so with a transition, and without one under reduced motion.
4. Use CSS classes like classes in code: reuse one that exists. No style for one element only.
5. A button whose icon is understood at a glance has no text. Only an act that could be mistaken has words. An icon-only button still has a name for screen readers.
6. Use our own components on every platform, so that all look alike. On iOS, menus, confirmations and the navigation bar stay the system's own: build no floating layer by hand.

`scripts/ui-style.mjs` checks 1 to 4. It runs with the tests and says how to mend what it finds.
`scripts/ui-style.json` counts what stood there before. A count may only fall; never raise one by hand.
After a clean-up, a move or a rename run `node scripts/ui-style.mjs --update`. Only where the owner agreed to more: write how much and why in `raised`.

## Every platform in one change

- A change to the interface on one platform changes iOS, Android, the desktop app, the terminal and the website's pictures in the same change. They are separate repositories: use the same branch name in each, and merge them together. Where a platform does not have that screen, say so.
- Test that no text runs over: the narrowest and widest window, the largest text size, every language.

## Code

1. A view draws. It holds no business logic, and reads and writes nothing. One file does one thing.
2. States and modes are named enumerations, not loose booleans or strings.
3. No constant stands in the code that uses it. It goes into the data type of its feature: a frozen object in `constants` in JavaScript, an `enum` in Swift, an `object` in Kotlin.
4. Every platform runs its strictest checks: strict TypeScript on the desktop, Swift 6 with complete concurrency checking on iOS, no `unwrap` in Rust's business code. A generated file is never changed by hand, and a check refuses it.
5. Old architecture goes out whole. No compatibility layer. Only when an older version really stops working, raise the lowest supported version, and say so.

## A change

1. Finish work of several stages and merge it at once, or hand in a proposal only. Nothing half done.
2. At most 1,500 lines of effective code in one change.
3. A feature or a fix comes with its event tracking, regression test and documentation in the same commit.
4. Evidence or it did not happen: attach the real output of the run, or a picture. For a fix, take the fix out and show that the test fails, put it back and show that it passes.
5. A mistake made twice becomes a check that runs before a commit, and its message says how to mend it. Do not write another rule in a document.
6. A build or wait of more than 4 minutes runs in the background. Look at it every 4 minutes.

## Documents for agents

- Root rules are in `AGENTS.md` alone, at most 80 lines.
- A document has at most 500 lines and at most one level of pages below it. Its first sentence says when to read it.

## Review

- At most 3 small suggestions, and none on names or layout.
- Each finding has steps that make it happen.
- For every line taken out, check that what it guaranteed is still guaranteed.
- High is mended, Medium goes to the owner, Low is dropped.
- Drop a review stage that finds nothing, by its numbers.

## CI

- Two layers: a quick one for each push, and the full run of about half an hour once all reviews are clear.
- Wait until every review is in, mend all of it, then push once.
- Work goes on without the owner. They decide on a release, a safety approval of outside code, and the product.
