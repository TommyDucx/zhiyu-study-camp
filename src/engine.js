/* Zhiyu Study Camp — learning engine.
 *
 * A DOM-free, storage-free module. Rewards come from mastering individual
 * knowledge points. Opening a document or scrolling through it never grants
 * XP; only masterPoint does.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZYEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 4;
  const METRICS = new Set(['points', 'subjectsSeen', 'streakPeak', 'level']);
  const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
  const DAILY_POINT_TARGETS = Object.freeze([3, 6]);

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function toDate(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }

  function dayKey(value = new Date()) {
    const date = toDate(value);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function addDays(base, amount) {
    const date = new Date(`${base}T12:00:00`);
    date.setDate(date.getDate() + amount);
    return dayKey(date);
  }

  function asObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function normalizeId(value, limit = 600) {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : null;
  }

  function uniqueStrings(values) {
    return [...new Set(asArray(values).filter((value) => typeof value === 'string' && value.trim()))];
  }

  function createEngine(config) {
    const achievements = asArray(config && config.achievements);
    const rewards = asArray(config && config.rewards);
    const levels = asArray(config && config.levelNames);
    const subjects = new Set(asArray(config && config.subjects));
    if (!levels.length) throw new Error('Learning engine needs level names.');
    if (!subjects.size) throw new Error('Learning engine needs subject names.');

    const achievementIds = new Set(achievements.map((achievement) => achievement.id));
    const rewardsById = new Map(rewards.map((reward) => [reward.id, reward]));
    if (achievementIds.size !== achievements.length) throw new Error('Duplicate achievement id.');
    if (rewardsById.size !== rewards.length) throw new Error('Duplicate reward id.');
    for (const achievement of achievements) {
      if (!METRICS.has(achievement.metric)) {
        throw new Error(`Unknown achievement metric: ${achievement.metric}`);
      }
    }

    function defaultState(profileName = '本机访客') {
      return {
        version: VERSION,
        xp: 0,
        coins: 30,
        documents: {},
        points: {},
        checkins: {},
        daily: {},
        achievements: {},
        awarded: {},
        rewards: {},
        redemptions: [],
        transactions: [],
        profile: {
          name: profileName,
          bio: '把零散的学习，慢慢连成自己的星图。',
          theme: 'paper',
        },
        createdAt: new Date().toISOString(),
        lastLevel: 1,
      };
    }

    function normalize(raw) {
      const base = defaultState();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
      const state = { ...base, ...raw };
      state.version = VERSION;
      state.xp = Math.max(0, Number(state.xp) || 0);
      state.coins = Math.max(0, Number(state.coins) || 0);

      state.documents = {};
      for (const [id, value] of Object.entries(asObject(raw.documents))) {
        const key = normalizeId(id);
        if (!key) continue;
        const entry = asObject(value);
        state.documents[key] = {
          opens: Math.max(0, Number(entry.opens) || 0),
          lastOpen: typeof entry.lastOpen === 'string' ? entry.lastOpen : null,
          title: typeof entry.title === 'string' ? entry.title.slice(0, 160) : '',
          subject: subjects.has(entry.subject) ? entry.subject : '',
        };
      }

      state.points = {};
      for (const [id, value] of Object.entries(asObject(raw.points))) {
        const key = normalizeId(id, 700);
        if (!key) continue;
        const entry = asObject(value);
        const masteredAt = typeof entry.masteredAt === 'string' ? entry.masteredAt : null;
        if (!masteredAt) continue;
        state.points[key] = {
          documentPath: normalizeId(entry.documentPath) || '',
          headingId: normalizeId(entry.headingId, 300) || '',
          title: typeof entry.title === 'string' ? entry.title.slice(0, 200) : '',
          subject: subjects.has(entry.subject) ? entry.subject : '',
          masteredAt,
        };
      }

      state.checkins = {};
      for (const [day, value] of Object.entries(asObject(raw.checkins))) {
        if (!DATE_KEY.test(day)) continue;
        state.checkins[day] = { ts: asObject(value).ts || new Date().toISOString() };
      }

      state.daily = {};
      for (const [day, value] of Object.entries(asObject(raw.daily))) {
        if (!DATE_KEY.test(day)) continue;
        state.daily[day] = { points: uniqueStrings(asObject(value).points).map((id) => id.slice(0, 700)) };
      }

      state.achievements = {};
      for (const id of achievementIds) {
        if (typeof asObject(raw.achievements)[id] === 'string') {
          state.achievements[id] = raw.achievements[id];
        }
      }

      state.awarded = {};
      for (const [key, value] of Object.entries(asObject(raw.awarded))) {
        if (typeof value === 'string') state.awarded[key] = value;
      }

      state.rewards = {};
      for (const [id, value] of Object.entries(asObject(raw.rewards))) {
        if (rewardsById.has(id)) state.rewards[id] = Math.max(0, Number(value) || 0);
      }

      state.redemptions = asArray(raw.redemptions)
        .filter((entry) => entry && typeof entry === 'object')
        .slice(0, 120)
        .map((entry) => ({
          id: String(entry.id || ''),
          rewardId: String(entry.rewardId || ''),
          name: String(entry.name || ''),
          cost: Math.max(0, Number(entry.cost) || 0),
          ts: String(entry.ts || new Date().toISOString()),
        }));

      state.transactions = asArray(raw.transactions)
        .filter((entry) => entry && typeof entry === 'object')
        .slice(0, 240)
        .map((entry) => ({
          id: String(entry.id || ''),
          ts: String(entry.ts || new Date().toISOString()),
          label: String(entry.label || ''),
          xp: Number(entry.xp) || 0,
          coins: Number(entry.coins) || 0,
          balance: Number(entry.balance) || 0,
        }));

      const safeProfile = asObject(raw.profile);
      const displayName = String(safeProfile.name || '').trim().slice(0, 20) || base.profile.name;
      state.profile = {
        ...base.profile,
        ...safeProfile,
        name: displayName,
        bio: String(safeProfile.bio || base.profile.bio).slice(0, 80),
        theme: safeProfile.theme === 'dusk' ? 'dusk' : 'paper',
      };
      state.createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : base.createdAt;
      state.lastLevel = Math.max(1, Math.floor(Number(raw.lastLevel) || 1));
      return state;
    }

    function documentProgress(state, id) {
      state.documents = asObject(state.documents);
      if (!state.documents[id]) {
        state.documents[id] = { opens: 0, lastOpen: null, title: '', subject: '' };
      }
      return state.documents[id];
    }

    function daily(state, day = dayKey()) {
      state.daily = asObject(state.daily);
      if (!state.daily[day]) state.daily[day] = { points: [] };
      state.daily[day].points = asArray(state.daily[day].points);
      return state.daily[day];
    }

    function levelInfo(xp) {
      let level = 1;
      while (xp >= 50 * level * (level + 1) && level < 99) level += 1;
      const start = 50 * level * (level - 1);
      const next = 50 * level * (level + 1);
      return {
        level,
        start,
        next,
        current: xp - start,
        needed: next - start,
        percent: Math.min(100, ((xp - start) / (next - start)) * 100),
        name: levels[Math.min(level - 1, levels.length - 1)],
      };
    }

    function currentStreak(state, day = dayKey()) {
      let cursor = state.checkins[day] ? day : addDays(day, -1);
      let count = 0;
      while (state.checkins[cursor]) {
        count += 1;
        cursor = addDays(cursor, -1);
      }
      return count;
    }

    function bestStreak(state) {
      const days = Object.keys(state.checkins).sort();
      let best = 0;
      let run = 0;
      let previous = null;
      for (const day of days) {
        run = previous && addDays(previous, 1) === day ? run + 1 : 1;
        best = Math.max(best, run);
        previous = day;
      }
      return best;
    }

    function metrics(state) {
      const points = Object.values(state.points);
      const documents = new Set(points.map((entry) => entry.documentPath).filter(Boolean));
      return {
        masteredPoints: points.length,
        masteredDocuments: documents.size,
        subjectsSeen: new Set(points.map((entry) => entry.subject).filter(Boolean)).size,
        totalOpens: Object.values(state.documents).reduce((sum, entry) => sum + (Number(entry.opens) || 0), 0),
        streak: currentStreak(state),
        bestStreak: bestStreak(state),
        checkinDays: Object.keys(state.checkins).length,
      };
    }

    function quests(state, day = dayKey()) {
      const entry = daily(state, day);
      const checked = Boolean(state.checkins[day]);
      const points = entry.points.length;
      const three = points >= DAILY_POINT_TARGETS[0];
      const six = points >= DAILY_POINT_TARGETS[1];
      return {
        checkin: checked,
        points,
        three,
        six,
        allDone: checked && six,
        progress: [checked, three, six].filter(Boolean).length,
      };
    }

    function achievementValue(state, achievement) {
      const snapshot = metrics(state);
      switch (achievement.metric) {
        case 'points':
          return snapshot.masteredPoints;
        case 'subjectsSeen':
          return snapshot.subjectsSeen;
        case 'streakPeak':
          return Math.max(snapshot.streak, snapshot.bestStreak);
        case 'level':
          return levelInfo(state.xp).level;
        default:
          return 0;
      }
    }

    function transaction(state, label, xp, coins, at) {
      state.transactions = asArray(state.transactions);
      state.transactions.unshift({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        ts: toDate(at).toISOString(),
        label,
        xp,
        coins,
        balance: state.coins,
      });
      state.transactions = state.transactions.slice(0, 240);
    }

    function grant(state, key, xp, coins, label, at, effects) {
      if (state.awarded[key]) return false;
      state.awarded[key] = toDate(at).toISOString();
      state.xp += xp;
      state.coins += coins;
      transaction(state, label, xp, coins, at);
      if (effects) effects.push({ kind: 'reward', title: label, xp, coins });
      return true;
    }

    function evaluateAchievements(state, at, effects) {
      for (const achievement of achievements) {
        if (state.achievements[achievement.id]) continue;
        if (achievementValue(state, achievement) < achievement.target) continue;
        state.achievements[achievement.id] = toDate(at).toISOString();
        grant(state, `achievement:${achievement.id}`, achievement.xp, achievement.coins,
          `解锁成就 · ${achievement.name}`, at, null);
        if (effects) {
          effects.push({
            kind: 'achievement',
            title: `解锁成就 · ${achievement.name}`,
            text: `+${achievement.xp} XP · +${achievement.coins} 叶币`,
            xp: achievement.xp,
            coins: achievement.coins,
          });
        }
      }
    }

    function evaluateLevel(state, effects) {
      const info = levelInfo(state.xp);
      if (info.level <= (state.lastLevel || 1)) return;
      state.lastLevel = info.level;
      if (effects) {
        effects.push({
          kind: 'level',
          title: `营地升至 LV.${info.level}`,
          text: `获得新称号「${info.name}」，继续向下一座岛屿出发。`,
        });
      }
    }

    function settleDaily(state, at, effects) {
      const day = dayKey(at);
      const entry = daily(state, day);
      if (entry.points.length >= DAILY_POINT_TARGETS[0]) {
        grant(state, `quest:points3:${day}`, 30, 10, '今日航线 · 掌握三个知识点', at, effects);
      }
      if (entry.points.length >= DAILY_POINT_TARGETS[1]) {
        grant(state, `quest:points6:${day}`, 25, 8, '今日航线 · 掌握六个知识点', at, effects);
      }
      if (state.checkins[day] && entry.points.length >= DAILY_POINT_TARGETS[1]) {
        grant(state, `quest:all:${day}`, 40, 15, '今日全航线完成', at, effects);
      }
      evaluateAchievements(state, at, effects);
      evaluateLevel(state, effects);
    }

    function result(ok, effects, reason) {
      return { ok, effects: effects || [], reason };
    }

    function openDocument(state, options) {
      const input = asObject(options);
      const id = normalizeId(input.documentId);
      const at = toDate(input.at);
      if (!id) return result(false, [{ kind: 'info', title: '无法打开资料', text: '资料路径为空。' }], 'invalid-document');
      const entry = documentProgress(state, id);
      entry.opens += 1;
      entry.lastOpen = at.toISOString();
      if (input.title) entry.title = String(input.title).slice(0, 160);
      if (subjects.has(input.subject)) entry.subject = input.subject;
      return result(true, []);
    }

    function masterPoint(state, options) {
      const input = asObject(options);
      const pointId = normalizeId(input.pointId, 700);
      const at = toDate(input.at);
      if (!pointId) return result(false, [{ kind: 'info', title: '无法记录掌握', text: '知识点 ID 为空。' }], 'invalid-point');
      if (state.points[pointId]) {
        return result(false, [{ kind: 'info', title: '这个知识点已经掌握', text: '它已经在你的知识星图里亮着了。' }], 'already-mastered');
      }
      state.points[pointId] = {
        documentPath: normalizeId(input.documentPath) || '',
        headingId: normalizeId(input.headingId, 300) || '',
        title: String(input.title || '未命名知识点').slice(0, 200),
        subject: subjects.has(input.subject) ? input.subject : '',
        masteredAt: at.toISOString(),
      };
      const dayEntry = daily(state, dayKey(at));
      if (!dayEntry.points.includes(pointId)) dayEntry.points.push(pointId);
      const effects = [];
      grant(state, `point:${pointId}`, 10, 3, `掌握知识点 · ${state.points[pointId].title}`, at, effects);
      settleDaily(state, at, effects);
      return result(true, effects);
    }

    function checkIn(state, options) {
      const at = toDate(options && options.at);
      const day = dayKey(at);
      if (state.checkins[day]) {
        return result(false, [{ kind: 'info', title: '今天已经打过卡', text: '明天再来，让营火继续亮着。' }], 'already-checked-in');
      }
      const effects = [];
      state.checkins[day] = { ts: at.toISOString() };
      grant(state, `checkin:${day}`, 20, 10, '今日打卡成功', at, effects);
      settleDaily(state, at, effects);
      return result(true, effects);
    }

    function openChest(state, options) {
      const at = toDate(options && options.at);
      const day = dayKey(at);
      const current = quests(state, day);
      if (!current.allDone) {
        return result(false, [{
          kind: 'info',
          title: '宝箱还没有响应',
          text: `完成今日航线上的全部 3 项委托后，宝箱就会亮起。还差 ${3 - current.progress} 项。`,
        }], 'chest-locked');
      }
      const effects = [];
      const awarded = grant(state, `chest:${day}`, 20, 10, '开启今日战利品宝箱', at, effects);
      if (!awarded) {
        return result(false, [{ kind: 'info', title: '今日宝箱已经开过', text: '里面的战利品已经收入账中，明天再战。' }], 'chest-opened');
      }
      evaluateAchievements(state, at, effects);
      evaluateLevel(state, effects);
      return result(true, effects);
    }

    function redeem(state, options) {
      const reward = rewardsById.get(options && options.rewardId);
      const at = toDate(options && options.at);
      if (!reward) {
        return result(false, [{ kind: 'info', title: '奖励不存在', text: '这件奖励已从补给站下架。' }], 'unknown-reward');
      }
      const count = Number(state.rewards[reward.id] || 0);
      if (count && !reward.repeat) {
        return result(false, [{ kind: 'info', title: '已经拥有这件奖励', text: '装扮已自动生效，无需重复兑换。' }], 'already-owned');
      }
      if (state.coins < reward.cost) {
        return result(false, [{
          kind: 'info',
          title: '叶币还不够',
          text: `还差 ${reward.cost - state.coins} 叶币，完成今日航线可以继续积累。`,
        }], 'insufficient-coins');
      }
      state.coins -= reward.cost;
      state.rewards[reward.id] = count + 1;
      state.redemptions = asArray(state.redemptions);
      state.redemptions.unshift({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        rewardId: reward.id,
        name: reward.name,
        cost: reward.cost,
        ts: at.toISOString(),
      });
      state.redemptions = state.redemptions.slice(0, 120);
      transaction(state, `兑换 · ${reward.name}`, 0, -reward.cost, at);
      const effects = [{
        kind: 'reward',
        title: `兑换成功 · ${reward.name}`,
        text: reward.id === 'break' ? '现在，去兑现一次认真的休息吧。' : '新装扮已经送入营地。',
        xp: 0,
        coins: -reward.cost,
      }];
      evaluateAchievements(state, at, effects);
      evaluateLevel(state, effects);
      return result(true, effects);
    }

    function reconcile(state, options) {
      const at = toDate(options && options.at);
      const effects = [];
      evaluateAchievements(state, at, effects);
      evaluateLevel(state, effects);
      return result(true, effects);
    }

    function snapshot(state) {
      const info = levelInfo(state.xp);
      const computed = metrics(state);
      return {
        ...computed,
        level: info,
        xp: state.xp,
        coins: state.coins,
        quests: quests(state),
        achievements: Object.fromEntries(
          achievements.map((achievement) => {
            const value = achievementValue(state, achievement);
            return [achievement.id, {
              value,
              target: achievement.target,
              unlocked: Boolean(state.achievements[achievement.id]),
            }];
          })
        ),
      };
    }

    return Object.freeze({
      version: VERSION,
      defaultState,
      normalize,
      daily,
      quests,
      levelInfo,
      metrics,
      achievementValue,
      currentStreak,
      bestStreak,
      openDocument,
      masterPoint,
      checkIn,
      openChest,
      redeem,
      reconcile,
      snapshot,
    });
  }

  return Object.freeze({ createEngine, dayKey, addDays, DAILY_POINT_TARGETS });
});
