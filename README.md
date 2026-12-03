# PR screenshots

Images embedded in pull request descriptions (the guild lead, 2026-12-03: "start including screenshots into the PRs
so i can review them there as well"). One folder per PR (`pr<number>/`). This branch holds no code and is never merged.

The repo is public: every image here uses invented names (Aldenmar, Brackwyn, Corvale...) or public pages, never a
real raider, a private page or a member's data.

`web/vercel.json` is the only other file: the Vercel project builds from `web/`, and without it every push here was a
failed preview build ("Root Directory web does not exist") and a failure email. It switches deployments off.
