// Sync: git pull from a button (top bar) or a key (F5 / Ctrl+R), plus the
// repository state in the status bar. A service plugin: no screen of its own.
//
// Auto update: every few minutes `git fetch`; if the remote moved ahead and
// the local branch has nothing of its own, `git pull --ff-only` follows.
// Toggle from the status bar or the palette (stored in localStorage).

const AUTO_KEY = 'lb.sync.auto';          // 'off' turns auto update off
const MINUTES_KEY = 'lb.sync.minutes';    // check interval, 1..60 (default 5)
const FIRST_CHECK_MS = 8000;              // let the first screen settle first

export default {
  activate(app) {
    const { h, icon, ICONS, fmt } = app.ui;
    let pulling = false;
    let checking = false;
    let last = null;
    let smoke = false;
    let lastCheck = 0;
    let fetchError = null;
    let failedUpstream = null; // an auto pull failed for this remote head: don't retry until it moves

    const autoOn = () => localStorage.getItem(AUTO_KEY) !== 'off';
    const minutes = () => {
      const n = Math.round(Number(localStorage.getItem(MINUTES_KEY)));
      return Number.isFinite(n) && n >= 1 && n <= 60 ? n : 5;
    };
    const hhmm = (t) => new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });

    const dot = h('span.sync-dot');
    const label = h('span.sync-label', '確認中…');
    const pill = h('div.sync-pill', { title: 'リポジトリの状態' }, dot, label);
    const btnIcon = icon(ICONS.pull, { size: 16 });
    const btn = h('button.btn.btn-accent.sync-btn', { type: 'button', title: 'git pull で最新にする (F5 / Ctrl+R)', onclick: () => pull() },
      btnIcon, h('span', '最新にする'));
    app.slots.add('topbar', h('div.sync', pill, btn), { order: 10 });

    const branchEl = h('span.status-item', icon('M6 3v12|M18 9a3 3 0 1 0 0-6a3 3 0 0 0 0 6z|M6 21a3 3 0 1 0 0-6a3 3 0 0 0 0 6z|M18 9a9 9 0 0 1-9 9', { size: 13 }), '—');
    const autoEl = h('button.status-item.sync-auto', { type: 'button', onclick: () => setAuto(!autoOn()) });
    app.slots.add('status-right', branchEl, { order: 20 });
    app.slots.add('status-right', autoEl, { order: 30 });

    function drawAuto() {
      const on = autoOn();
      autoEl.classList.toggle('on', on);
      autoEl.textContent = on
        ? `自動更新 ${minutes()}分${lastCheck ? ` · ${hhmm(lastCheck)} 確認` : ''}`
        : '自動更新オフ';
      autoEl.title = [
        on ? `${minutes()} 分ごとに git fetch し、更新があれば自動で pull（fast-forward のみ）します。` : '自動更新は止まっています。',
        fetchError ? `前回の fetch に失敗: ${fetchError}` : '',
        'クリックでオン／オフ',
      ].filter(Boolean).join('\n');
    }

    async function refresh() {
      try {
        const s = await app.git.status();
        last = s;
        app.bus.emit('git:status', s);
        draw(s);
      } catch (e) {
        draw({ available: false, error: e.message });
      }
      drawAuto();
    }

    function draw(s) {
      pill.className = 'sync-pill';
      if (!s.available) {
        pill.classList.add('off');
        label.textContent = 'git なし';
        branchEl.lastChild.textContent = '—';
        return;
      }
      branchEl.lastChild.textContent = ` ${s.branch} @ ${s.head}`;
      branchEl.title = s.lastSubject ? `最新コミット: ${s.lastSubject}` : '';
      if (s.behind) {
        pill.classList.add('behind');
        label.textContent = `${s.behind} 件遅れ`;
        pill.title = `追跡先より ${s.behind} コミット遅れています${lastCheck ? `（${hhmm(lastCheck)} に fetch した時点）` : '（最後に fetch した時点）'}`;
        if (s.ahead) pill.title += `\nローカルにも ${s.ahead} コミットあり、分岐しているため自動 pull はしません`;
      } else if (s.ahead) {
        pill.classList.add('ahead');
        label.textContent = `${s.ahead} 件先行`;
        pill.title = 'ローカルに未プッシュのコミットがあります';
      } else {
        pill.classList.add('ok');
        label.textContent = s.behind === null ? '追跡先なし' : '同期済み';
        pill.title = s.lastAt ? `最新コミット ${fmt.dateTime(s.lastAt)}` : '';
      }
      if (s.dirty) pill.title += `\n未コミットの変更 ${s.dirty} 件`;
      if (failedUpstream && failedUpstream === s.upstream) pill.title += '\n自動 pull に失敗したため、この更新は手動で取り込んでください';
    }

    async function pull({ auto = false } = {}) {
      if (pulling) return;
      pulling = true;
      btn.disabled = true;
      btn.classList.add('busy');
      app.bus.emit('git:pulling', true);
      const before = app.data.peek('letters');
      const known = new Set((before?.letters || []).map((l) => l.key));
      try {
        const r = await app.git.pull();
        if (!r.ok) {
          if (auto) failedUpstream = last?.upstream || null;
          app.toast(auto ? '自動更新: git pull できませんでした' : 'git pull できませんでした', {
            kind: 'error',
            detail: auto ? `${r.message}\n（このリモートの更新には再試行しません。解決後「最新にする」で取り込めます）` : r.message,
            timeout: 9000,
          });
          return;
        }
        failedUpstream = null;
        if (!r.changed) {
          if (!auto) app.toast(r.message, { kind: 'ok', timeout: 2000 });
          return;
        }
        const after = await app.data.get('letters');
        const fresh = before ? after.letters.filter((l) => !known.has(l.key)) : [];
        // Tell the views only when the set of new letters changes: a pull that
        // brings no letters while none are lit leaves every view as it is.
        if (fresh.length || app.fresh.size) {
          app.fresh.clear();
          fresh.forEach((l) => app.fresh.add(l.key));
          await app.still(() => app.bus.emit('fresh:changed', app.fresh));
        }
        const head = auto ? '自動更新: ' : '';
        app.toast(fresh.length ? `${head}新しい手紙 ${fresh.length} 通` : `${head}${r.message}`, {
          kind: 'ok',
          detail: fresh.length ? fresh.slice(0, 6).map((l) => `${l.id} ${l.person} → ${l.recipient}`).join('\n') : `${r.files.length} ファイル更新`,
          timeout: fresh.length ? 6000 : 3000,
        });
      } catch (e) {
        app.toast('git pull で予期しないエラー', { kind: 'error', detail: e.message });
      } finally {
        pulling = false;
        btn.disabled = false;
        btn.classList.remove('busy');
        app.bus.emit('git:pulling', false);
        refresh();
      }
    }

    /** fetch; pull if the remote moved and the branch can fast-forward. */
    async function check({ manual = false } = {}) {
      if (smoke || checking || pulling || (!manual && !autoOn())) return;
      checking = true;
      try {
        const r = await app.git.fetch();
        lastCheck = Date.now();
        fetchError = r.ok ? null : r.message;
        if (!r.ok && manual) app.toast('git fetch できませんでした', { kind: 'error', detail: r.message, timeout: 7000 });
        await refresh();
        const s = last || {};
        if (r.ok && s.available && s.behind > 0 && !s.ahead && (manual || s.upstream !== failedUpstream)) {
          await pull({ auto: !manual });
        } else if (manual && r.ok) {
          app.toast(s.behind > 0 ? `${s.behind} 件遅れ（分岐しているため pull しません）` : '更新はありません', { kind: 'ok', timeout: 2200 });
        }
      } catch (e) {
        fetchError = e.message;
        drawAuto();
      } finally {
        checking = false;
      }
    }

    let timer = null;
    function schedule() {
      clearInterval(timer);
      timer = autoOn() ? setInterval(() => check(), minutes() * 60_000) : null;
    }

    function setAuto(on) {
      localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
      schedule();
      drawAuto();
      app.toast(on ? `自動更新オン（${minutes()} 分ごとに fetch → 更新があれば pull）` : '自動更新をオフにしました', { timeout: 2400 });
      if (on) check();
    }

    function setMinutes(n) {
      localStorage.setItem(MINUTES_KEY, String(n));
      schedule();
      drawAuto();
      app.toast(`自動更新の間隔: ${n} 分`, { timeout: 2000 });
    }

    app.keys.bind(['F5', 'Mod+R'], () => pull(), { desc: 'git pull で最新にする', group: '全体' });
    app.command({ id: 'sync.pull', title: 'git pull で最新にする', section: 'データ', keys: 'F5', run: pull });
    app.command({ id: 'sync.check', title: 'リモートを確認する（git fetch → 更新があれば pull）', section: 'データ', run: () => check({ manual: true }) });
    app.command({ id: 'sync.auto', title: '自動更新のオン／オフ', section: 'データ', run: () => setAuto(!autoOn()) });
    for (const n of [1, 5, 15, 30]) {
      app.command({ id: `sync.minutes.${n}`, title: `自動更新の間隔を ${n} 分にする`, section: 'データ', run: () => setMinutes(n) });
    }
    app.command({ id: 'sync.status', title: 'git の状態を確認する', section: 'データ', run: async () => {
      await refresh();
      const s = last || {};
      app.toast(s.available ? `${s.branch} @ ${s.head}` : 'git が使えません', {
        detail: s.available ? `遅れ ${s.behind ?? '—'} / 先行 ${s.ahead ?? '—'} / 未コミット ${s.dirty}\n${s.lastSubject}` : '',
      });
    } });

    app.bus.on('data:changed', ({ reason }) => { if (reason !== 'pull') refresh(); });
    // Back from sleep or another window: check if the last one is overdue.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && autoOn() && Date.now() - lastCheck > minutes() * 60_000) check();
    });

    refresh();
    setInterval(refresh, 60_000);
    // Screenshots (npm run smoke) must not touch the network or the working tree.
    app.info().then((info) => { smoke = Boolean(info?.smoke); }).catch(() => {}).finally(() => {
      if (smoke) return;
      schedule();
      setTimeout(() => check(), FIRST_CHECK_MS);
    });
  },
};
