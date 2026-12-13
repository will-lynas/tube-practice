import assert from 'node:assert/strict';
import test from 'node:test';
import type { Page } from 'playwright-core';
import * as f from './tube-browser.fixture.ts';
import type { Mode, Snapshot } from './tube-browser.fixture.ts';

// Run manually with `node --test tests/tube-tour.browser.ts` against dist/,
// or set TUBE_TEST_URL to an HTTP(S) deployment. This is intentionally not smoke.
// Independent test oracle: union of orderedLineRoutes[].naptanIds and
// stopPointSequences[].stopPoint[].id/name in all 22 TfL route snapshots.
// Vendored as station facts so the browser suite can run without source assets,
// network lookups, or imports from src/. Do not regenerate from the app catalogue.
const source = `940GZZBPSUST	Battersea Power Station Underground Station
940GZZLUACT	Acton Town Underground Station
940GZZLUACY	Archway Underground Station
940GZZLUADE	Aldgate East Underground Station
940GZZLUAGL	Angel Underground Station
940GZZLUALD	Aldgate Underground Station
940GZZLUALP	Alperton Underground Station
940GZZLUAMS	Amersham Underground Station
940GZZLUASG	Arnos Grove Underground Station
940GZZLUASL	Arsenal Underground Station
940GZZLUBBB	Bromley-by-Bow Underground Station
940GZZLUBBN	Barbican Underground Station
940GZZLUBDS	Bounds Green Underground Station
940GZZLUBEC	Becontree Underground Station
940GZZLUBKE	Barkingside Underground Station
940GZZLUBKF	Blackfriars Underground Station
940GZZLUBKG	Barking Underground Station
940GZZLUBKH	Buckhurst Hill Underground Station
940GZZLUBLG	Bethnal Green Underground Station
940GZZLUBLM	Balham Underground Station
940GZZLUBLR	Blackhorse Road Underground Station
940GZZLUBMY	Bermondsey Underground Station
940GZZLUBND	Bond Street Underground Station
940GZZLUBNK	Bank Underground Station
940GZZLUBOR	Borough Underground Station
940GZZLUBOS	Boston Manor Underground Station
940GZZLUBSC	Barons Court Underground Station
940GZZLUBST	Baker Street Underground Station
940GZZLUBTK	Burnt Oak Underground Station
940GZZLUBTX	Brent Cross Underground Station
940GZZLUBWR	Bow Road Underground Station
940GZZLUBWT	Bayswater Underground Station
940GZZLUBXN	Brixton Underground Station
940GZZLUBZP	Belsize Park Underground Station
940GZZLUCAL	Chalfont & Latimer Underground Station
940GZZLUCAR	Caledonian Road Underground Station
940GZZLUCFM	Chalk Farm Underground Station
940GZZLUCGN	Covent Garden Underground Station
940GZZLUCGT	Canning Town Underground Station
940GZZLUCHL	Chancery Lane Underground Station
940GZZLUCHX	Charing Cross Underground Station
940GZZLUCKS	Cockfosters Underground Station
940GZZLUCND	Colindale Underground Station
940GZZLUCPC	Clapham Common Underground Station
940GZZLUCPK	Canons Park Underground Station
940GZZLUCPN	Clapham North Underground Station
940GZZLUCPS	Clapham South Underground Station
940GZZLUCSD	Colliers Wood Underground Station
940GZZLUCSM	Chesham Underground Station
940GZZLUCST	Cannon Street Underground Station
940GZZLUCTN	Camden Town Underground Station
940GZZLUCWL	Chigwell Underground Station
940GZZLUCWP	Chiswick Park Underground Station
940GZZLUCWR	Canada Water Underground Station
940GZZLUCXY	Croxley Underground Station
940GZZLUCYD	Chorleywood Underground Station
940GZZLUCYF	Canary Wharf Underground Station
940GZZLUDBN	Debden Underground Station
940GZZLUDGE	Dagenham East Underground Station
940GZZLUDGY	Dagenham Heathway Underground Station
940GZZLUDOH	Dollis Hill Underground Station
940GZZLUEAC	Elephant & Castle Underground Station
940GZZLUEAE	Eastcote Underground Station
940GZZLUEAN	East Acton Underground Station
940GZZLUEBY	Ealing Broadway Underground Station
940GZZLUECM	Ealing Common Underground Station
940GZZLUECT	Earl's Court Underground Station
940GZZLUEFY	East Finchley Underground Station
940GZZLUEGW	Edgware Underground Station
940GZZLUEHM	East Ham Underground Station
940GZZLUEMB	Embankment Underground Station
940GZZLUEPG	Epping Underground Station
940GZZLUEPK	Elm Park Underground Station
940GZZLUEPY	East Putney Underground Station
940GZZLUERB	Edgware Road (Bakerloo) Underground Station
940GZZLUERC	Edgware Road (Circle Line) Underground Station
940GZZLUESQ	Euston Square Underground Station
940GZZLUEUS	Euston Underground Station
940GZZLUFBY	Fulham Broadway Underground Station
940GZZLUFCN	Farringdon Underground Station
940GZZLUFLP	Fairlop Underground Station
940GZZLUFPK	Finsbury Park Underground Station
940GZZLUFYC	Finchley Central Underground Station
940GZZLUFYR	Finchley Road Underground Station
940GZZLUGBY	Gunnersbury Underground Station
940GZZLUGDG	Goodge Street Underground Station
940GZZLUGFD	Greenford Underground Station
940GZZLUGGH	Grange Hill Underground Station
940GZZLUGGN	Golders Green Underground Station
940GZZLUGHK	Goldhawk Road Underground Station
940GZZLUGPK	Green Park Underground Station
940GZZLUGPS	Great Portland Street Underground Station
940GZZLUGTH	Gants Hill Underground Station
940GZZLUGTR	Gloucester Road Underground Station
940GZZLUHAI	Highbury & Islington Underground Station
940GZZLUHAW	Harrow & Wealdstone Underground Station
940GZZLUHBN	Holborn Underground Station
940GZZLUHBT	High Barnet Underground Station
940GZZLUHCH	Hornchurch Underground Station
940GZZLUHCL	Hendon Central Underground Station
940GZZLUHGD	Hillingdon Underground Station
940GZZLUHGR	Hanger Lane Underground Station
940GZZLUHGT	Highgate Underground Station
940GZZLUHLT	Hainault Underground Station
940GZZLUHNX	Hatton Cross Underground Station
940GZZLUHOH	Harrow-on-the-Hill Underground Station
940GZZLUHPC	Hyde Park Corner Underground Station
940GZZLUHPK	Holland Park Underground Station
940GZZLUHR4	Heathrow Terminal 4 Underground Station
940GZZLUHR5	Heathrow Terminal 5 Underground Station
940GZZLUHRC	Heathrow Terminals 2 & 3 Underground Station
940GZZLUHSC	Hammersmith (H&C Line) Underground Station
940GZZLUHSD	Hammersmith (Dist&Picc Line) Underground Station
940GZZLUHSK	High Street Kensington Underground Station
940GZZLUHSN	Harlesden Underground Station
940GZZLUHTD	Hampstead Underground Station
940GZZLUHWC	Hounslow Central Underground Station
940GZZLUHWE	Hounslow East Underground Station
940GZZLUHWT	Hounslow West Underground Station
940GZZLUHWY	Holloway Road Underground Station
940GZZLUICK	Ickenham Underground Station
940GZZLUKBN	Kilburn Underground Station
940GZZLUKBY	Kingsbury Underground Station
940GZZLUKEN	Kenton Underground Station
940GZZLUKNB	Knightsbridge Underground Station
940GZZLUKNG	Kennington Underground Station
940GZZLUKOY	Kensington (Olympia) Underground Station
940GZZLUKPK	Kilburn Park Underground Station
940GZZLUKSH	Kentish Town Underground Station
940GZZLUKSL	Kensal Green Underground Station
940GZZLUKSX	King's Cross St. Pancras Underground Station
940GZZLUKWG	Kew Gardens Underground Station
940GZZLULAD	Ladbroke Grove Underground Station
940GZZLULBN	Lambeth North Underground Station
940GZZLULGN	Loughton Underground Station
940GZZLULGT	Lancaster Gate Underground Station
940GZZLULNB	London Bridge Underground Station
940GZZLULRD	Latimer Road Underground Station
940GZZLULSQ	Leicester Square Underground Station
940GZZLULVT	Liverpool Street Underground Station
940GZZLULYN	Leyton Underground Station
940GZZLULYS	Leytonstone Underground Station
940GZZLUMBA	Marble Arch Underground Station
940GZZLUMDN	Morden Underground Station
940GZZLUMED	Mile End Underground Station
940GZZLUMGT	Moorgate Underground Station
940GZZLUMHL	Mill Hill East Underground Station
940GZZLUMMT	Monument Underground Station
940GZZLUMPK	Moor Park Underground Station
940GZZLUMRH	Manor House Underground Station
940GZZLUMSH	Mansion House Underground Station
940GZZLUMTC	Mornington Crescent Underground Station
940GZZLUMVL	Maida Vale Underground Station
940GZZLUMYB	Marylebone Underground Station
940GZZLUNAN	North Acton Underground Station
940GZZLUNBP	Newbury Park Underground Station
940GZZLUNDN	Neasden Underground Station
940GZZLUNEN	North Ealing Underground Station
940GZZLUNFD	Northfields Underground Station
940GZZLUNGW	North Greenwich Underground Station
940GZZLUNHA	North Harrow Underground Station
940GZZLUNHG	Notting Hill Gate Underground Station
940GZZLUNHT	Northolt Underground Station
940GZZLUNKP	Northwick Park Underground Station
940GZZLUNOW	Northwood Underground Station
940GZZLUNWH	Northwood Hills Underground Station
940GZZLUNWY	North Wembley Underground Station
940GZZLUOAK	Oakwood Underground Station
940GZZLUODS	Old Street Underground Station
940GZZLUOSY	Osterley Underground Station
940GZZLUOVL	Oval Underground Station
940GZZLUOXC	Oxford Circus Underground Station
940GZZLUPAC	Paddington Underground Station
940GZZLUPAH	Paddington (H&C Line)-Underground
940GZZLUPCC	Piccadilly Circus Underground Station
940GZZLUPCO	Pimlico Underground Station
940GZZLUPKR	Park Royal Underground Station
940GZZLUPLW	Plaistow Underground Station
940GZZLUPNR	Pinner Underground Station
940GZZLUPRD	Preston Road Underground Station
940GZZLUPSG	Parsons Green Underground Station
940GZZLUPVL	Perivale Underground Station
940GZZLUPYB	Putney Bridge Underground Station
940GZZLUQBY	Queensbury Underground Station
940GZZLUQPS	Queen's Park Underground Station
940GZZLUQWY	Queensway Underground Station
940GZZLURBG	Redbridge Underground Station
940GZZLURGP	Regent's Park Underground Station
940GZZLURKW	Rickmansworth Underground Station
940GZZLURMD	Richmond Underground Station
940GZZLURSG	Ruislip Gardens Underground Station
940GZZLURSM	Ruislip Manor Underground Station
940GZZLURSP	Ruislip Underground Station
940GZZLURSQ	Russell Square Underground Station
940GZZLURVP	Ravenscourt Park Underground Station
940GZZLURVY	Roding Valley Underground Station
940GZZLURYL	Rayners Lane Underground Station
940GZZLURYO	Royal Oak Underground Station
940GZZLUSBC	Shepherd's Bush (Central) Underground Station
940GZZLUSBM	Shepherd's Bush Market Underground Station
940GZZLUSEA	South Ealing Underground Station
940GZZLUSFB	Stamford Brook Underground Station
940GZZLUSFS	Southfields Underground Station
940GZZLUSGN	Stepney Green Underground Station
940GZZLUSGP	Stonebridge Park Underground Station
940GZZLUSGT	Southgate Underground Station
940GZZLUSHH	South Harrow Underground Station
940GZZLUSJP	St. James's Park Underground Station
940GZZLUSJW	St. John's Wood Underground Station
940GZZLUSKS	South Kensington Underground Station
940GZZLUSKT	South Kenton Underground Station
940GZZLUSKW	Stockwell Underground Station
940GZZLUSNB	Snaresbrook Underground Station
940GZZLUSPU	St. Paul's Underground Station
940GZZLUSRP	South Ruislip Underground Station
940GZZLUSSQ	Sloane Square Underground Station
940GZZLUSTD	Stratford Underground Station
940GZZLUSTM	Stanmore Underground Station
940GZZLUSUH	Sudbury Hill Underground Station
940GZZLUSUT	Sudbury Town Underground Station
940GZZLUSVS	Seven Sisters Underground Station
940GZZLUSWC	Swiss Cottage Underground Station
940GZZLUSWF	South Woodford Underground Station
940GZZLUSWK	Southwark Underground Station
940GZZLUSWN	South Wimbledon Underground Station
940GZZLUTAW	Totteridge & Whetstone Underground Station
940GZZLUTBC	Tooting Bec Underground Station
940GZZLUTBY	Tooting Broadway Underground Station
940GZZLUTCR	Tottenham Court Road Underground Station
940GZZLUTFP	Tufnell Park Underground Station
940GZZLUTHB	Theydon Bois Underground Station
940GZZLUTMH	Tottenham Hale Underground Station
940GZZLUTMP	Temple Underground Station
940GZZLUTNG	Turnham Green Underground Station
940GZZLUTPN	Turnpike Lane Underground Station
940GZZLUTWH	Tower Hill Underground Station
940GZZLUUPB	Upminster Bridge Underground Station
940GZZLUUPK	Upton Park Underground Station
940GZZLUUPM	Upminster Underground Station
940GZZLUUPY	Upney Underground Station
940GZZLUUXB	Uxbridge Underground Station
940GZZLUVIC	Victoria Underground Station
940GZZLUVXL	Vauxhall Underground Station
940GZZLUWAF	Watford Underground Station
940GZZLUWBN	West Brompton Underground Station
940GZZLUWCY	White City Underground Station
940GZZLUWFN	West Finchley Underground Station
940GZZLUWHM	West Ham Underground Station
940GZZLUWHP	West Hampstead Underground Station
940GZZLUWHW	West Harrow Underground Station
940GZZLUWIG	Willesden Green Underground Station
940GZZLUWIM	Wimbledon Underground Station
940GZZLUWIP	Wimbledon Park Underground Station
940GZZLUWJN	Willesden Junction Underground Station
940GZZLUWKA	Warwick Avenue Underground Station
940GZZLUWKN	West Kensington Underground Station
940GZZLUWLA	Wood Lane Underground Station
940GZZLUWLO	Waterloo Underground Station
940GZZLUWOF	Woodford Underground Station
940GZZLUWOG	Wood Green Underground Station
940GZZLUWOP	Woodside Park Underground Station
940GZZLUWPL	Whitechapel Underground Station
940GZZLUWRP	West Ruislip Underground Station
940GZZLUWRR	Warren Street Underground Station
940GZZLUWSD	Wanstead Underground Station
940GZZLUWSM	Westminster Underground Station
940GZZLUWSP	Westbourne Park Underground Station
940GZZLUWTA	West Acton Underground Station
940GZZLUWWL	Walthamstow Central Underground Station
940GZZLUWYC	Wembley Central Underground Station
940GZZLUWYP	Wembley Park Underground Station
940GZZNEUGST	Nine Elms Underground Station`;
const facts = new Map(source.split('\n').map(line => {
  const [code, name, extra] = line.split('	');
  assert.ok(code && name && extra === undefined, `Invalid TfL test fixture line: ${line}`);
  return [code, name] as const;
}));
const expectedCodes = [...facts.keys()].sort();
const studyIds = expectedCodes.filter(code => code !== '940GZZLUPAH');
const order = (ids: Iterable<string>) => [...ids].sort();
const normalize = (name: string) => name.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  .replace(/['’‘]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// The contract requires different line qualifiers, not specific punctuation or
// wording. Map those four official locations to their unique public Stats names.
// Discriminators are independently chosen from the TfL route membership.
const qualified: Readonly<Record<string, readonly [base: string, any: RegExp, none: RegExp]>> = {
  '940GZZLUERB': ['Edgware Road', /\bbakerloo\b/, /\b(?:circle|district|metropolitan)\b/],
  '940GZZLUERC': ['Edgware Road', /\b(?:circle|district|metropolitan|hammersmith)\b/, /\bbakerloo\b/],
  '940GZZLUHSC': ['Hammersmith', /\b(?:h and c|hc|city|circle)\b/, /\b(?:district|dist|piccadilly|picc)\b/],
  '940GZZLUHSD': ['Hammersmith', /\b(?:district|dist|piccadilly|picc)\b/, /\b(?:h and c|hc|city)\b/],
};

function expectedNames(labels: readonly string[]): Map<string, string> {
  assert.equal(labels.length, studyIds.length);
  assert.equal(new Set(labels).size, studyIds.length, 'Stats must distinguish every station name');
  const unused = new Map(labels.map(label => [normalize(label), label]));
  assert.equal(unused.size, labels.length, 'Station display names must remain distinct when typed');
  const names = new Map<string, string>();
  for (const [code, official] of facts) {
    if (code === '940GZZLUPAH') continue;
    const pair = qualified[code];
    const base = normalize(pair?.[0] ?? official.replace(/(?: |-)?Underground(?: Station)?$/, ''));
    const options = [...unused].filter(([key]) => {
      if (pair) {
        if (!key.startsWith(`${base} `)) return false;
        const qualifier = key.slice(base.length + 1);
        return pair[1].test(qualifier) && !pair[2].test(qualifier);
      }
      return key === base || (code === '940GZZLUSBC' && key === 'shepherds bush');
    });
    assert.equal(options.length, 1, `${code} (${official}): expected one matching Stats name, got ${options.map(([, label]) => label).join(', ') || 'none'}`);
    const [key, label] = options[0];
    unused.delete(key);
    names.set(code, label);
  }
  assert.equal(unused.size, 0, 'Stats has names without a verified TfL location');
  return names;
}

function dueNew(state: Snapshot): string[] {
  return Object.entries(state.cards).filter(([, card]) => card.reps === 0 && card.last_review === undefined &&
    Date.parse(card.due) <= Date.parse(f.today.instant)).sort(([, a], [, b]) => Date.parse(a.due) - Date.parse(b.due))
    .map(([code]) => code);
}

function assertGrade(before: Snapshot, after: Snapshot, code: string) {
  const card = after.cards[code];
  assert.equal(before.cards[code]?.reps, 0, `${code}: expected an ungraded card`);
  assert.equal(card?.reps, 1, `${code}: expected one persisted grade`);
  assert.equal(card.last_review, f.today.instant, `${code}: persisted grade time`);
  assert.ok(Date.parse(card.due) > Date.parse(f.today.instant), `${code}: next review must be in the future`);
  assert.deepEqual(Object.keys(after.cards), Object.keys(before.cards), 'Grading changed enrollment');
  for (const [other, old] of Object.entries(before.cards)) {
    if (other !== code) assert.deepEqual(after.cards[other], old, `Grading ${code} changed ${other}`);
  }
  assert.deepEqual(after.reviewLog, [...before.reviewLog, f.today.instant], 'Grading must persist exactly one attempt');
  assert.deepEqual(after.reviewCountries, { ...before.reviewCountries, [before.reviewLog.length]: code },
    `${code}: persisted attempt attribution`);
  assert.deepEqual(after.retryQueue, [], 'Correct tour answers must not leave retries');
}

async function answerPrompt(page: Page, mode: Mode, code: string, name: string, before: string) {
  if (mode === 'name') {
    assert.deepEqual(await f.markers(page), [[code, { target: 'true' }]], `${name}: highlighted station must match stored schedule`);
    // The closed Lines dialog contains line names such as Victoria. Never exempt the quiz itself.
    const labels = page.getByText(name, { exact: true });
    assert.equal(await labels.filter({ visible: true }).count(), 0, `Name it must not display ${name}`);
    assert.equal(await page.locator('#trainer').getByText(name, { exact: true }).count(), 0, `Hidden answer in quiz: ${name}`);
    await f.answer(page).fill(name);
    assert.equal(await f.stored(page, mode), before, `Typing ${name} must not grade`);
    await page.keyboard.press('Enter');
  } else {
    await f.findPrompt(page, name); // Check the prompt against storage, not the other way round.
    assert.deepEqual(await f.markers(page), [], `${name}: Find it must not highlight the answer before a pick`);
    const control = f.confirm(page);
    if (await control.isVisible()) assert.ok(await control.isDisabled(), 'Confirm must not be enabled without a pick');
    await f.pick(page, code); // Native mouse click at the projected centre of the actual SVG circle.
    assert.deepEqual(await f.markers(page), [[code, { selected: 'true' }]], `${name}: the clicked dot must be tentative`);
    await f.findPrompt(page, name);
    assert.equal(await f.next(page).count(), 0, `Picking ${name} must not show feedback`);
    assert.equal(await f.stored(page, mode), before, `Picking ${name} must not save a grade before Confirm`);
    await control.click(); // Deliberate, separate native click on Confirm for every station.
  }
  await f.feedback(page, 'Correct', name);
  assert.deepEqual(await f.markers(page), [[code, { target: 'true' }]], `${name}: correct feedback must mark the exact station`);
}

async function assertIdle(page: Page, state: Snapshot) {
  await f.heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal(await page.getByRole('button', { name: /^Learn\b/ }).count(), 0, 'No more enrollment after all 271 stations');
  const firstDue = Object.values(state.cards).map(card => card.due).sort()[0];
  assert.ok(firstDue);
  assert.equal(await page.locator('time').getAttribute('datetime'), firstDue, 'Practice must show the next saved review');
}

async function completeDeck(page: Page, mode: Mode, names: ReadonlyMap<string, string>): Promise<Snapshot> {
  const other: Mode = mode === 'name' ? 'find' : 'name';
  const otherBytes = await f.stored(page, other);
  assert.equal(await f.stored(page, mode), null, `${mode} must begin without seeded progress`);
  let previous = f.readSnapshot(null);
  const graded = new Set<string>();
  const batches: number[] = [];
  while (graded.size < studyIds.length) {
    const count = Math.min(5, studyIds.length - graded.size);
    const label = graded.size ? `Learn ${count} more` : 'Learn 5 stations';
    await f.button(page, label).click();
    await f.stage(page, count).waitFor();
    const enrolled = await f.saved(page, mode);
    const added = Object.keys(enrolled.cards).filter(code => !Object.hasOwn(previous.cards, code));
    assert.equal(added.length, count, `${mode}: ${label} must enroll exactly ${count} new stations`);
    assert.equal(Object.keys(enrolled.cards).length, graded.size + count, 'Wrong enrollment total');
    for (const code of added) assert.ok(names.has(code) && !graded.has(code), `Unexpected enrollment: ${code}`);
    for (const [code, card] of Object.entries(previous.cards)) {
      assert.deepEqual(enrolled.cards[code], card, `New enrollment changed a previously graded card: ${code}`);
    }
    assert.deepEqual(enrolled.reviewLog, previous.reviewLog, 'Enrollment must not log a grade');
    assert.deepEqual(enrolled.reviewCountries, previous.reviewCountries, 'Enrollment must not add review attribution');
    assert.deepEqual(enrolled.retryQueue, [], 'New cards must not be retries');
    const ungraded = new Set(added);
    batches.push(count);

    for (let remaining = count; remaining > 0; --remaining) {
      await f.stage(page, remaining).waitFor();
      const raw = await f.stored(page, mode);
      assert.ok(raw, `Missing ${mode} enrollment`);
      const before = f.readSnapshot(raw);
      const due = dueNew(before);
      assert.deepEqual(order(due), order(ungraded), `${mode}: only the ungraded batch may be due`);
      const code = due[0];
      assert.ok(code && !graded.has(code), `${mode}: missing or duplicate prompt ${code}`);
      const name = names.get(code);
      assert.ok(name, `No TfL station for scheduled code ${code}`);
      await answerPrompt(page, mode, code, name, raw);
      previous = await f.saved(page, mode);
      assertGrade(before, previous, code);
      assert.equal(await f.stored(page, other), otherBytes, `Grading ${mode} changed the ${other} deck`);
      ungraded.delete(code);
      graded.add(code);
      // Next received genuine Chrome focus after the saved grade; don't refocus it from the test.
      await page.keyboard.press('Enter');
    }
    assert.equal(ungraded.size, 0);
  }
  assert.deepEqual(batches, [...Array<number>(54).fill(5), 1], `${mode}: expected a final batch of one`);
  assert.deepEqual(order(graded), studyIds);
  assert.deepEqual(order(Object.keys(previous.cards)), studyIds);
  assert.deepEqual(Object.values(previous.reviewCountries), [...graded], 'Expected all 271 attempts in the order played');
  assert.equal(previous.reviewLog.length, studyIds.length);
  await assertIdle(page, previous);
  return previous;
}

async function verifyStats(page: Page, state: Snapshot, names: ReadonlyMap<string, string>) {
  await f.heading(page, 'Stats').waitFor();
  assert.equal(await f.link(page, 'Stats').getAttribute('aria-current'), 'page');
  const table = f.statsTable(page);
  await f.visible(table, 'Missing the accessible Stations stats table');
  const rows = await table.locator('tbody tr').evaluateAll(rows => rows.map(row => ({
    name: row.querySelector('th[scope="row"]')?.textContent?.trim(),
    status: row.querySelector('td')?.textContent?.trim(),
    due: row.querySelector('time')?.getAttribute('datetime') ?? null,
  })));
  assert.equal(rows.length, studyIds.length);
  const actual = new Map(rows.map(({ name, status, due }) => [name, { status, due }]));
  assert.equal(actual.size, studyIds.length);
  let learning = 0;
  for (const [code, name] of names) {
    const card = state.cards[code];
    if (card) ++learning;
    assert.deepEqual(actual.get(name), { status: card ? 'Learning' : 'Not started', due: card?.due ?? null },
      `Stats row for ${name} (${code})`);
  }
  const summary = await page.locator('dl dt').evaluateAll(terms => Object.fromEntries(terms.map(term =>
    [term.textContent?.trim(), term.nextElementSibling?.textContent?.trim()])));
  for (const [label, value] of Object.entries({
    Total: studyIds.length, 'Not started': studyIds.length - learning, Learning: learning, Learnt: 0, 'Due now': 0,
  })) assert.equal(summary[label], String(value), `Stats total: ${label}`);
  const completed = page.getByRole('grid', { name: 'Completed reviews', exact: true });
  if (state.reviewLog.length) {
    const tile = completed.locator(`button[data-date="${f.today.day}"]`);
    assert.match(await tile.getAttribute('aria-label') ?? '', new RegExp(`\\b${state.reviewLog.length} attempts\\b`, 'i'));
  } else {
    assert.equal(await completed.count(), 0, 'The untouched deck must not show the other deck’s reviews');
  }
}

test('TfL fixture contains exactly 272 distinct station locations, including all split pairs', () => {
  assert.equal(source.split('\n').length, f.stationCount);
  assert.equal(facts.size, f.stationCount);
  for (const code of [...Object.keys(qualified), '940GZZLUPAC', '940GZZLUPAH', '940GZZNEUGST', '940GZZBPSUST', '940GZZLUBNK', '940GZZLUMMT']) {
    assert.ok(facts.has(code), `Missing independently sourced station ID ${code}`);
  }
  const samples: Record<string, string> = {
    '940GZZLUERB': 'Edgware Road (Bakerloo)', '940GZZLUERC': 'Edgware Road (Circle / District / H&C)',
    '940GZZLUHSC': 'Hammersmith (H&C)', '940GZZLUHSD': 'Hammersmith (District / Piccadilly)',
    '940GZZLUPAC': 'Paddington',
  };
  const labels = [...facts].filter(([code]) => code !== '940GZZLUPAH').map(([code, name]) => samples[code] ?? name.replace(/(?: |-)?Underground(?: Station)?$/, ''));
  const names = expectedNames(labels);
  assert.equal(names.get('940GZZLUPAC'), samples['940GZZLUPAC']);
  assert.equal(names.has('940GZZLUPAH'), false);
  assert.throws(() => expectedNames(labels.map(name => name === samples['940GZZLUPAC'] ? 'Paddington (Bakerloo)'  : name)), /one matching Stats name/);
});

test('London Station Practice: complete all 271 Name it and 271 Find it stations via the real DOM', { timeout: 600_000 }, async t => {
  await f.setup();
  t.after(f.teardown);
  const page = await f.open(t, { draw: 0.618, context: { viewport: { width: 1440, height: 1100 } } });
  await f.expectMode(page, 'name');
  await f.visible(f.svg(page), 'Missing the Tube map');
  assert.deepEqual(order(await f.mapCodes(page)), expectedCodes, 'Map must render each verified TfL station ID exactly once');
  assert.deepEqual(await f.storage(page), [null, null]);
  await f.link(page, 'Stats').click();
  const table = f.statsTable(page);
  await f.visible(table, 'Missing the Stations Stats table');
  const names = expectedNames(await table.getByRole('rowheader').allTextContents());
  await verifyStats(page, f.readSnapshot(null), names);
  await f.link(page, 'Practice').click();
  await f.noMapLabels(page, [...names.values()]);

  const name = await completeDeck(page, 'name', names);
  t.diagnostic('Name it: 271 unique grades, including the final batch of one');
  const nameBytes = await f.stored(page, 'name');
  await f.link(page, 'Stats').click();
  await verifyStats(page, name, names);
  await f.setMode(page, 'find');
  await verifyStats(page, f.readSnapshot(null), names);
  assert.deepEqual(await f.storage(page), [nameBytes, null], 'Stats must not change progress');
  await f.link(page, 'Practice').click();

  const find = await completeDeck(page, 'find', names);
  t.diagnostic('Find it: 271 unique station clicks and explicit confirmations');
  const finalBytes = await f.storage(page);
  assert.equal(finalBytes[0], nameBytes);
  await f.reload(page);
  await f.expectMode(page, 'find');
  await assertIdle(page, find);
  assert.deepEqual(await f.storage(page), finalBytes, 'Practice reload must preserve both snapshots exactly');
  await f.link(page, 'Stats').click();
  await f.heading(page, 'Stats').waitFor();
  await f.reload(page);
  await f.expectMode(page, 'find');
  await verifyStats(page, find, names);
  await f.setMode(page, 'name');
  await verifyStats(page, name, names);
  assert.deepEqual(await f.storage(page), finalBytes, 'Reload and deck switching must preserve both snapshots exactly');
});
