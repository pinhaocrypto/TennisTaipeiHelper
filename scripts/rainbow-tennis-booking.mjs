#!/usr/bin/env node

import { chromium } from 'playwright';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import path from 'node:path';

const VENUE_URL = 'https://vbs.sports.taipei/venues/?K=201';
const COURTS = ['05', '06', '07', '08', '13', '14', '15', '16', '17'];
const TIME_RANGE_RE = /^\d{2}:\d{2}\s*~\s*\d{2}:\d{2}$/;

const args = parseArgs(process.argv.slice(2));

main().catch((error) => {
  console.error(error?.stack || error);
  process.exit(1);
});

async function main() {
  if (!args.check && !args.reserve) {
    usage('Pass either --check or --reserve.');
  }

  if (args.reserve) {
    requireArg('date');
    requireArg('time');
    requireArg('court');
  }

  if (args.court && !COURTS.includes(normalizeCourt(args.court))) {
    usage(`Unsupported court "${args.court}". Use one of: ${COURTS.join(', ')}.`);
  }

  const profileDir = path.resolve(args.profile || '.browser-profile/rainbow-tennis');
  const browser = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: { width: 1440, height: 1000 },
  });

  const page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(Number(args.timeout || 15000));

  try {
    await page.goto(VENUE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    if (args.check) {
      await checkAvailability(page);
      return;
    }

    await reserveSlot(page);
  } finally {
    if (!args.keepOpen) {
      await browser.close();
    }
  }
}

async function checkAvailability(page) {
  const start = args.start || args.date;
  const end = args.end || args.date || start;

  if (!start || !end) {
    usage('Check mode requires --start YYYY-MM-DD and --end YYYY-MM-DD, or --date YYYY-MM-DD.');
  }

  const dates = datesBetween(start, end).filter((date) => {
    if (!args.weekendsOnly) return true;
    const day = new Date(`${date}T00:00:00+08:00`).getDay();
    return day === 0 || day === 6;
  });

  const courts = args.courts ? args.courts.split(',').map(normalizeCourt) : COURTS;
  const results = {};

  for (const court of courts) {
    await selectCourt(page, court);
    for (const date of dates) {
      await setScheduleDate(page, date);
      const slots = await readAvailableSlots(page);
      for (const slot of slots) {
        results[date] ||= {};
        results[date][slot] ||= [];
        results[date][slot].push(`第${court}面`);
      }
    }
  }

  console.log(JSON.stringify(results, null, 2));
}

async function reserveSlot(page) {
  const date = args.date;
  const court = normalizeCourt(args.court);
  const wantedRange = normalizeWantedTime(args.time);

  await selectCourt(page, court);
  await setScheduleDate(page, date);

  const slot = await findSlotLocator(page, wantedRange);
  if (!slot) {
    const available = await readAvailableSlots(page);
    throw new Error(
      `Slot ${wantedRange} was not available for court ${court} on ${date}. Available slots: ${available.join(', ') || 'none'}`,
    );
  }

  await slot.scrollIntoViewIfNeeded();
  await slot.click();

  await clickFirstVisible(page, [
    /我要租借場地/,
    /我要租借/,
    /租借/,
    /下一步/,
    /送出/,
  ]).catch(() => {});

  await handleLoginOrOtp(page);
  await fillConfiguredForm(page);

  if (!args.submitFinal) {
    console.log('Reached booking flow. Review the browser manually. Final submit is disabled unless --submit-final is passed.');
    await waitForEnter('Press Enter after you finish or want this script to close the browser...');
    return;
  }

  await waitForEnter('About to click a final submit/confirm button. Press Enter to continue, or Ctrl-C to cancel...');
  await clickFirstVisible(page, [/確認送出/, /送出申請/, /送出/, /確認/]);
  console.log('Submitted. Check the browser for the final order status.');
  await waitForEnter('Press Enter to close the browser...');
}

async function handleLoginOrOtp(page) {
  await page.waitForLoadState('networkidle').catch(() => {});

  const rl = createInterface({ input, output });
  try {
    if (await hasVisibleText(page, /會員登入|登入|手機|驗證碼|簡訊/)) {
      console.log('The site may require login or phone verification. Complete login in the browser if needed.');
    }

    const otpInput = await findOtpInput(page);
    if (otpInput) {
      const code = await rl.question('Enter SMS verification code: ');
      await otpInput.fill(code.trim());
      await clickFirstVisible(page, [/驗證/, /確認/, /下一步/]).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
    }
  } finally {
    rl.close();
  }
}

async function fillConfiguredForm(page) {
  if (!args.formJson) return;

  const entries = JSON.parse(args.formJson);
  for (const [label, value] of Object.entries(entries)) {
    const input = page.getByLabel(new RegExp(escapeRegExp(label), 'i')).first();
    if (await input.count()) {
      await input.fill(String(value));
      continue;
    }

    const placeholder = page.getByPlaceholder(new RegExp(escapeRegExp(label), 'i')).first();
    if (await placeholder.count()) {
      await placeholder.fill(String(value));
      continue;
    }

    console.warn(`Could not find a field for "${label}".`);
  }
}

async function selectCourt(page, court) {
  const label = `NO.${court}`;
  const exact = page.getByText(label, { exact: true }).first();
  if (await exact.count()) {
    await exact.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    return;
  }

  const fuzzy = page.getByRole('link', { name: new RegExp(`(第${court}面|NO\\.${court})`) }).first();
  if (await fuzzy.count()) {
    await fuzzy.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    return;
  }

  throw new Error(`Could not find court tab NO.${court}.`);
}

async function setScheduleDate(page, date) {
  const input = page.locator('#DatePickupInput').first();
  await input.waitFor({ state: 'visible' });
  await input.fill(date);
  await input.press('Enter');
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(800);
}

async function readAvailableSlots(page) {
  const texts = await page.locator('td, a, button, div').evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent || '').replace(/\s+/g, ' ').trim()),
  );

  return [...new Set(texts.filter((text) => TIME_RANGE_RE.test(text)))].sort();
}

async function findSlotLocator(page, wantedRange) {
  const locator = page.getByText(new RegExp(`^${escapeRegExp(wantedRange).replace('\\ ~\\ ', '\\s*~\\s*')}$`)).first();
  if ((await locator.count()) > 0) return locator;

  const candidates = await page.locator('td, a, button, div').all();
  for (const candidate of candidates) {
    const text = normalizeSlotText(await candidate.textContent());
    if (text === wantedRange) return candidate;
  }

  return null;
}

async function findOtpInput(page) {
  const selectors = [
    'input[name*=otp i]',
    'input[name*=code i]',
    'input[name*=verify i]',
    'input[id*=otp i]',
    'input[id*=code i]',
    'input[id*=verify i]',
    'input[placeholder*=驗證碼]',
    'input[placeholder*=簡訊]',
  ];

  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if ((await locator.count()) > 0 && await locator.isVisible().catch(() => false)) {
      return locator;
    }
  }

  return null;
}

async function clickFirstVisible(page, patterns) {
  for (const pattern of patterns) {
    const byRole = page.getByRole('button', { name: pattern }).first();
    if ((await byRole.count()) > 0 && await byRole.isVisible().catch(() => false)) {
      await byRole.click();
      return true;
    }

    const byLink = page.getByRole('link', { name: pattern }).first();
    if ((await byLink.count()) > 0 && await byLink.isVisible().catch(() => false)) {
      await byLink.click();
      return true;
    }

    const byText = page.getByText(pattern).first();
    if ((await byText.count()) > 0 && await byText.isVisible().catch(() => false)) {
      await byText.click();
      return true;
    }
  }

  throw new Error(`Could not find any clickable action for: ${patterns.map(String).join(', ')}`);
}

async function hasVisibleText(page, pattern) {
  const locator = page.getByText(pattern).first();
  return (await locator.count()) > 0 && await locator.isVisible().catch(() => false);
}

async function waitForEnter(message) {
  const rl = createInterface({ input, output });
  try {
    await rl.question(message);
  } finally {
    rl.close();
  }
}

function normalizeWantedTime(value) {
  const text = String(value).trim().replace(/\s+/g, ' ');
  if (/^\d{2}:\d{2}$/.test(text)) {
    const [hour, minute] = text.split(':').map(Number);
    return `${pad2(hour)}:${pad2(minute)} ~ ${pad2(hour + 1)}:${pad2(minute)}`;
  }
  return normalizeSlotText(text);
}

function normalizeSlotText(value) {
  return String(value || '').replace(/\s+/g, ' ').replace(/\s*~\s*/, ' ~ ').trim();
}

function normalizeCourt(value) {
  return String(value).replace(/^NO\./i, '').replace(/^第/, '').replace(/面$/, '').padStart(2, '0');
}

function datesBetween(start, end) {
  const dates = [];
  const cursor = parseDateAsUtc(start);
  const last = parseDateAsUtc(end);

  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) {
    usage('Dates must use YYYY-MM-DD.');
  }

  while (cursor <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function parseDateAsUtc(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (!match) return new Date(Number.NaN);

  const [, year, month, day] = match;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

function parseArgs(argv) {
  const parsed = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) usage(`Unexpected argument: ${arg}`);

    const key = toCamel(arg.slice(2));
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) {
      parsed[key] = true;
    } else {
      parsed[key] = next;
      index += 1;
    }
  }

  return parsed;
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}

function requireArg(name) {
  if (!args[name]) usage(`Missing --${name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}.`);
}

function usage(error) {
  if (error) console.error(`Error: ${error}\n`);
  console.error(`Usage:
  npm run check:rainbow -- --start 2026-06-01 --end 2026-06-30 --weekends-only
  npm run reserve:rainbow -- --date 2026-06-06 --time "08:00" --court 05 --keep-open

Options:
  --check                     Collect available slots and print JSON.
  --reserve                   Start the booking flow for one slot.
  --start YYYY-MM-DD          First date for check mode.
  --end YYYY-MM-DD            Last date for check mode.
  --date YYYY-MM-DD           Date for reserve mode, or single date for check mode.
  --time "08:00"              Start time, or full range like "08:00 ~ 09:00".
  --court 05                  Court number: 05, 06, 07, 08, 13, 14, 15, 16, 17.
  --courts 05,06              Court list for check mode.
  --weekends-only             Check only Saturdays and Sundays.
  --form-json '{"姓名":"王小明"}'  Best-effort autofill by label or placeholder.
  --submit-final              Allow the script to click the final submit button after confirmation.
  --keep-open                 Leave the browser open when the script finishes.
  --profile DIR               Persistent browser profile directory.
`);
  process.exit(error ? 1 : 0);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pad2(value) {
  return String(value).padStart(2, '0');
}
