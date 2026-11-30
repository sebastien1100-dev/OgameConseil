// ==UserScript==
// @name         OGame Conseil
// @namespace    https://sebastien1100-dev.github.io/OgameConseil/
// @version      1.7.0
// @description  Lit les pages OGame que tu affiches, montre la prochaine construction la plus rentable et envoie les données au site OGame Conseil. Lecture et affichage uniquement : aucun clic, aucune requête au jeu.
// @author       sebastien1100-dev
// @match        https://*.ogame.gameforge.com/game/index.php*
// @match        https://sebastien1100-dev.github.io/OgameConseil/*
// @match        https://sebastien1100-dev.github.io/ogameconseil/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_notification
// @run-at       document-idle
// @updateURL    https://sebastien1100-dev.github.io/OgameConseil/ogameconseil.user.js
// @downloadURL  https://sebastien1100-dev.github.io/OgameConseil/ogameconseil.user.js
// ==/UserScript==

(function () {
  'use strict';
  // Ce script NE FAIT QUE LIRE la page affichée et AFFICHER des conseils.
  // Il ne clique sur rien, ne remplit aucun formulaire et n'envoie aucune requête au serveur du jeu.

  const KEY = 'ogc-data-v1';
  const load = () => Object.assign({ settings: { cls: 'collector', speed: 0, plasma: 0, energyTech: 0, ratio: '3:2:1', open: true }, planets: {} }, GM_getValue(KEY, {}));
  const D = load();
  const save = () => GM_setValue(KEY, D);
  const S = D.settings;

  // export au format du site OGame Conseil
  const exportData = d => {
    const lab = Math.max(0, ...Object.values(d.planets).map(x => x.lab || 0));
    const planets = Object.entries(d.planets).filter(([, x]) => x.type !== 'moon' && x.mm != null).map(([id, x]) => ({ id: 'p' + id, name: x.name, coords: x.coords, temp: x.temp, mm: x.mm, cm: x.cm, dm: x.dm, solar: x.solar || 0, fusion: x.fusion || 0, sats: x.sats || 0, crawlers: x.crawlers || 0, robot: x.robot || 0, nanite: x.nanite || 0, yard: x.yard || 0, sm: x.sm || 0, sc: x.sc || 0, sd: x.sd || 0, stock: x.stock || { m: 0, c: 0, d: 0 }, stockAt: x.stockAt || Date.now(), calib: x.calib || null, arr: (x.arr || []).filter(a => a.at > Date.now()) }));
    return { server: d.server || '', settings: { cls: d.settings.cls, speed: d.settings.speed || 1, plasma: d.settings.plasma, energyTech: d.settings.energyTech, lab, astro: d.settings.astro, computer: d.settings.computer }, planets, syncedAt: Date.now() };
  };

  // ---------- sur le site OGame Conseil : transmettre les données lues dans le jeu ----------
  if (location.hostname.endsWith('github.io')) {
    const send = () => { const d = load(); if (Object.keys(d.planets).length) window.postMessage({ type: 'ogc-sync', data: exportData(d) }, location.origin); };
    window.addEventListener('message', e => { if (e.source === window && e.data && e.data.type === 'ogc-ready') send(); });
    send();
    if (typeof GM_addValueChangeListener === 'function') GM_addValueChangeListener(KEY, () => send());
    return;
  }

  // encart de secours quand la planète n'est pas reconnue
  function showDiag() {
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:99999;width:300px;background:#0f1426;color:#e6eaf5;border:1px solid #ff6b7a;border-radius:10px;padding:10px;font:12px/1.4 Arial,sans-serif';
    b.textContent = 'OGame Conseil : planète non reconnue sur cette page. Envoie une capture de cette page à Claude pour corriger le script.';
    document.body.appendChild(b);
  }

  // ---------- lecture de la page ----------
  const meta = n => document.querySelector(`meta[name="${n}"]`)?.getAttribute('content') || '';
  const intOf = t => { const m = String(t || '').replace(/[.\s ,]/g, '').match(/-?\d+/); return m ? Number(m[0]) : null; };
  // planète affichée : balise meta, sinon paramètre cp de l'adresse, sinon planète surlignée dans la liste
  const sel = document.querySelector('#planetList .hightlightPlanet, #planetList .hightlightMoon, #planetList .smallplanet .active')?.closest('[id^="planet-"]');
  const pid = meta('ogame-planet-id') || new URLSearchParams(location.search).get('cp') || (sel ? sel.id.replace('planet-', '') : '') ||
    (document.querySelectorAll('#planetList [id^="planet-"]').length === 1 ? document.querySelector('#planetList [id^="planet-"]').id.replace('planet-', '') : '');
  const DIAG = { pid: !!pid, res: false, lv: 0, temp: false, real: false };
  if (!pid) { showDiag(); return; }
  const P = D.planets[pid] = Object.assign({ mm: null, cm: null, dm: null, solar: null, fusion: 0, sats: 0, crawlers: 0, robot: null, nanite: 0, yard: 0, lab: 0, sm: 0, sc: 0, sd: 0, temp: 40 }, D.planets[pid] || {});
  const pel = document.getElementById('planet-' + pid);
  P.name = meta('ogame-planet-name') || pel?.querySelector('.planet-name')?.textContent.trim() || P.name || 'Planète';
  P.coords = meta('ogame-planet-coordinates') || (pel?.querySelector('.planet-koords')?.textContent || '').replace(/[\[\]\s]/g, '') || P.coords || '';
  P.type = meta('ogame-planet-type') || 'planet';

  // page « Paramétrage de la production » : ligne « Total par heure »
  let REAL = null;
  if (/component=resourcesettings/.test(location.search)) {
    const num = c => { const t = c.getAttribute('title') || c.querySelector('[title]')?.getAttribute('title') || c.textContent; const v = intOf(String(t).replace(/<[^>]+>/g, '')); return v; };
    for (const tr of document.querySelectorAll('tr')) {
      const cells = [...tr.querySelectorAll('th,td')];
      if (!cells.length || !/total.*heure|par heure|per hour|pro stunde/i.test(cells.map(c => c.textContent).join(' ').slice(0, 80))) continue;
      const vals = cells.slice(1).map(num).filter(v => v != null);
      if (vals.length >= 3) { REAL = vals.slice(0, 3); break; }
    }
  }
  const spd = intOf(meta('ogame-universe-speed'));
  if (!S.speed && spd) S.speed = spd;

  // ressources affichées dans la barre du haut
  const resRaw = id => { const el = document.getElementById(id); if (!el) return null; const r = el.getAttribute('data-raw'); return r != null ? Number(r) : intOf(el.textContent); };
  const rm = resRaw('resources_metal'), rc = resRaw('resources_crystal'), rd = resRaw('resources_deuterium');
  if (rm != null && rc != null && rd != null) { P.stock = { m: rm, c: rc, d: rd }; P.stockAt = Date.now(); DIAG.res = true; }

  // température depuis la liste des planètes (infobulle « … °C à … °C »)
  const link = document.querySelector(`#planet-${pid} .planetlink, #planet-${pid} a`);
  const tt = (link?.getAttribute('title') || link?.getAttribute('data-tooltip-title') || link?.getAttribute('data-tooltip') || '').replace(/<[^>]+>/g, ' ');
  const tm = tt.match(/(-?\d+)\s*°C\D{1,12}?(-?\d+)\s*°C/);
  if (tm) { P.temp = Number(tm[2]); DIAG.temp = true; }

  // niveaux des bâtiments / recherches / vaisseaux visibles sur la page
  const IDS = { 1: 'mm', 2: 'cm', 3: 'dm', 4: 'solar', 12: 'fusion', 22: 'sm', 23: 'sc', 24: 'sd', 212: 'sats', 217: 'crawlers', 14: 'robot', 15: 'nanite', 21: 'yard', 31: 'lab' };
  const RES = { 113: 'energyTech', 122: 'plasma', 124: 'astro', 108: 'computer' };
  document.querySelectorAll('[data-technology]').forEach(li => {
    const id = Number(li.getAttribute('data-technology'));
    if (!(id in IDS) && !(id in RES)) return;
    const el = li.querySelector('.level[data-value], .amount[data-value], [data-value]');
    const v = el ? Number(el.getAttribute('data-value')) : intOf(li.querySelector('.level, .amount')?.textContent);
    if (v == null || isNaN(v)) return;
    if (id in IDS) P[IDS[id]] = v; else S[RES[id]] = v;
    DIAG.lv++;
  });

  D.server = location.origin;
  const nbPl = document.querySelectorAll('#planetList .smallplanet').length; if (nbPl) S.nbPlanets = nbPl;

  // classe du personnage
  const cc = (document.querySelector('#characterclass .characterclass, .characterclass')?.className || '');
  if (/miner/.test(cc)) S.cls = 'collector'; else if (/warrior/.test(cc)) S.cls = 'general'; else if (/explorer/.test(cc)) S.cls = 'discoverer';
  save();

  // ---------- liste des mouvements de flotte : ressources qui arrivent ----------
  const normC = t => (String(t || '').match(/\d+:\d+:\d+/) || [''])[0];
  const pidByCoords = c => Object.keys(D.planets).find(id => D.planets[id].type !== 'moon' && normC(D.planets[id].coords) === c);
  const resIn = txt => {
    const t = String(txt || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
    const g = re => { const m = t.match(re); return m ? intOf(m[1]) || 0 : 0; };
    return { m: g(/M[ée]tal\s*:?\s*([\d.,\s]+)/i), c: g(/(?:Cristal|Crystal)\s*:?\s*([\d.,\s]+)/i), d: g(/Deut[ée]rium\s*:?\s*([\d.,\s]+)/i) };
  };
  function readEvents() {
    const rows = document.querySelectorAll('#eventContent tr.eventFleet, #eventContent tr[data-arrival-time]');
    if (!document.getElementById('eventContent')) return false;
    const found = {};
    rows.forEach(tr => {
      const at = Number(tr.getAttribute('data-arrival-time')) * 1000; if (!at || at <= Date.now()) return;
      const back = tr.getAttribute('data-return-flight') === 'true', mission = Number(tr.getAttribute('data-mission-type'));
      const tip = [...tr.querySelectorAll('[class*="icon_movement"], .tooltip, .tooltipRel')].map(e => e.getAttribute('title') || e.getAttribute('data-tooltip-title') || '').join(' ');
      const r = resIn(tip); if (!(r.m || r.c || r.d)) return;
      // retour : les ressources arrivent sur la planète de départ ; transport/stationnement aller : sur la destination
      let coords = '';
      if (back) coords = normC(tr.querySelector('.coordsOrigin')?.textContent);
      else if (mission === 3 || mission === 4) { if (/moon/.test(tr.querySelector('.destFleet figure, .destFleet')?.className || '')) return; coords = normC(tr.querySelector('.destCoords')?.textContent); }
      else return;
      const id = pidByCoords(coords); if (!id) return;
      (found[id] = found[id] || []).push({ id: 'g' + (tr.id || at).toString().replace(/\D/g, ''), at, ...r, src: 'jeu' });
    });
    Object.keys(D.planets).forEach(id => { D.planets[id].arr = found[id] || []; });
    D.eventsAt = Date.now(); save();
    return true;
  }

  // ---------- constructions en cours : comptes à rebours affichés par le jeu ----------
  const secsOf = t => { let n = 0; String(t || '').replace(/(\d+)\s*(sem|j|d|h|m|s)/gi, (_, v, u) => { n += Number(v) * ({ sem: 604800, j: 86400, d: 86400, h: 3600, m: 60, s: 1 }[u.toLowerCase()]); }); return n; };
  const BOX = { building: 'Bâtiment', research: 'Recherche', lfbuilding: 'Forme de vie', lfresearch: 'Recherche forme de vie', shipyard: 'Chantier spatial' };
  function readCountdowns() {
    D.timers = D.timers || {};
    Object.keys(BOX).forEach(type => {
      const box = document.getElementById('productionbox' + type + 'component'); if (!box) return;
      const key = type === 'research' || type === 'lfresearch' ? type : type + ':' + pid;
      const cd = box.querySelector('[data-end], .countdown, time');
      if (!cd) { delete D.timers[key]; return; }
      const de = Number(cd.getAttribute('data-end'));
      let end = de > 1e9 ? de * 1000 : 0;
      if (!end) { const sec = secsOf(cd.textContent); if (sec) end = Date.now() + sec * 1000; }
      if (!end) return;
      const what = (box.querySelector('img[alt]')?.getAttribute('alt') || box.querySelector('.queuePic, a[title]')?.getAttribute('title') || BOX[type]).replace(/<[^>]+>/g, '').trim();
      const old = D.timers[key];
      if (!old || Math.abs(old.end - end) > 15000) D.timers[key] = { end, what, type: BOX[type], planet: type.includes('research') ? '' : P.name };
    });
    save();
  }
  // son : trois bips (Web Audio, aucun fichier externe)
  let actx = null;
  const beep = () => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      [0, 0.25, 0.5].forEach((t, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = [660, 880, 990][i]; o.connect(g); g.connect(actx.destination);
        const t0 = actx.currentTime + t; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22); o.start(t0); o.stop(t0 + 0.24); });
    } catch (e) { /* son indisponible */ }
  };
  function checkTimers() {
    const fresh = load(); D.timers = fresh.timers || {}; D.rang = fresh.rang || {};
    const now = Date.now(); let changed = false;
    Object.entries(D.timers).forEach(([k, t]) => {
      if (t.end > now) return;
      const id = k + ':' + Math.round(t.end / 60000);
      if (now - t.end < 10 * 60000 && !D.rang[id]) {
        D.rang[id] = now;
        if (S.sound !== false) beep();
        if (typeof GM_notification === 'function') { try { GM_notification({ title: 'OGame Conseil · construction terminée', text: (t.planet ? t.planet + ' : ' : '') + t.what, timeout: 15000 }); } catch (e) { /* */ } }
      }
      delete D.timers[k]; changed = true;
    });
    Object.keys(D.rang).forEach(k => { if (now - D.rang[k] > 86400000) delete D.rang[k]; });
    if (changed) { const cur = load(); cur.timers = D.timers; cur.rang = D.rang; GM_setValue(KEY, cur); }
  }

  // ---------- calculs (mêmes formules que le site OGame Conseil) ----------
  const F = L => L * 1.1 ** L;
  const ratio = () => { const r = String(S.ratio || '3:2:1').split(':').map(Number); return r.length === 3 && r.every(x => x > 0) ? r : [3, 2, 1]; };
  const mse = (m, c, d) => { const r = ratio(); return m + c * r[0] / r[1] + d * r[0] / r[2]; };
  const isCol = () => S.cls === 'collector';
  const sp = () => S.speed || 1;
  const satE = p => Math.max(0, Math.floor((p.temp + 140) / 6));
  const maxCrawl = p => 8 * (p.mm + p.cm + p.dm);
  const capOf = L => 5000 * Math.floor(2.5 * Math.exp(20 * L / 33));
  const energy = p => {
    const b = isCol() ? 1.1 : 1;
    const prod = (20 * F(p.solar) + 30 * p.fusion * (1.05 + 0.01 * S.energyTech) ** p.fusion) * b + p.sats * satE(p);
    const cons = 10 * F(p.mm) + 10 * F(p.cm) + 20 * F(p.dm) + 50 * Math.min(p.crawlers, maxCrawl(p));
    return { net: prod - cons, f: cons > 0 ? Math.min(1, prod / cons) : 1 };
  };
  const prodRaw = (p, pl) => {
    const e = energy(p), cls = isCol() ? 0.25 : 0; pl = pl ?? S.plasma;
    const crb = Math.min(0.5, Math.min(p.crawlers, maxCrawl(p)) * 0.0002 * (isCol() ? 1.5 : 1));
    return [sp() * (30 + 30 * F(p.mm) * e.f * (1 + pl * 0.01 + cls + crb)),
      sp() * (15 + 20 * F(p.cm) * e.f * (1 + pl * 0.0066 + cls + crb)),
      sp() * (10 * F(p.dm) * (1.44 - 0.004 * p.temp) * e.f * (1 + pl * 0.0033 + cls + crb) - 10 * F(p.fusion))];
  };
  // calibrage : rapport entre la production réelle lue dans le jeu et la formule (formes de vie, officiers, alliance…)
  const prodOf = (p, pl) => { const r = prodRaw(p, pl), k = p.calib; return Array.isArray(k) ? r.map((v, i) => v * (k[i] || 1)) : r; };
  const pm = (p, pl) => mse(...prodOf(p, pl));
  const COST = { mm: L => [60 * 1.5 ** L, 15 * 1.5 ** L, 0], cm: L => [48 * 1.6 ** L, 24 * 1.6 ** L, 0], dm: L => [225 * 1.5 ** L, 75 * 1.5 ** L, 0], solar: L => [75 * 1.5 ** L, 30 * 1.5 ** L, 0],
    sm: L => [1000 * 2 ** L, 0, 0], sc: L => [1000 * 2 ** L, 500 * 2 ** L, 0], sd: L => [1000 * 2 ** L, 1000 * 2 ** L, 0], plasma: L => [2000 * 2 ** L, 4000 * 2 ** L, 1000 * 2 ** L] };
  const NAME = { mm: 'Mine de métal', cm: 'Mine de cristal', dm: 'Synthétiseur de deutérium', solar: 'Centrale solaire', sm: 'Hangar de métal', sc: 'Hangar de cristal', sd: 'Réservoir de deutérium' };
  const TECH = { mm: 1, cm: 2, dm: 3, solar: 4, sm: 22, sc: 23, sd: 24, sats: 212, plasma: 122 };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const bTime = (c, p) => (c[0] + c[1]) / (2500 * (1 + p.robot) * 2 ** p.nanite * sp());
  const labMax = () => Math.max(0, ...Object.values(D.planets).map(x => x.lab || 0)); // laboratoire le plus haut
  const rTime = c => (c[0] + c[1]) / (1000 * (1 + labMax()) * sp());

  const energyFix = q => {
    const def = -energy(q).net; if (def <= 0) return { c: [0, 0, 0], label: '', q, t: 0, hl: null };
    const a = { ...q }; let ca = [0, 0, 0], n = 0, ta = 0;
    while (energy(a).net < 0 && n < 15) { const c = COST.solar(a.solar); ca = add(ca, c); ta += bTime(c, a); a.solar++; n++; }
    let best = { c: ca, label: '+ Centrale solaire ' + a.solar, q: a, t: ta, hl: 'solar' };
    const per = satE(q);
    if (per > 0) { const k = Math.ceil(def / per), cs = [0, 2000 * k, 500 * k];
      if (mse(...cs) < mse(...ca) || n >= 15) best = { c: cs, label: `+ ${k} satellite${k > 1 ? 's' : ''} solaire${k > 1 ? 's' : ''}`, q: { ...q, sats: q.sats + k }, t: 0, hl: 'sats' }; }
    return best;
  };
  const storageFix = (q, c) => {
    let extra = [0, 0, 0], lab = [], t = 0; const r = { ...q };
    ['sm', 'sc', 'sd'].forEach((k, i) => { let n = 0; while (capOf(r[k]) < c[i] && n < 20) { const cc = COST[k](r[k]); extra = add(extra, cc); t += bTime(cc, r); r[k]++; n++; } if (n) lab.push('+ ' + NAME[k] + ' ' + r[k]); });
    return { c: extra, label: lab.join(' '), q: r, t };
  };
  const candidates = (p, pl) => {
    const out = [], base = pm(p, pl);
    ['mm', 'cm', 'dm'].forEach(k => {
      const c0 = COST[k](p[k]), ef = energyFix({ ...p, [k]: p[k] + 1 }); let tot = add(c0, ef.c);
      const sf = storageFix(ef.q, tot); tot = add(tot, sf.c);
      const gain = pm(sf.q, pl) - base; if (gain <= 0) return;
      out.push({ key: k, act: NAME[k] + ' ' + (p[k] + 1), extra: [ef.label, sf.label].filter(Boolean).join(' '), c: tot, gain, time: bTime(c0, p) + ef.t + sf.t, q: sf.q });
    });
    if (energy(p).net < 0) { const ef = energyFix(p), g = pm(ef.q, pl) - base; if (g > 0) out.push({ key: ef.hl, act: 'Rétablir l’énergie', extra: ef.label.replace('+ ', ''), c: ef.c, gain: g, time: ef.t, q: ef.q, urgent: true }); }
    const pc = COST.plasma(pl), g = pm(p, pl + 1) - base;
    if (g > 0) out.push({ key: 'plasma', research: true, act: 'Technologie Plasma ' + (pl + 1), extra: '', c: pc, gain: g, time: rTime(pc), q: p });
    out.forEach(o => { o.pay = mse(...o.c) / o.gain; });
    return out;
  };
  const tReach = (s, pr, arr, cost) => {
    if (s >= cost) return 0; let acc = 0;
    for (const a of arr) { if (pr > 0) { const t = (cost - s - acc) / pr; if (t <= a.t) return t; } acc += a.v; if (s + Math.max(0, pr) * a.t + acc >= cost) return a.t; }
    return pr > 0 ? (cost - s - acc) / pr : Infinity;
  };
  const plan = (p0, steps = 5) => {
    let p = { ...p0 }, pl = S.plasma, now = 0, bFree = 0, rFree = 0;
    let st = [p0.stock.m, p0.stock.c, p0.stock.d];
    const h0 = (Date.now() - p0.stockAt) / 36e5, pr0 = prodOf(p0);
    st = st.map((v, i) => v + Math.max(0, pr0[i]) * Math.max(0, h0));
    const arrs = (p0.arr || []).map(a => ({ t: (a.at - Date.now()) / 36e5, v: [a.m, a.c, a.d] })).filter(a => a.t > 0).sort((a, b) => a.t - b.t);
    const res = [];
    for (let i = 0; i < steps; i++) {
      const pr = prodOf(p, pl); let best = null;
      const ar = k => arrs.filter(a => a.t > now).map(a => ({ t: a.t - now, v: a.v[k] }));
      for (const c of candidates(p, pl)) {
        const wait = Math.max(...[0, 1, 2].map(k => tReach(st[k], pr[k], ar(k), c.c[k]))); if (!isFinite(wait)) continue;
        const start = Math.max(now + wait, c.research ? rFree : bFree), score = (c.urgent ? -1e9 : 0) + start + c.pay;
        if (!best || score < best.score) best = { ...c, start, score };
      }
      if (!best) break;
      st = st.map((v, k) => v + Math.max(0, pr[k]) * (best.start - now) + arrs.filter(a => a.t > now && a.t <= best.start).reduce((t, a) => t + a.v[k], 0) - best.c[k]); now = best.start;
      if (best.research) { rFree = now + best.time; pl++; } else { bFree = now + best.time; p = { ...best.q }; }
      res.push(best);
    }
    return res;
  };

  // ---------- affichage ----------
  const fmt = n => Math.round(n).toLocaleString('fr-FR');
  const kf = n => Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3).toLocaleString('fr-FR') + ' k' : fmt(n);
  const dur = h => { if (!isFinite(h)) return '—'; if (h <= 0) return '0 min'; const m = Math.round(h * 60); if (m < 60) return Math.max(1, m) + ' min'; if (h < 48) return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); return (h / 24).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' j'; };
  const clock = h => { const d = new Date(Date.now() + h * 36e5), t = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString('fr-FR', { weekday: 'short' }) + ' ' + t; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  if (REAL && P.mm != null && P.solar != null && P.robot != null) {
    const raw = prodRaw(P);
    P.calib = raw.map((v, i) => v > 0 && REAL[i] > 0 ? Math.min(5, Math.max(0.3, REAL[i] / v)) : 1);
    P.calibAt = Date.now(); DIAG.real = true; save();
  }

  const css = document.createElement('style');
  css.textContent = `
  #ogc{position:fixed;right:12px;bottom:12px;z-index:99999;width:310px;max-width:calc(100vw - 24px);background:#0f1426;color:#e6eaf5;border:1px solid #2a335a;border-radius:10px;font:12px/1.4 Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.5)}
  #ogc .h{display:flex;justify-content:space-between;align-items:center;padding:7px 10px;cursor:pointer;border-bottom:1px solid #2a335a;font-weight:bold;color:#ff8a5b}
  #ogc .b{padding:8px 10px;max-height:60vh;overflow:auto}
  #ogc .now{font-size:15px;font-weight:bold;color:#fff;margin:2px 0}
  #ogc .go{color:#45dcb4}#ogc .mute{color:#8f99bb}#ogc .bad{color:#ff6b7a}
  #ogc table{width:100%;border-collapse:collapse;margin-top:6px}#ogc td{padding:3px 2px;border-top:1px solid #1f2747;vertical-align:top}#ogc td.n{text-align:right;white-space:nowrap}
  #ogc select,#ogc input{background:#0a0d19;color:#e6eaf5;border:1px solid #2a335a;border-radius:4px;font-size:12px;padding:2px 4px}
  #ogc button{background:#1b2240;color:#e6eaf5;border:1px solid #2a335a;border-radius:5px;font-size:12px;padding:4px 8px;cursor:pointer}
  .ogc-hl{outline:3px solid #ff8a5b!important;outline-offset:-3px;position:relative}
  .ogc-tag{position:absolute;top:2px;left:2px;z-index:5;background:#ff8a5b;color:#1a0d06;font:bold 10px Arial,sans-serif;padding:1px 4px;border-radius:3px;pointer-events:none}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'ogc'; document.body.appendChild(box);

  const missing = p => {
    const m = [];
    if (p.mm == null || p.cm == null || p.dm == null || p.solar == null) m.push('Ressources');
    if (p.robot == null) m.push('Installations');
    if (!p.stock) m.push('n’importe quelle page');
    return m;
  };

  // stock estimé maintenant (production plafonnée par les hangars)
  const stockNowS = p => { const pr = prodOf(p), h = Math.max(0, (Date.now() - p.stockAt) / 36e5), s = [p.stock.m, p.stock.c, p.stock.d], cp = [capOf(p.sm), capOf(p.sc), capOf(p.sd)];
    return s.map((v, i) => v >= cp[i] ? v : Math.min(cp[i], v + Math.max(0, pr[i]) * h)); };
  const RN = ['métal', 'cristal', 'deutérium'], HN = ['Hangar de métal', 'Hangar de cristal', 'Réservoir de deutérium'];
  function advice(p, a, ready) {
    const out = [], st = stockNowS(p), pr = prodOf(p), cp = [capOf(p.sm), capOf(p.sc), capOf(p.sd)];
    // marchand : le surplus suffit-il à lancer tout de suite ?
    if (a && !ready && !a.urgent) {
      const r = ratio(), val = [1, r[0] / r[1], r[0] / r[2]];
      const lack = [0, 1, 2].map(i => Math.max(0, a.c[i] - st[i])), extra = [0, 1, 2].map(i => Math.max(0, st[i] - a.c[i]));
      const need = lack.reduce((t, v, i) => t + v * val[i], 0), have = extra.reduce((t, v, i) => t + v * val[i], 0);
      if (need > 0 && have >= need * 1.05 && a.start > 0.5) {
        const give = extra.map((v, i) => v * val[i]).indexOf(Math.max(...extra.map((v, i) => v * val[i])));
        out.push(`<span class="go">Marchand</span> : échange environ ${kf(need * 1.05 / val[give])} ${RN[give]} contre ${lack.map((v, i) => v > 0 ? kf(v) + ' ' + RN[i] : '').filter(Boolean).join(' + ')} pour lancer maintenant au lieu de dans ${dur(a.start)}.`);
      }
    }
    // hangars
    [0, 1, 2].forEach(i => {
      if (st[i] >= cp[i]) out.push(`<span class="bad">${HN[i]} plein</span> : la production de ${RN[i]} est arrêtée.`);
      else if (pr[i] > 0) { const h = (cp[i] - st[i]) / pr[i]; if (h < 8) out.push(`${HN[i]} plein dans ${dur(h)} (à ${clock(h)}).`); }
    });
    // ressources exposées aux raids
    const sv = mse(...st), hv = mse(...pr.map(v => Math.max(0, v)));
    if (sv > Math.max(30000, hv * 12)) out.push(`<span class="bad">${kf(sv)} éq. métal à quai</span> : dépense-les ou fais un fleetsave avant de te déconnecter.`);
    // installations et colonisation
    const nextMine = Math.max(...['mm', 'cm', 'dm'].map(k => bTime(COST[k](p[k]), p)));
    if (p.robot < 10 && nextMine > 0.5) out.push(`Tes mines prennent ${dur(nextMine)} à construire : monte l’<b>usine de robots</b> (niveau ${p.robot + 1}), chaque niveau accélère toutes les constructions.`);
    if (p.robot >= 10 && (S.computer || 0) >= 10 && !p.nanite) out.push('Usine de <b>nanites</b> débloquée : elle divise par 2 les temps de construction à chaque niveau.');
    if (S.astro != null) {
      const maxPl = S.astro ? Math.ceil(S.astro / 2) + 1 : 1, nb = S.nbPlanets || 1;
      if (nb < maxPl) out.push(`<span class="go">Colonisation</span> : ${maxPl - nb} emplacement${maxPl - nb > 1 ? 's' : ''} libre${maxPl - nb > 1 ? 's' : ''} pour une nouvelle planète (positions 7 à 9 pour la taille).`);
      else if (Math.max(p.mm, p.cm) >= 12) out.push(`Pour coloniser, monte <b>Astrophysique</b> au niveau ${S.astro % 2 ? S.astro + 2 : S.astro + 1} : une colonie rapporte souvent plus qu’un niveau de mine.`);
    }
    return out.length ? `<div style="margin-top:8px;border-top:1px solid #1f2747;padding-top:6px">${out.map(t => `<div style="margin:3px 0">${t}</div>`).join('')}</div>` : '';
  }
  let wasReady = null;
  function notifyReady(p, a, ready) {
    if (wasReady === false && ready && typeof GM_notification === 'function') {
      try { GM_notification({ title: 'OGame Conseil · ' + p.name, text: 'Tu peux lancer : ' + a.act, timeout: 15000 }); } catch (e) { /* notifications indisponibles */ }
    }
    wasReady = ready;
  }

  function render() {
    const p = D.planets[pid];
    let body = '';
    if (p.type === 'moon') body = '<div class="mute">Lune : pas de mines ici. Passe sur une planète pour voir les conseils.</div>';
    else {
      const miss = missing(p);
      if (miss.length) body = `<div class="mute">Pour calculer, ouvre une fois ces pages sur ${esc(p.name)} : <b style="color:#fff">${miss.join(', ')}</b>${S.plasma === 0 ? ', puis Recherche' : ''}.</div>`;
      else {
        const pl = plan(p);
        if (!pl.length) body = '<div class="mute">Rien à calculer.</div>';
        else {
          const a = pl[0], ready = a.start <= 0.0001;
          body = `<div class="mute">${a.urgent ? '<span class="bad">Urgent</span> · ' : ''}${ready ? '<span class="go">À lancer maintenant</span>' : 'Possible à ' + clock(a.start) + ' (dans ' + dur(a.start) + ')'}</div>
            <div class="now">${esc(a.act)}</div>${a.extra ? `<div class="mute">${esc(a.extra)}</div>` : ''}
            <div class="mute">${kf(a.c[0])} M · ${kf(a.c[1])} C · ${kf(a.c[2])} D · ${dur(a.time)} · rentable en ${dur(a.pay)}</div>
            <table>${pl.slice(1).map(x => `<tr><td>${x.start <= 0.0001 ? 'Ensuite' : clock(x.start)}</td><td>${esc(x.act)}${x.extra ? '<div class="mute">' + esc(x.extra) + '</div>' : ''}</td><td class="n mute">${dur(x.pay)}</td></tr>`).join('')}</table>`;
          highlight(a);
          body += advice(p, a, ready);
          notifyReady(p, a, ready);
        }
      }
    }
    const tm = Object.values(D.timers || {}).filter(t => t.end > Date.now()).sort((a, b) => a.end - b.end);
    if (tm.length) body += `<div class="mute" style="margin-top:6px">En cours : ${tm.map(t => esc((t.planet ? t.planet + ' · ' : '') + t.what) + ' → ' + clock((t.end - Date.now()) / 36e5)).join(' ; ')}</div>`;
    const nA = (p.arr || []).filter(x => x.at > Date.now());
    if (nA.length) body += `<div class="mute" style="margin-top:6px">Arrivages pris en compte : ${nA.map(x => clock((x.at - Date.now()) / 36e5) + ' (' + kf(x.m + x.c + x.d) + ')').join(', ')}</div>`;
    box.innerHTML = `<div class="h"><span>OGame Conseil · ${esc(p.name)}</span><span>${S.open ? '▾' : '▸'}</span></div>` + (S.open ? `<div class="b">${body}
      <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <select data-k="cls" title="Classe"><option value="collector">Collecteur</option><option value="general">Général</option><option value="discoverer">Explorateur</option></select>
        <label class="mute">Éco x<input data-k="speed" type="number" min="1" max="10" style="width:42px"></label>
        <button data-a="copy" title="Copier les données pour le site OGame Conseil">Copier pour le site</button>
        <button data-a="sound" title="Son à la fin des constructions">${S.sound === false ? '🔇 Son coupé' : '🔔 Son activé'}</button>
      </div><div class="mute" data-msg style="margin-top:4px"></div>
      <div class="mute" style="margin-top:6px;font-size:11px">Lu sur cette page : planète ✓ · ressources ${DIAG.res ? '✓' : '✗'} · ${DIAG.lv} niveau${DIAG.lv > 1 ? 'x' : ''} · température ${DIAG.temp ? '✓' : '✗'}${DIAG.real ? ' · production réelle ✓' : ''} · v1.7</div>${P.calib ? `<div class="mute" style="font-size:11px">Calibrage sur ta production réelle : M ×${P.calib[0].toFixed(2)} · C ×${P.calib[1].toFixed(2)} · D ×${P.calib[2].toFixed(2)}</div>` : '<div class="mute" style="font-size:11px">Ouvre « Paramétrage de la production » pour caler les calculs sur ta production réelle.</div>'}</div>` : '');
    const sel = box.querySelector('[data-k=cls]'); if (sel) sel.value = S.cls;
    const inp = box.querySelector('[data-k=speed]'); if (inp) inp.value = S.speed || 1;
  }

  function highlight(a) {
    document.querySelectorAll('.ogc-hl').forEach(e => e.classList.remove('ogc-hl'));
    document.querySelectorAll('.ogc-tag').forEach(e => e.remove());
    if (a.start > 0.0001) return;
    const keys = [a.key];
    const li = document.querySelector(`[data-technology="${TECH[keys[0]]}"]`);
    if (li) { li.classList.add('ogc-hl'); const t = document.createElement('span'); t.className = 'ogc-tag'; t.textContent = 'Conseil'; li.appendChild(t); }
  }

  box.addEventListener('click', e => {
    if (e.target.closest('.h')) { S.open = !S.open; save(); safeRender(); return; }
    if (e.target.dataset.a === 'sound') { S.sound = S.sound === false; save(); if (S.sound) beep(); safeRender(); return; }
    if (e.target.dataset.a === 'copy') {
      const data = JSON.stringify({ ...exportData(D), cur: 'p' + pid });
      const msg = box.querySelector('[data-msg]');
      navigator.clipboard.writeText(data).then(() => { msg.textContent = 'Copié : colle-le dans Sauvegarde > Code texte > Importer sur le site.'; }, () => { msg.textContent = 'Copie impossible dans ce navigateur.'; });
    }
  });
  box.addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    S[k] = k === 'speed' ? Math.max(1, Number(e.target.value) || 1) : e.target.value; save(); safeRender();
  });

  const safeRender = () => { try { render(); } catch (err) { box.innerHTML = '<div class="b">OGame Conseil · erreur : ' + esc(err && err.message || err) + '</div>'; } };
  safeRender();
  setInterval(safeRender, 60000);
  // la liste des flottes se charge après la page : on la relit quand elle change
  let evT = null;
  const evObs = new MutationObserver(() => { clearTimeout(evT); evT = setTimeout(() => { if (readEvents()) safeRender(); }, 500); });
  evObs.observe(document.body, { childList: true, subtree: true });
  if (readEvents()) safeRender();
  readCountdowns(); safeRender(); setTimeout(() => { readCountdowns(); safeRender(); }, 2000);
  setInterval(checkTimers, 5000);
})();
