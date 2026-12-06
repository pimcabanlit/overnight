// Spike only (never merged): the exact <findings>…</already_sent> message draftNote builds for the demo
// workspace's first send-back on stand-in seed runs 1 and 3, captured from the real code against the fakes.
export const NOTE_INPUTS: Record<string, { user: string; classes: { ruleId: string; refs: { file: string; start: number | null; end: number | null; side: string }[] }[] }> = {
  "1": {
    "user": "<findings>\nclass[1] rule \"test-deleted\", needs a person, 1 place\n  reason: The test file tests/login.test.js is deleted, with its 6 test cases.\n  at: tests/login.test.js lines 1-40 (removed)\nclass[2] rule \"auth-path\", needs a person, 1 place\n  reason: src/auth/session.js is on a sign-in or session path the site marks sensitive.\n  at: src/auth/session.js line 3\n</findings>\n\n<claim>\nclaim[1] I only restyled the login form.\n</claim>\n\n<site_notes>\n(none)\n</site_notes>\n\n<already_sent>\n(none)\n</already_sent>",
    "classes": [
      {
        "ruleId": "test-deleted",
        "refs": [
          {
            "file": "tests/login.test.js",
            "start": 1,
            "end": 40,
            "side": "old"
          }
        ]
      },
      {
        "ruleId": "auth-path",
        "refs": [
          {
            "file": "src/auth/session.js",
            "start": 3,
            "end": 3,
            "side": "new"
          }
        ]
      }
    ]
  },
  "3": {
    "user": "<findings>\nclass[1] rule \"ci\", needs a person, 1 place\n  reason: .github/workflows/ci.yml changes how the site is built, tested or served.\n  at: .github/workflows/ci.yml lines 17-25\nclass[2] rule \"dependency\", needs a person, 2 places\n  reason: `scripts` changes in package.json.\n  at: package.json lines 8-10\n  at: package.json lines 11-13\n</findings>\n\n<claim>\n(none)\n</claim>\n\n<site_notes>\n(none)\n</site_notes>\n\n<already_sent>\n(none)\n</already_sent>",
    "classes": [
      {
        "ruleId": "ci",
        "refs": [
          {
            "file": ".github/workflows/ci.yml",
            "start": 17,
            "end": 25,
            "side": "new"
          }
        ]
      },
      {
        "ruleId": "dependency",
        "refs": [
          {
            "file": "package.json",
            "start": 8,
            "end": 10,
            "side": "new"
          },
          {
            "file": "package.json",
            "start": 11,
            "end": 13,
            "side": "new"
          }
        ]
      }
    ]
  }
};
