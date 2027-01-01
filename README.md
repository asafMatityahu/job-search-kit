English · [עברית](README.he.md)

# Job search kit

A personal job-search assistant that runs inside your own [Claude](https://claude.ai) account. The first time you open it, you fill in who you are and what you want. From then on it:

- **Finds jobs** on job sites in your country, up to three times a day, even when your computer is off
- **Scores every job** against your real experience, by the posting's must-haves
- **Writes a tailored CV** for each match, in the language of the posting, as PDF and Word, only from facts you approved
- **Tracks** applications, answers and interviews, and shows which skills keep coming up that you don't have

It works for any field and any country, and its interface comes in English and Hebrew. It never applies or contacts anyone for you.

| Setup | Overview | Insights |
|---|---|---|
| <img src="docs/setup.png" width="260" alt="Setup step asking what work you want"> | <img src="docs/overview.png" width="260" alt="Overview of applications"> | <img src="docs/insights.png" width="260" alt="Insights on skill gaps"> |

*Screens with sample data.*

## What you need

A paid Claude plan (Pro or higher), because plugins and scheduled tasks aren't available on the free plan. Each run uses your own Claude usage allowance. On Pro, start with one search a day.

## Install

**1. Add the plugin.** In Claude, open **Customize**, go to **Plugins**, choose **Add marketplace** and paste:

```
https://github.com/asafMatityahu/job-search-kit
```

Then pick `job-search-kit` from the list and click **Install**.

**2. Start.** Open a new chat and write:

> Install the job search app for me

**3. Fill it in.** Claude creates an empty, private app for you, with six short steps: your details, your experience, what you want, search directions, your knowledge bank, and finish. Have a CV file? Attach it to the chat and write "Put this in the app".

**4. Turn it on.** Go back to the chat and write "I finished". Claude sets up the automatic search and runs the first one.

On a phone, open the app, tap Share, then Add to Home Screen.

<details>
<summary>Other ways to install</summary>

In Claude Code:

```
/plugin install job-search-kit --marketplace asafMatityahu/job-search-kit
```

Without the Plugins page, write in a new chat: "Download https://github.com/asafMatityahu/job-search-kit and install the app by following the SKILL.md inside it."

</details>

## Things to ask Claude later

| You write | What happens |
|---|---|
| Update my job search | Needed after you add search terms, a direction or another country |
| Search once a day | Changes the number of searches |
| Pause my job search | Stops the runs, keeps your data |
| Switch the app to Hebrew | Changes the interface language, keeps your data |
| Upgrade my job search app | Installs a newer version, keeps your data |

## How it works

| Part | What it does |
|---|---|
| App | A private page in your account, with its own database: jobs, statuses, CVs and your knowledge bank |
| Search task | Reads job sites, checks each posting against your profile, and adds only jobs above your match threshold |
| CV task | Writes a CV for each new match. Every line must cite an item in your knowledge bank, and the app checks each line and number again in code |
| Weekly task | Removes postings that were taken down, and keeps your applications |

## Privacy

- Your details, jobs and CVs stay in a private app in your own account. They never reach this repository or its author.
- Claude processes your details to search and write, as in any chat with it.
- Don't share the app with edit access: whoever can edit it can see everything.

## Limits

- In Israel, two large job boards are read directly. Elsewhere, Claude looks for local boards it can read during setup, and covers the rest through a search engine, so some new postings may show up late.
- LinkedIn and sites that need a sign-in are covered only through a search engine.
- PDF files support languages written in Latin, Cyrillic, Greek and Hebrew letters. Other languages, such as Arabic or Japanese, get Word files only.
- Claude can make mistakes. Check every CV before you send it.

## Development

The plugin is in `plugins/job-search-kit/skills/job-search`:

- `app/index.he.html` is the source page. `index.en.html` is built from it: edit the source and `i18n/en.json`, then run `python3 i18n/build.py`.
- `tasks/` holds the scheduled-task templates, and `scripts/build_tasks.py` fills them in.

```bash
pip install pytest playwright && playwright install chromium
python -m pytest -q
```

## License

[MIT](LICENSE). The bundled libraries and fonts keep their own licenses: see [THIRD_PARTY.md](THIRD_PARTY.md).
