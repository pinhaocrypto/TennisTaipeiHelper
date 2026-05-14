---
name: taipei-venue-booking-check
description: Use when checking Taipei Venue Booking System availability on vbs.sports.taipei, including 台北市運動場館預約、河濱網球場、彩虹河濱公園、成美右岸河濱公園、中正河濱公園、Rainbow/Chengmei/Zhongzheng Riverside Park tennis courts, weekend court availability, rental schedules, assisted booking, or court reservation slots.
---

# Taipei Venue Booking Availability

## Tooling

Prefer the Browser plugin / in-app browser for live availability checks.

Do not rely on static page text, search snippets, or memory because availability changes.

If Browser tools are not loaded and the user explicitly wants a live check, ask them to use `@browser` or use the available browser automation tool.

## User Request Pattern

When the user wants to check or book courts, encourage a compact request with:

- venue names
- date or date range
- time preference
- weekday/weekend preference
- whether to check availability only or assist booking

Example:

```text
用 @browser 查彩虹河濱、成美右岸、中正河濱 2026-06 週末 08:00-12:00 網球場空檔，依日期 -> 時段 -> 場館/場地整理。
```

Example for assisted booking:

```text
用 @browser 幫我預約成美右岸 2026-06-06 08:00-09:00 A面，遇到登入或手機驗證碼時停下來問我。
```

## Venue Fast Paths

Do not start from the venue search page when a direct venue URL is known.

### 彩虹河濱公園 網球場

Open directly:

https://vbs.sports.taipei/venues/?K=201

Venue name:
彩虹河濱公園 網球場 / Rainbow Riverside Park Tennis Court

Online reservable courts:
第05面, 第06面, 第07面, 第08面, 第13面, 第14面, 第15面, 第16面, 第17面

Non-online courts are mentioned in venue notes and should not be checked unless the user asks.

Known notes:
- 第13面、第14面、第15面、第16面夜間時段不開放.
- 第17面目前每週日為認養日，不開放一般民眾預約使用.

### 成美右岸河濱公園 網球場

Open directly:

https://vbs.sports.taipei/venues/?K=312

Venue name:
成美右岸河濱公園 網球場 / Chengmei Right Bank Riverside Park Tennis Field

Online reservable courts:
A面

Known notes:
- Open hours shown on the venue page: 08:00 ~ 17:00.
- A面夜間時段不開放.

### 中正河濱公園 中正網球場

Open directly:

https://vbs.sports.taipei/venues/?K=266

Venue name:
中正河濱公園 中正網球場 / Zhongzheng Riverside Park Tennis Court

Online reservable courts:
第4面, 第5面, 第6面

Known notes:
- Venue notes say 第1、2面夜間時段僅供現場民眾輪流使用，不提供線上租借.
- Only check 第4面、第5面、第6面 unless the user explicitly asks about other courts.

## Availability Rule

On the schedule page, a slot is available when the cell text is a time range like:

08:00 ~ 09:00

A slot is not available when it shows:
- a reservation title or user-entered activity name
- 已過期
- 停止租借
- 認養日
- 認養-夜照
- any other non-time-range label

## Important Site Behavior

The month navigation can update the visible month label without refreshing the schedule rows correctly.

Prefer setting the date input directly:

#DatePickupInput = YYYY-MM-01

Then press Enter and wait for the schedule rows to update.

After setting `#DatePickupInput`, wait until schedule rows contain dates from the requested month. Do not trust the visible month label alone.

When switching court tabs, the selected date may reset. For each court:
1. Click the court tab.
2. Set `#DatePickupInput` again.
3. Press Enter.
4. Read the schedule rows.

## Court Tabs

Rainbow court tab labels:
- NO.05
- NO.06
- NO.07
- NO.08
- NO.13
- NO.14
- NO.15
- NO.16
- NO.17

Chengmei court tab labels:
- A
- A面

Zhongzheng court tab labels:
- Tennis Court # 4
- Tennis Court #5
- Tennis Court #6
- 第4面
- 第5面
- 第6面

If text selectors are unreliable, inspect links. Venue court tabs are usually consecutive links after the Schedule section.

## Query Procedure

1. Clarify target month/date range if the user did not specify.
2. Open the direct venue URL when the venue is listed above. If the venue is unknown, search the site only long enough to identify the direct venue URL, then use that URL for subsequent checks.
3. For each target month, set `#DatePickupInput` to the first day of the month.
4. For each requested venue and reservable court, collect only weekend slots unless the user asks otherwise.
5. Group results by date, then by time, then list available venue and court surfaces.
6. Mention that orders still require approval by the Department of Sports.

## Script Helper

If `scripts/rainbow-tennis-booking.mjs` exists, prefer using it for repeated Rainbow Riverside Park tennis court checks and assisted booking flows.

Install dependencies first if needed:

```bash
npm install
```

Check availability:

```bash
npm run check:rainbow -- --start YYYY-MM-DD --end YYYY-MM-DD --weekends-only
```

Assisted booking:

```bash
npm run reserve:rainbow -- --date YYYY-MM-DD --time "08:00" --court 05 --keep-open
```

The booking script opens a headed browser with a persistent profile. It may ask the user to log in or enter an SMS verification code. Do not click the final submit button unless the user explicitly asked for it or the command includes `--submit-final`.

Availability check output is JSON grouped by date, time, and court number.

## Known Venue Notes

The site says reservations should be completed at least 10 days before use date.

## Output Format

Reply in Traditional Chinese when the user asks in Chinese.

Group available slots as:

```text
日期（星期）
- 時段：場館 / 可預約場地面數
```

Example:

```text
2026-06-06（六）
- 08:00-09:00：彩虹河濱 第05面、第07面；成美右岸 A面
- 09:00-10:00：中正河濱 第5面
```

If no slots are found, say the checked date range, checked courts, and that no online reservable slots were found.

Final answer should be concise.
