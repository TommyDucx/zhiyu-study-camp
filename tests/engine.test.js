const test = require('node:test');
const assert = require('node:assert/strict');

const data = require('../src/data.js');
const { createEngine, dayKey, addDays } = require('../src/engine.js');

const engine = createEngine({
  achievements: data.ACHIEVEMENTS,
  rewards: data.REWARDS,
  levelNames: data.LEVEL_NAMES,
  subjects: data.REVIEW_SUBJECTS,
});

const at = (day = 22, hour = 10) => new Date(2026, 10, day, hour, 0, 0);
const point = (index, subject = '数学') => ({
  pointId: `point-${subject}-${index}`,
  documentPath: `${subject}/资料.html`,
  headingId: `h-${index}`,
  title: `知识点 ${index}`,
  subject,
  at: at(),
});

function fresh() {
  return engine.defaultState('测试学员');
}

test('new state starts with a starter balance and no mastered points', () => {
  const state = fresh();
  const snapshot = engine.snapshot(state);
  assert.equal(snapshot.xp, 0);
  assert.equal(snapshot.coins, 30);
  assert.equal(snapshot.level.level, 1);
  assert.equal(snapshot.masteredPoints, 0);
  assert.equal(snapshot.quests.points, 0);
});

test('opening a document records an open but never grants XP', () => {
  const state = fresh();
  const result = engine.openDocument(state, {
    documentId: '数学/资料/知识点.html',
    title: '知识点',
    subject: '数学',
    at: at(),
  });
  assert.equal(result.ok, true);
  assert.equal(state.documents['数学/资料/知识点.html'].opens, 1);
  assert.equal(state.xp, 0);
  assert.equal(state.coins, 30);
  assert.deepEqual(result.effects, []);
});

test('mastering the first point grants point and first-achievement rewards', () => {
  const state = fresh();
  const result = engine.masterPoint(state, point(1));
  assert.equal(result.ok, true);
  assert.equal(state.xp, 20, '10 point + 10 first achievement');
  assert.equal(state.coins, 36, '3 point + 3 achievement');
  assert.ok(state.points['point-数学-1']);
  assert.ok(state.achievements.first);
  assert.deepEqual(engine.daily(state, dayKey(at())).points, ['point-数学-1']);
});

test('mastering the same point twice is idempotent', () => {
  const state = fresh();
  engine.masterPoint(state, point(1));
  const xp = state.xp;
  const coins = state.coins;
  const again = engine.masterPoint(state, point(1));
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already-mastered');
  assert.equal(state.xp, xp);
  assert.equal(state.coins, coins);
});

test('three mastered points complete the first daily quest only once', () => {
  const state = fresh();
  engine.masterPoint(state, point(1));
  engine.masterPoint(state, point(2));
  engine.masterPoint(state, point(3));
  assert.equal(engine.quests(state, dayKey(at())).three, true);
  assert.equal(state.xp, 70);
  assert.equal(state.coins, 52);
  const repeat = engine.masterPoint(state, point(3));
  assert.equal(repeat.ok, false);
  assert.equal(state.xp, 70);
});

test('six points plus check-in and chest complete the daily route', () => {
  const state = fresh();
  for (let index = 1; index <= 6; index += 1) engine.masterPoint(state, point(index));
  assert.equal(state.xp, 125, '6 points + first + three + six rewards');
  assert.equal(engine.quests(state, dayKey(at())).six, true);
  assert.equal(engine.quests(state, dayKey(at())).allDone, false);

  const checked = engine.checkIn(state, { at: at() });
  assert.equal(checked.ok, true);
  assert.equal(state.xp, 185);
  assert.equal(state.coins, 94);
  assert.equal(engine.quests(state, dayKey(at())).allDone, true);

  const opened = engine.openChest(state, { at: at() });
  assert.equal(opened.ok, true);
  assert.equal(state.xp, 205);
  assert.equal(state.coins, 104);
  const again = engine.openChest(state, { at: at() });
  assert.equal(again.ok, false);
});

test('daily chest stays locked before all three quests are complete', () => {
  const state = fresh();
  engine.masterPoint(state, point(1));
  engine.masterPoint(state, point(2));
  const locked = engine.openChest(state, { at: at() });
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'chest-locked');
});

test('streak is calculated across consecutive calendar days', () => {
  const state = fresh();
  engine.checkIn(state, { at: at(20) });
  engine.checkIn(state, { at: at(21) });
  engine.checkIn(state, { at: at(22) });
  assert.equal(engine.currentStreak(state, dayKey(at(22))), 3);
  assert.equal(engine.bestStreak(state), 3);
  assert.ok(state.achievements.streak3);
});

test('mastering one point in five subjects unlocks the subject achievement', () => {
  const state = fresh();
  const subjects = ['语文', '数学', '物理', '化学', '生物'];
  subjects.forEach((subject, index) => {
    engine.masterPoint(state, point(index + 1, subject));
  });
  assert.equal(engine.metrics(state).subjectsSeen, 5);
  assert.ok(state.achievements.collector);
});

test('rewards enforce balance, duplicate ownership and repeatable items', () => {
  const state = fresh();
  state.coins = 500;
  const first = engine.redeem(state, { rewardId: 'frame', at: at() });
  assert.equal(first.ok, true);
  assert.equal(state.coins, 440);
  assert.equal(state.redemptions.length, 1);
  assert.equal(state.transactions[0].coins, -60);

  const duplicate = engine.redeem(state, { rewardId: 'frame', at: at() });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'already-owned');

  engine.redeem(state, { rewardId: 'break', at: at() });
  engine.redeem(state, { rewardId: 'break', at: at() });
  assert.equal(state.rewards.break, 2);

  state.coins = 0;
  const poor = engine.redeem(state, { rewardId: 'dusk', at: at() });
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'insufficient-coins');
});

test('normalization rejects unfinished points and de-duplicates daily points', () => {
  const state = engine.normalize({
    xp: -10,
    coins: '12',
    points: {
      good: { documentPath: '数学/资料.html', title: '已掌握', subject: '数学', masteredAt: '2026-11-22T02:00:00.000Z' },
      bad: { documentPath: '数学/资料.html', title: '没有时间', subject: '数学' },
    },
    daily: {
      '2026-11-22': { points: ['good', 'good', 'bad'] },
      nonsense: { points: ['good'] },
    },
    profile: { name: '  ', theme: 'neon' },
  });
  assert.equal(state.xp, 0);
  assert.equal(state.coins, 12);
  assert.ok(state.points.good);
  assert.equal(state.points.bad, undefined);
  assert.deepEqual(state.daily['2026-11-22'].points, ['good', 'bad']);
  assert.equal(Object.hasOwn(state.daily, 'nonsense'), false);
  assert.equal(state.profile.name, '本机访客');
  assert.equal(state.profile.theme, 'paper');
});

test('levels use a quadratic curve and expose progress within the current level', () => {
  assert.equal(engine.levelInfo(99).level, 1);
  assert.equal(engine.levelInfo(100).level, 2);
  assert.equal(engine.levelInfo(300).level, 3);
  const info = engine.levelInfo(150);
  assert.equal(info.level, 2);
  assert.equal(info.current, 50);
  assert.equal(info.needed, 200);
  assert.equal(data.LEVEL_NAMES[0], '新芽');
});

test('point IDs are isolated per document and daily counts stay unique', () => {
  const state = fresh();
  engine.masterPoint(state, { ...point(1), pointId: 'doc-a::h1' });
  engine.masterPoint(state, { ...point(1), pointId: 'doc-b::h1' });
  assert.equal(engine.metrics(state).masteredPoints, 2);
  assert.equal(engine.metrics(state).masteredDocuments, 1);
  assert.deepEqual(engine.daily(state, dayKey(at())).points, ['doc-a::h1', 'doc-b::h1']);
});

test('dayKey is local-calendar based and addDays crosses month boundaries', () => {
  assert.equal(dayKey(new Date(2026, 10, 22, 23, 59)), '2026-11-22');
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
});
