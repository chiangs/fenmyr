import { chatOpen, freshChat, landedHome, landedOnPerch, pill, pose, type Smoke, send, until } from './kit.ts';

// /timer: parsing, ready-made timers in the menu, the chip, the two-minute warning, the finish, stop, how its glow, her faces and
// her confetti follow it, and timers from plain sentences
export async function timers(t: Smoke) {
  const { page } = t;
  const parse = (a: string) => page.evaluate(a => JSON.stringify(window.__fenmyr.parseTimer(a)), a),
    state = () =>
      page.evaluate(() => {
        const tm = window.__fenmyr.timerState();
        return {
          t: tm && { m: tm.secs / 60, p: tm.purpose, w: tm.warned },
          chip: !window.__t.el('#timerChip').hidden,
          saved: !!localStorage.getItem('fenmyr:timer'),
          confetti: document.querySelectorAll('.confetti').length,
          calm: !!window.myraCalm,
        };
      }),
    // move the running timer's end, then let it notice
    endIn = (ms: number) =>
      page.evaluate(ms => {
        const tm = window.__fenmyr.timerState();
        if (tm) tm.end = Date.now() + ms;
        window.__fenmyr.timerCheck();
      }, ms);
  const parsed: string[] = [];
  for (const q of [
    '25',
    '1h30 draft',
    '90 deep work',
    'abc',
    '0',
    '1 min 1 sec tea',
    '69 seconds',
    '2m10s',
    '1h 5m 3s',
    '25write',
  ])
    parsed.push(await parse(q));
  await page.click('#mPill');
  await page.fill('#mcInput', '/timer');
  await until(t, () => document.querySelector('.slash-menu button'));
  const presets = await page.evaluate(() =>
    window.__t
      .all('.slash-menu button')
      .map(b => b.textContent)
      .join('|'),
  );
  await page.keyboard.press('Escape');
  await send(t, '/timer 25 write the intro', () => window.__fenmyr.timerState());
  const a = await state();
  await endIn(119000);
  const w = await state();
  await endIn(-1000);
  const d = await state();
  await send(t, '/timer 10', () => window.__fenmyr.timerState());
  await send(t, '/timer stop', () => !window.__fenmyr.timerState());
  const s = await state();
  t.checkAll('timer', {
    parse:
      parsed.join('|') ===
      [
        '{"secs":1500,"purpose":""}',
        '{"secs":5400,"purpose":"draft"}',
        '{"secs":5400,"purpose":"deep work"}',
        'null',
        'null',
        '{"secs":61,"purpose":"tea"}',
        '{"secs":69,"purpose":""}',
        '{"secs":130,"purpose":""}',
        '{"secs":3903,"purpose":""}',
        'null',
      ].join('|'),
    presets: /15 min break/.test(presets) && /50 min focus/.test(presets) && /5 min breather/.test(presets),
    started: !!a.t && a.t.m === 25 && a.t.p === 'write the intro' && a.chip && a.saved,
    warned: !!w.t && w.t.w === true,
    finished: d.t === null && !d.chip && !d.saved && (d.confetti > 0 || d.calm),
    stopped: s.t === null && !s.chip,
  });
  await freshChat(t);
  await timerLook(t, endIn);
  await timerWords(t);
  await timerEnd(t);
}

// /tim then Enter picks /timer and lists the ready-made timers at once; the end of a timer glows red (work) or green
// (a break) until dismissed; the chip pulses in the last two minutes
async function timerLook(t: Smoke, endIn: (ms: number) => Promise<void>) {
  const { page } = t;
  const glow = () => page.evaluate(() => window.__t.el('#mPill').className.match(/glow-(red|green)/)?.[1] || ''),
    finish = async (cmd: string, kind?: 'break' | 'focus') => {
      await send(t, cmd, () => window.__fenmyr.timerState());
      await page.evaluate(k => {
        const tm = window.__fenmyr.timerState();
        if (!tm) return;
        if (k) tm.kind = k;
        tm.end = Date.now() - 1000;
        window.__fenmyr.timerCheck();
      }, kind);
      // a timer whose kind the words don't settle waits for the stand-in's answer before the glow
      await until(t, () => /glow-(red|green)/.test(window.__t.el('#mPill').className));
      return glow();
    },
    pill = () => page.evaluate(() => window.__t.click('#mPill')),
    sighs = () => until(t, () => window.__fenmyr.currentPose() === 'sigh');
  await chatOpen(t, true);
  await page.fill('#mcInput', '/tim');
  await until(t, () => document.querySelector('.slash-menu button'));
  await page.keyboard.press('Enter');
  await until(t, () => window.__t.all('.slash-menu button').some(b => b.dataset.key?.startsWith('/timer ')));
  const picked = await page.evaluate(() => ({
    val: window.__t.field('#mcInput').value,
    keys: window.__t
      .all('.slash-menu button')
      .map(b => b.dataset.key)
      .join('|'),
  }));
  await page.keyboard.press('Escape');
  await page.fill('#mcInput', '');
  const custom = await finish('/timer 10 write the intro'),
    brk = await finish('/timer 15 break'),
    breakEndPose = await pose(t),
    breather = await finish('/timer 5 breather');
  // sleeps on purpose: a focus timer's end brings her sigh 3.6 s later, and the check is that a break's end brings none
  await page.waitForTimeout(3800);
  const breakNoSigh = await pose(t);
  await send(t, '/timer 15 break');
  const sleepyPose = await pose(t);
  await send(t, '/timer stop');
  const focus = await finish('/timer 50 focus');
  await sighs();
  const sighPose = await pose(t);
  await pill();
  const sighCleared = await pose(t);
  await chatOpen(t, true);
  const ai = await finish('/timer 10 coffee with Sam', 'break');
  await pill();
  const cleared = await glow();
  await send(t, '/timer 10', () => window.__fenmyr.timerState());
  await endIn(90000);
  const soon = await page.evaluate(() => window.__t.el('#mPill').classList.contains('hurry')),
    shookPose = await pose(t);
  await send(t, '/timer stop');
  t.checkAll('timerUx', {
    picksTimer: picked.val === '/timer ' && picked.keys === '/timer 15 break|/timer 50 focus|/timer 5 breather',
    customRed: custom === 'red',
    breakGreen: brk === 'green' && breather === 'green',
    focusRed: focus === 'red',
    aiBreakGreen: ai === 'green',
    clears: cleared === '',
    hurries: soon,
    shook: shookPose === 'shook',
    sleepy: sleepyPose === 'sleepy',
    breakEndsNormal: breakEndPose === null && breakNoSigh === null,
    sighs: sighPose === 'sigh',
    sighClears: sighCleared === null,
  });
  await freshChat(t);
}

// plain sentences start timers locally (with thinking on or off): exactly the time said, with the purpose, and stop /
// status; the model learns it from the sentence
async function timerWords(t: Smoke) {
  const { page } = t;
  const requests = await page.evaluate(() =>
    [
      'set a timer for 2 minutes 10 seconds for tea',
      'give me a 69 second timer',
      'can you start a 25 minute timer for the intro?',
      'remind me in 20 minutes to stretch',
      'set a timer for half an hour',
      'cancel my timer',
      'what is the timer',
      'I have 3 items to sort',
    ]
      .map(q => JSON.stringify(window.__fenmyr.timerRequest(q)))
      .join('|'),
  );
  await chatOpen(t, true);
  await send(t, 'could you set a timer for 2 minutes 10 seconds for tea?', () => window.__fenmyr.timerState());
  const set = await page.evaluate(() => {
    const tm = window.__fenmyr.timerState();
    return (
      tm && { secs: tm.secs, purpose: tm.purpose, chip: `${window.__t.text('#tcTime')} ${window.__t.text('#tcWhat')}` }
    );
  });
  await send(t, 'please cancel my timer', () => !window.__fenmyr.timerState());
  const gone = await page.evaluate(() => window.__fenmyr.timerState() === null);
  await page.evaluate(() => {
    window.__t.el('#myra').classList.remove('chat');
    window.__t.el('#mcInput').blur();
  });
  t.checkAll('timerWords', {
    requests:
      requests ===
      '{"secs":130,"purpose":"tea"}|{"secs":69,"purpose":""}|{"secs":1500,"purpose":"the intro"}|{"secs":1200,"purpose":"stretch"}|{"secs":1800,"purpose":""}|{"stop":true}|null|null',
    set: !!set && set.secs === 130 && set.purpose === 'tea' && /^2:1\d tea$/.test(set.chip),
    cancel: gone,
  });
}

// the end of a timer glows once and never flips (red then green); a break by its words is green at once; confetti comes out of Myra wherever she is
async function timerEnd(t: Smoke) {
  const { page } = t;
  // every glow the button showed from now on, in order, and for how long to watch
  const watch = () =>
    page.evaluate(() => {
      const pill = window.__t.el('#mPill'),
        glow = () => pill.className.match(/glow-(red|green)/)?.[1] || 'none',
        seen = [glow()];
      window.__glows = seen;
      new MutationObserver(() => {
        if (glow() !== seen.at(-1)) seen.push(glow());
      }).observe(pill, { attributes: true, attributeFilter: ['class'] });
    });
  const glows = async () => (await page.evaluate(() => window.__glows ?? [])).filter(g => g !== 'none');
  const finish = async (cmd: string) => {
    await chatOpen(t, true);
    await send(t, cmd, () => window.__fenmyr.timerState());
    // starting a timer puts out the glow the last one left
    await watch();
    await page.evaluate(() => {
      window.__t.el('#myra').classList.remove('chat');
      const tm = window.__fenmyr.timerState();
      if (tm) tm.end = Date.now() - 1000;
      window.__fenmyr.timerCheck();
    });
  };
  const glowing = () => until(t, () => /glow-(red|green)/.test(window.__t.el('#mPill').className));
  await pill(t);
  await page.evaluate(() => {
    if (window.__fenmyr.perched()) window.__t.click('#mcClose');
  });
  // a timer that has ended and not yet got its glow (the model's line, or the rules at 2.5 s, decide it) loses it to the
  // next timer started: the glow below must not turn red when the old one's moment comes
  await page.evaluate(() => {
    window.__timerLineStub = () => new Promise(res => setTimeout(() => res({ say: 'ok', kind: 'focus' }), 2000));
  });
  await finish('/timer 10 write the intro');
  // the model's line for the finish arrives late and calls it a break
  await page.evaluate(() => {
    window.__timerLineStub = () => new Promise(res => setTimeout(() => res({ say: 'ok', kind: 'break' }), 900));
  });
  await finish('/timer 10 write the intro');
  await glowing();
  // sleeps on purpose: with no word from the model the rules decide at 2.5 s, and they must not turn the glow red over its green
  await page.waitForTimeout(2800);
  const late = await glows();
  await pill(t);
  await page.evaluate(() => {
    window.__timerLineStub = null;
  });
  await finish('/timer 10 quick break');
  await glowing();
  const quick = await glows();
  await finish('/timer 10 write the intro');
  await glowing();
  // sleeps on purpose: the rules would decide at 2.5 s if the stand-in's answer hadn't, and a second decision must not flip the glow
  await page.waitForTimeout(2800);
  const plain = await glows();
  await pill(t);
  await page.evaluate(() => {
    window.__t.el('#myra').classList.add('chat');
    window.__fenmyr.perchGoo(true);
  });
  await landedOnPerch(t);
  const conf = await page.evaluate(() => {
    window.__fenmyr.playAnim('party', false);
    const c = window.__t.all('.confetti')[0],
      s = window.__t.el('#gooSlot').getBoundingClientRect(),
      m = window.__t.el('#myra').getBoundingClientRect();
    return c
      ? {
          dx: Math.abs(parseFloat(c.style.left) - (s.left + s.width / 2 - m.left)),
          dy: Math.abs(parseFloat(c.style.top) - (s.top + s.height * 0.45 - m.top)),
        }
      : null;
  });
  await page.evaluate(() => {
    window.__t.el('#myra').classList.remove('chat');
    window.__fenmyr.perchGoo(false);
    window.__fenmyr.stopAnim();
  });
  await landedHome(t);
  t.checkAll('timerEnd', {
    noFlash: !late.includes('red') && late.at(-1) === 'green',
    quickBreak: quick[0] === 'green',
    ruleFallback: plain.at(-1) === 'red' && !plain.includes('green'),
    confettiFollows: !!conf && conf.dx < 2 && conf.dy < 2,
  });
}
