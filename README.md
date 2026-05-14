# Tennis Taipei Helper

Tools and Codex skill notes for checking Taipei Venue Booking System tennis court availability and assisted booking flows.

This repo currently focuses on Taipei riverside tennis courts on:

https://vbs.sports.taipei

## Contents

- `skill.md` - Codex skill instructions for Taipei venue availability checks.
- `scripts/rainbow-tennis-booking.mjs` - Playwright helper for Rainbow Riverside Park checks and assisted booking.
- `package.json` - Node scripts and dependencies.

## Setup

Install dependencies:

```bash
npm install
```

The booking helper uses Playwright and opens a headed browser. It stores browser state in:

```text
.browser-profile/rainbow-tennis
```

That directory is ignored by git so login/session data is not committed.

## Skill Usage With Codex

Use `@browser` when you want Codex to perform a live availability check or assisted booking.

Good request format:

```text
用 @browser 查彩虹河濱、成美右岸、中正河濱 2026-06 週末 08:00-12:00 網球場空檔，依日期 -> 時段 -> 場館/場地整理。
```

Assisted booking format:

```text
用 @browser 幫我預約成美右岸 2026-06-06 08:00-09:00 A面，遇到登入或手機驗證碼時停下來問我。
```

Include these details when possible:

- Venue names
- Date or date range
- Time preference
- Weekday/weekend preference
- Whether to only check availability or assist booking

## Known Venue Fast Paths

| Venue | Direct URL | Online reservable courts |
| --- | --- | --- |
| 彩虹河濱公園 網球場 | `https://vbs.sports.taipei/venues/?K=201` | 第05面, 第06面, 第07面, 第08面, 第13面, 第14面, 第15面, 第16面, 第17面 |
| 成美右岸河濱公園 網球場 | `https://vbs.sports.taipei/venues/?K=312` | A面 |
| 中正河濱公園 中正網球場 | `https://vbs.sports.taipei/venues/?K=266` | 第4面, 第5面, 第6面 |

## Check Rainbow Availability

Check weekend availability:

```bash
npm run check:rainbow -- --start 2026-06-01 --end 2026-06-30 --weekends-only
```

Check one day:

```bash
npm run check:rainbow -- --date 2026-06-06
```

Check selected courts:

```bash
npm run check:rainbow -- --start 2026-06-01 --end 2026-06-30 --courts 05,06,07 --weekends-only
```

Output is JSON grouped by date, time, and court number.

## Assisted Rainbow Booking

Start an assisted booking flow:

```bash
npm run reserve:rainbow -- --date 2026-06-06 --time "08:00" --court 05 --keep-open
```

The script opens a visible browser and may ask you to log in or enter an SMS verification code.

By default, the script does not click the final submit button. To allow final submission after an explicit confirmation prompt:

```bash
npm run reserve:rainbow -- --date 2026-06-06 --time "08:00" --court 05 --submit-final --keep-open
```

Orders still require approval by the Taipei City Department of Sports.

## Availability Rule

A slot is considered available when the schedule cell text is a time range like:

```text
08:00 ~ 09:00
```

A slot is not considered available when it shows a reservation title, `已過期`, `停止租借`, `認養日`, `認養-夜照`, or another non-time-range label.

## Site Behavior Notes

- Prefer setting `#DatePickupInput` directly instead of using previous/next month buttons.
- After switching court tabs, set `#DatePickupInput` again.
- Do not trust the visible month label alone; confirm the schedule rows updated.
- Reservations should be completed at least 10 days before the use date.
