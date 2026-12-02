// ==UserScript==
// @name         OGame Conseil
// @namespace    https://sebastien1100-dev.github.io/OgameConseil/
// @version      2.6.0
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
  ['astro', 'computer', 'plasma', 'energyTech', 'hyper'].forEach(k => { if (S[k] > 40) delete S[k]; });
  // migration : les niveaux de recherche lus avant la v2.2 pouvaient être faux, on les relira sur la page Recherche
  if ((S.dataVer || 0) < 2) { ['astro', 'computer', 'hyper'].forEach(k => delete S[k]); S.dataVer = 2; GM_setValue(KEY, D); }

  // export au format du site OGame Conseil
  const exportData = d => {
    const lab = Math.max(0, ...Object.values(d.planets).map(x => x.lab || 0));
    const planets = Object.entries(d.planets).filter(([, x]) => x.type !== 'moon' && x.mm != null).map(([id, x]) => ({ id: 'p' + id, name: x.name, coords: x.coords, temp: x.temp, mm: x.mm, cm: x.cm, dm: x.dm, solar: x.solar || 0, fusion: x.fusion || 0, sats: x.sats || 0, crawlers: x.crawlers || 0, robot: x.robot || 0, nanite: x.nanite || 0, yard: x.yard || 0, sm: x.sm || 0, sc: x.sc || 0, sd: x.sd || 0, stock: x.stock || { m: 0, c: 0, d: 0 }, stockAt: x.stockAt || Date.now(), calib: x.calib || null, arr: (x.arr || []).filter(a => a.at > Date.now()) }));
    return { server: d.server || '', settings: { cls: d.settings.cls, speed: d.settings.speed || 1, rspeed: d.settings.rspeed || d.settings.speed || 1, plasma: d.settings.plasma, energyTech: d.settings.energyTech, lab, astro: d.settings.astro, computer: d.settings.computer }, planets, syncedAt: Date.now() };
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
  const IDS = { 1: 'mm', 2: 'cm', 3: 'dm', 4: 'solar', 12: 'fusion', 22: 'sm', 23: 'sc', 24: 'sd', 212: 'sats', 217: 'crawlers', 14: 'robot', 15: 'nanite', 21: 'yard', 31: 'lab' , 202: 'pt', 203: 'gt', 401: 'd401', 402: 'd402', 403: 'd403', 404: 'd404', 405: 'd405', 406: 'd406', 407: 'd407', 408: 'd408' };
  const RES = { 113: 'energyTech', 122: 'plasma', 124: 'astro', 108: 'computer', 114: 'hyper' };
  document.querySelectorAll('[data-technology]').forEach(li => {
    const id = Number(li.getAttribute('data-technology'));
    if (!(id in IDS) && !(id in RES)) return;
    // niveau affiché sur la tuile (pas les coûts, qui ont aussi un data-value)
    const el = li.querySelector('.level[data-value], .amount[data-value]');
    const v = el ? Number(el.getAttribute('data-value')) : intOf(li.querySelector('.level, .amount')?.textContent);
    if (v == null || isNaN(v) || v < 0) return;
    if (id in RES && v > 40) return; // valeur incohérente pour une recherche : ignorée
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
    const before = JSON.stringify(Object.keys(D.planets).map(id => D.planets[id].arr || []));
    Object.keys(D.planets).forEach(id => { D.planets[id].arr = found[id] || []; });
    if (JSON.stringify(Object.keys(D.planets).map(id => D.planets[id].arr)) === before) return false;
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
  const rsp = () => S.rspeed || sp(); // vitesse de recherche (peut différer de la vitesse de développement)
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
  // coûts du niveau suivant pour les autres bâtiments et recherches (détails sur les tuiles)
  const XCOST = { fusion: L => [900 * 1.8 ** L, 360 * 1.8 ** L, 180 * 1.8 ** L], robot: L => [400 * 2 ** L, 120 * 2 ** L, 200 * 2 ** L], nanite: L => [1e6 * 2 ** L, 5e5 * 2 ** L, 1e5 * 2 ** L],
    yard: L => [400 * 2 ** L, 200 * 2 ** L, 100 * 2 ** L], lab: L => [200 * 2 ** L, 400 * 2 ** L, 200 * 2 ** L], energyTech: L => [0, 800 * 2 ** L, 400 * 2 ** L],
    astro: L => [4000 * 1.75 ** L, 8000 * 1.75 ** L, 4000 * 1.75 ** L], computer: L => [0, 400 * 2 ** L, 600 * 2 ** L] };
  const DET = { 1: 'mm', 2: 'cm', 3: 'dm', 4: 'solar', 12: 'fusion', 22: 'sm', 23: 'sc', 24: 'sd', 14: 'robot', 15: 'nanite', 21: 'yard', 31: 'lab', 113: 'energyTech', 122: 'plasma', 124: 'astro', 108: 'computer' };
  const RESEARCH_KEYS = ['energyTech', 'plasma', 'astro', 'computer'];
  const TECH = { mm: 1, cm: 2, dm: 3, solar: 4, sm: 22, sc: 23, sd: 24, sats: 212, plasma: 122 };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const bTime = (c, p) => (c[0] + c[1]) / (2500 * (1 + p.robot) * 2 ** p.nanite * sp());
  const labMax = () => Math.max(0, ...Object.values(D.planets).map(x => x.lab || 0)); // laboratoire le plus haut
  const rTime = c => (c[0] + c[1]) / (1000 * (1 + labMax()) * rsp());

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
  // temps pour atteindre un coût : la production s'arrête au plafond du hangar, les arrivages s'ajoutent
  const capsOf = x => [capOf(x.sm), capOf(x.sc), capOf(x.sd)];
  const tReach = (s, pr, arr, cost, cap = Infinity) => {
    if (s >= cost) return 0;
    let acc = 0, t0 = 0;
    const segs = [...arr, { t: Infinity, v: 0 }];
    for (const a of segs) {
      const need = cost - acc;
      if (need <= s) return t0;
      if (pr > 0 && need <= Math.max(s, cap)) { const t = (need - s) / pr; if (t <= a.t) return Math.max(t, t0); }
      acc += a.v; t0 = a.t;
    }
    return Infinity;
  };
  const plan = (p0, steps = 5) => {
    const pf = defDeficit(p0) > 0 ? 1 - defShare() : 1; // part de la production gardée pour la défense
    let p = { ...p0 }, pl = S.plasma, now = 0;
    // file de construction occupée dans le jeu : on attend la fin du chantier en cours
    const T = D.timers || {}, left = t => t && t.end > Date.now() ? (t.end - Date.now()) / 36e5 : 0;
    let bFree = left(T['building:' + (p0._id || pid)]), rFree = left(T.research);
    let st = stockNowS(p0);
    const arrs = (p0.arr || []).map(a => ({ t: (a.at - Date.now()) / 36e5, v: [a.m, a.c, a.d] })).filter(a => a.t > 0).sort((a, b) => a.t - b.t);
    const r = ratio(), val = [1, r[0] / r[1], r[0] / r[2]];
    const SK = ['sm', 'sc', 'sd'];
    const res = [];
    for (let i = 0; i < steps; i++) {
      const pr = prodOf(p, pl).map(v => v > 0 ? v * pf : v), cap = capsOf(p); let best = null;
      const ar = k => arrs.filter(a => a.t > now).map(a => ({ t: a.t - now, v: a.v[k] }));
      for (const c of candidates(p, pl)) {
        const cc = capsOf(c.q); // hangars agrandis par l'action elle-même
        const wait = Math.max(...[0, 1, 2].map(k => tReach(st[k], pr[k], ar(k), c.c[k], Math.max(cap[k], cc[k])))); if (!isFinite(wait)) continue;
        const start = Math.max(now + wait, c.research ? rFree : bFree), score = (c.urgent ? -1e9 : 0) + start + c.pay;
        if (!best || score < best.score) best = { ...c, start, score };
      }
      if (!best) break;
      // hangar plein avant la prochaine action : l'agrandir d'abord si la production perdue le justifie
      if (!best.urgent && !best.research) {
        const s0 = Math.max(now, bFree); let alt = null;
        [0, 1, 2].forEach(k => {
          if (pr[k] <= 0) return;
          const tf = st[k] >= cap[k] ? 0 : (cap[k] - st[k]) / pr[k], lost = Math.max(0, best.start - now - tf) * pr[k] * val[k];
          const c = COST[SK[k]](p[SK[k]]), cv = mse(...c);
          if (lost > cv * 0.3 && [0, 1, 2].every(j => st[j] >= c[j]) && (!alt || lost > alt.lost)) {
            const t = bTime(c, p);
            alt = { kind: 'b', key: SK[k], act: NAME[SK[k]] + ' ' + (p[SK[k]] + 1), extra: `évite de perdre ${kf(lost)} éq. métal de production`, c, gain: pr[k] * val[k], time: t, q: { ...p, [SK[k]]: p[SK[k]] + 1 }, start: s0, pay: cv / (pr[k] * val[k]), lost };
          }
        });
        if (alt && alt.start <= best.start) best = alt;
      }
      const dt = best.start - now;
      st = st.map((v, k) => (v >= cap[k] ? v : Math.min(cap[k], v + Math.max(0, pr[k]) * dt)) + arrs.filter(a => a.t > now && a.t <= best.start).reduce((t, a) => t + a.v[k], 0) - best.c[k]);
      now = best.start;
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
  #ogc{position:fixed;top:86px;z-index:99999;width:330px;max-width:calc(100vw - 20px);max-height:calc(100vh - 100px);overflow:auto;background:#0f1426;color:#e6eaf5;border:1px solid #2a335a;border-radius:12px;font:13px/1.45 Arial,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.55)}
  #ogc.r{right:10px}#ogc.l{left:10px}
  #ogc.mini{width:auto;max-height:none;overflow:visible;border-radius:20px}
  #ogc .top{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #2a335a;position:sticky;top:0;background:#0f1426;z-index:1}
  #ogc .ttl{flex:1;min-width:0;font-weight:bold;color:#ff8a5b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #ogc .ttl small{color:#8f99bb;font-weight:normal}
  #ogc .ib{background:none;border:1px solid #2a335a;color:#c7cdd8;border-radius:6px;min-width:26px;height:26px;cursor:pointer;font-size:13px;padding:0 6px}
  #ogc .sec{padding:10px 12px;border-bottom:1px solid #1d2546}
  #ogc .card{background:#171e38;border:1px solid #2a335a;border-radius:10px;padding:10px 12px}
  #ogc .st{font-weight:bold;font-size:13px}#ogc .st.go{color:#45dcb4}#ogc .st.wait{color:#ffd36b}#ogc .st.urg{color:#ff6b7a}
  #ogc .act{font-size:19px;font-weight:bold;color:#fff;margin:3px 0 2px;line-height:1.2}
  #ogc .chips{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:6px;font-size:12px}
  #ogc .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:middle}
  #ogc .lack{color:#ff6b7a}
  #ogc .mute{color:#8f99bb}#ogc .go{color:#45dcb4}#ogc .bad{color:#ff6b7a}
  #ogc h4{margin:0 0 6px;font-size:12px;color:#8f99bb;font-weight:normal;text-transform:none}
  #ogc .pl{display:grid;grid-template-columns:26px 50px minmax(0,1fr) auto;gap:2px 6px;align-items:start;padding:5px 0;border-top:1px solid #1d2546}
  #ogc .pl:first-of-type{border-top:0}
  #ogc .rk{background:#2a335a;color:#fff;border-radius:5px;text-align:center;font-weight:bold;font-size:12px;line-height:20px}
  #ogc .rk.one{background:#ff8a5b;color:#1a0d06}
  #ogc .n{text-align:right;white-space:nowrap;color:#8f99bb}
  #ogc .al{margin:4px 0;padding-left:10px;border-left:2px solid #2a335a}
  #ogc details summary{cursor:pointer;color:#8f99bb;font-size:12px}
  #ogc select,#ogc input{background:#0a0d19;color:#e6eaf5;border:1px solid #2a335a;border-radius:5px;font-size:12px;padding:3px 5px}
  #ogc button.bt{background:#1b2240;color:#e6eaf5;border:1px solid #2a335a;border-radius:6px;font-size:12px;padding:5px 9px;cursor:pointer}
  .ogc-on{outline:3px solid #ff8a5b!important;outline-offset:-3px}
  .ogc-soon{outline:2px dashed #ffd36b!important;outline-offset:-2px}
  .ogc-badge{position:absolute;left:3px;top:3px;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:2px;font:bold 11px/1.1 Arial,sans-serif}
  .ogc-badge b{background:#ff8a5b;color:#1a0d06;border-radius:4px;padding:2px 5px;font-size:12px}
  .ogc-badge b.w{background:#ffd36b}.ogc-badge b.o{background:#2a335a;color:#fff}
  .ogc-badge span{background:rgba(10,13,25,.88);color:#e6eaf5;border-radius:4px;padding:2px 4px;font-weight:normal;white-space:nowrap}
  .ogc-det{position:absolute;left:3px;bottom:20px;z-index:6;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:1px;font:10px/1.15 Arial,sans-serif}
  .ogc-det span{background:rgba(10,13,25,.88);color:#e6eaf5;border-radius:3px;padding:1px 4px;white-space:nowrap}
  .ogc-det .ok{color:#45dcb4;font-weight:bold}.ogc-det .ko{color:#ff6b7a}
  .ogc-pls{position:absolute;left:2px;bottom:1px;z-index:6;pointer-events:none;font:bold 10px/1.2 Arial,sans-serif;background:rgba(10,13,25,.88);color:#e6eaf5;border-radius:3px;padding:0 3px;white-space:nowrap}
  .ogc-pls .ok{color:#45dcb4}.ogc-pls .ko{color:#ff6b7a}.ogc-pls .w{color:#ffd36b}
  .ogc-rb{position:absolute;left:50%;transform:translateX(-50%);top:2px;z-index:6;pointer-events:none;text-align:center;font:10px/1.15 Arial,sans-serif;color:#e6eaf5;white-space:nowrap;background:rgba(10,13,25,.82);border-radius:3px;padding:1px 4px}
  .ogc-rb.ko{color:#ff6b7a;font-weight:bold}.ogc-rb.w{color:#ffd36b}
  #ogc table.emp{width:100%;border-collapse:collapse;font-size:12px}#ogc table.emp td{padding:3px 2px;border-top:1px solid #1d2546}#ogc table.emp td.n{text-align:right}
  /* --- style intégré au jeu (maquette A) --- */
  #ogc{background:radial-gradient(circle at 30% 0%,#13202f,#060a10 70%);border:1px solid #2b3a4c;border-radius:8px;font-family:Verdana,Arial,sans-serif;color:#c9d4df;padding:0 0 8px}
  #ogc .top{background:linear-gradient(#1d2a3a,#121b27);border:1px solid #2b3a4c;border-radius:6px;margin:8px 8px 0;padding:7px 10px}
  #ogc .ttl{color:#8fb7dc}#ogc .ttl small{color:#6f9fc8}
  #ogc .ib{background:#111a25;border-color:#2b3a4c;color:#8fb7dc}
  #ogc .sec{border:0;padding:8px 8px 0}
  #ogc h4{color:#8fb7dc;font-weight:bold;font-size:12px}
  #ogc .oc-main{border:1px solid #2b3a4c;border-left:4px solid #5fbf3f;border-radius:6px;background:linear-gradient(#1a2535,#101823);padding:10px}
  #ogc .oc-main.wait{border-left-color:#ffb347}#ogc .oc-main.urg{border-left-color:#ff6b6b}
  #ogc .oc-pn{font-weight:bold;font-size:12px;color:#e9eef3}#ogc .oc-pn span{color:#6f9fc8;font-weight:normal}
  #ogc .oc-th{position:relative;flex:none;border-radius:3px;border:1px solid #3c5068;background:linear-gradient(135deg,#5d6a76,#1d252e 65%,#2a333d);overflow:hidden}
  #ogc .oc-th b{position:absolute;right:2px;bottom:0;font-weight:bold;color:#ff9b1a;text-shadow:0 1px 2px #000,0 0 2px #000}
  #ogc .oc-tag{display:inline-block;padding:0 6px;border-radius:3px;font-weight:bold;font-size:10px;line-height:16px}
  #ogc .t-b{background:#4f6f94;color:#0b1118}#ogc .t-bfv{background:#2f6d2a;color:#d9f5cf}#ogc .t-rfv{background:#6d7a24;color:#f1f5cf}#ogc .t-r{background:#6c5296;color:#eee4ff}
  #ogc .t-now{background:#2f6d2a;color:#d9f5cf}#ogc .t-wait{background:#6a4a12;color:#ffe2b0}#ogc .t-urg{background:#7a2020;color:#ffd0d0}
  #ogc .oc-name{font-size:15px;color:#fff;margin-top:4px}
  #ogc .oc-btns{display:flex;gap:6px;margin-top:10px}
  #ogc a.oc-go{flex:1;text-align:center;padding:7px 0;border-radius:4px;background:linear-gradient(#5fbf3f,#3a8a26);color:#0b1a06;font-weight:bold;font-size:12px;text-decoration:none}
  #ogc button.oc-why{padding:0 10px;border-radius:4px;border:1px solid #2b3a4c;background:#111a25;color:#8fb7dc;font-size:12px;cursor:pointer}
  #ogc .oc-chips{display:flex;gap:5px;flex-wrap:wrap}
  #ogc .oc-chip{padding:3px 6px;border-radius:5px;border:1px solid #2b3a4c;background:#111a25;color:#8a98a8;font:bold 11px Verdana,Arial,sans-serif;cursor:pointer}
  #ogc .oc-chip.on{border-color:#6f9fc8;background:#1b2a3c;color:#e9eef3}
  #ogc .oc-list{border:1px solid #2b3a4c;border-radius:6px;background:#0d141d;padding:6px}
  #ogc .oc-row{display:flex;align-items:center;gap:8px;margin-top:5px;padding:5px;border:1px solid #1f2b39;border-radius:5px;background:linear-gradient(#141e2b,#0f1620)}
  #ogc .oc-row:first-child{margin-top:0}
  #ogc .oc-n{width:14px;text-align:center;color:#6f9fc8;font-size:11px}
  #ogc .oc-rt{text-align:right;font-size:11px;white-space:nowrap}
  #ogc .al{border-left:3px solid #2b3a4c;background:linear-gradient(#141e2b,#0f1620);border-radius:4px;padding:5px 8px;margin:5px 0}
  #ogc .oc-al{display:block;border:1px solid #1f2b39;border-left:4px solid #6f9fc8;border-radius:5px;background:linear-gradient(#141e2b,#0f1620);padding:6px 8px;margin-top:5px}
  #ogc .oc-al .h{font-weight:bold;font-size:12px;color:#8fb7dc}#ogc .oc-al .x{font-size:11px;color:#a9b5c2;margin-top:2px}
  #ogc .oc-al.bad{border-left-color:#ff7b7b}#ogc .oc-al.bad .h{color:#ff9b9b}
  #ogc .oc-al.warn{border-left-color:#ffb347}#ogc .oc-al.warn .h{color:#ffcf7a}
  #ogc .oc-al.ok{border-left-color:#5fbf3f}#ogc .oc-al.ok .h{color:#7fdc5f}
  #ogc .oc-bar{height:6px;border-radius:3px;background:#1f2b39;margin-top:3px;overflow:hidden}#ogc .oc-bar i{display:block;height:6px;border-radius:3px}
  #ogc .oc-raid{margin-top:8px;padding:7px 8px;border-radius:4px;background:#2a1518;border:1px solid #5a2a30;font-size:12px;color:#ffb3b3}
  #ogc .oc-raid.safe{background:#13261a;border-color:#2a5a32;color:#b8f0c0}
  body.ogc-compact #planet{height:64px!important;min-height:0!important;background-position:center!important;background-size:cover!important;overflow:hidden!important}
  body.ogc-compact #banner_skyscraper,body.ogc-compact #bannerSkyscrapercomponent,body.ogc-compact .adsBanner,body.ogc-compact #promoBanner{display:none!important}`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'ogc'; document.body.appendChild(box);
  const stopProp = e => e.stopPropagation(); ['keydown', 'keyup', 'keypress'].forEach(ev => box.addEventListener(ev, stopProp));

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
    const busy = (t => t && t.end > Date.now() ? (t.end - Date.now()) / 36e5 : 0)((D.timers || {})[(a && a.research ? 'research' : 'building:' + pid)]);
    if (a && !ready && !a.urgent && a.start > busy + 0.1) {
      const r = ratio(), val = [1, r[0] / r[1], r[0] / r[2]];
      const lack = [0, 1, 2].map(i => Math.max(0, a.c[i] - st[i])), extra = [0, 1, 2].map(i => Math.max(0, st[i] - a.c[i]));
      const need = lack.reduce((t, v, i) => t + v * val[i], 0), have = extra.reduce((t, v, i) => t + v * val[i], 0);
      if (need > 0 && have >= need * 1.05 && a.start > 0.5) {
        const give = extra.map((v, i) => v * val[i]).indexOf(Math.max(...extra.map((v, i) => v * val[i])));
        out.push(`<span class="go">Marchand</span> : échange environ ${kf(need * 1.05 / val[give])} ${RN[give]} contre ${lack.map((v, i) => v > 0 ? kf(v) + ' ' + RN[i] : '').filter(Boolean).join(' + ')} pour lancer ${busy > 0 ? 'dès la fin du chantier en cours' : 'maintenant'} au lieu de dans ${dur(a.start)}.`);
      }
    }
    // énergie
    const en = energy(p); if (en.net < 0) out.push(`<span class="bad">Énergie ${fmt(en.net)}</span> : tes mines tournent au ralenti, la priorité est de rétablir l’énergie.`);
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
      const maxPl = Math.min(15, S.astro ? Math.ceil(S.astro / 2) + 1 : 1), nb = S.nbPlanets || 1;
      if (nb < maxPl) out.push(`<span class="go">Colonisation</span> : ${maxPl - nb} emplacement${maxPl - nb > 1 ? 's' : ''} libre${maxPl - nb > 1 ? 's' : ''} pour une nouvelle planète (positions 7 à 9 pour la taille).`);
      else if (Math.max(p.mm, p.cm) >= 12) out.push(`Pour coloniser, monte <b>Astrophysique</b> au niveau ${S.astro % 2 ? S.astro + 2 : S.astro + 1} : une colonie rapporte souvent plus qu’un niveau de mine.`);
    }
    return out;
  }
  let wasReady = null;
  function notifyReady(p, a, ready) {
    if (wasReady === false && ready && typeof GM_notification === 'function') {
      try { GM_notification({ title: 'OGame Conseil · ' + p.name, text: 'Tu peux lancer : ' + a.act, timeout: 15000 }); } catch (e) { /* notifications indisponibles */ }
    }
    wasReady = ready;
  }

  // sections du panneau ouvertes ou fermées : on garde le choix d'un affichage à l'autre
  const isOpen = (k, def) => S.secs && k in S.secs ? S.secs[k] : (k === 'away' && S.awayOpen) || def;
  const LVL = t => (String(t).match(/(\d+)\s*$/) || [])[1];
  const baseTitle = document.title;
  const relPos = el => { if (el && getComputedStyle(el).position === 'static') el.style.position = 'relative'; };
  const complete = x => x && x.type !== 'moon' && !missing(x).length;
  // état d'une planète : prochaine action, chantier en cours, hangar plein
  function status(id) {
    const x = D.planets[id]; if (!complete(x)) return null;
    const pl = plan({ ...x, _id: id }, 1), t = (D.timers || {})['building:' + id];
    const st = stockNowS(x), full = [0, 1, 2].some(i => st[i] >= capOf([x.sm, x.sc, x.sd][i]));
    return { next: pl[0] || null, build: t && t.end > Date.now() ? t : null, full, prod: prodOf(x), st };
  }
  function planetList() {
    document.querySelectorAll('.ogc-pls').forEach(e => e.remove());
    document.querySelectorAll('#planetList .smallplanet[id^="planet-"]').forEach(el => {
      const st = status(el.id.replace('planet-', '')); if (!st) return;
      const parts = [];
      if (st.full) parts.push('<span class="ko">⚠</span>');
      if (st.build) parts.push('🔨 ' + esc(clock((st.build.end - Date.now()) / 36e5)));
      else if (st.next) parts.push(st.next.start <= 0.0001 ? '<span class="ok">✓ prêt</span>' : '<span class="w">⏳ ' + esc(clock(st.next.start)) + '</span>');
      if (!parts.length) return;
      relPos(el); const d = document.createElement('div'); d.className = 'ogc-pls'; d.innerHTML = parts.join(' '); el.appendChild(d);
    });
  }
  function resourceBar() {
    document.querySelectorAll('.ogc-rb').forEach(e => e.remove());
    const x = D.planets[pid]; if (!complete(x)) return;
    const pr = prodOf(x), st = stockNowS(x), cp = [capOf(x.sm), capOf(x.sc), capOf(x.sd)];
    ['resources_metal', 'resources_crystal', 'resources_deuterium'].forEach((id, i) => {
      const el = document.getElementById(id); if (!el) return;
      const host = el.closest('[id$="_box"]') || el.parentElement; relPos(host);
      const h = pr[i] > 0 ? (cp[i] - st[i]) / pr[i] : Infinity, full = st[i] >= cp[i];
      const d = document.createElement('div'); d.className = 'ogc-rb' + (full ? ' ko' : h < 8 ? ' w' : '');
      d.innerHTML = esc((pr[i] >= 0 ? '+' : '') + kf(pr[i]) + '/h') + '<br>' + esc(full ? 'PLEIN' : isFinite(h) ? 'plein ' + dur(h) : '');
      host.appendChild(d);
    });
  }
  function tileDetails() {
    document.querySelectorAll('.ogc-det').forEach(e => e.remove());
    const x = D.planets[pid]; if (!complete(x) || S.badges === false) return;
    const st = stockNowS(x), pr = prodOf(x);
    document.querySelectorAll('[data-technology]').forEach(li => {
      const k = DET[li.getAttribute('data-technology')]; if (!k) return;
      const lv = RESEARCH_KEYS.includes(k) ? S[k] : x[k]; if (lv == null) return;
      const c = (COST[k] || XCOST[k])(lv);
      const lack = [0, 1, 2].map(i => Math.max(0, c[i] - st[i]));
      const d = document.createElement('div'); d.className = 'ogc-det';
      if (!lack.some(v => v > 0)) d.innerHTML = '<span class="ok">✓ prêt</span>';
      else {
        const t = Math.max(...[0, 1, 2].map(i => lack[i] > 0 ? (pr[i] > 0 ? lack[i] / pr[i] : Infinity) : 0));
        d.innerHTML = `<span class="ko">manque ${lack.map((v, i) => v > 0 ? kf(v) + ' ' + 'MCD'[i] : '').filter(Boolean).join(' ')}</span><span>${isFinite(t) ? 'à ' + esc(clock(t)) : 'production nulle'}</span>`;
      }
      relPos(li); li.appendChild(d);
    });
  }
  // ---------- déconnexion : ressources exposées, fleetsave et défense (calculs uniquement) ----------
  const DEF = { d401: ['Lanceur de missiles', [2000, 0, 0]], d402: ['Artillerie laser légère', [1500, 500, 0]], d403: ['Artillerie laser lourde', [6000, 2000, 0]], d404: ['Canon de Gauss', [20000, 15000, 2000]],
    d405: ['Artillerie à ions', [5000, 3000, 0]], d406: ['Lanceur de plasma', [50000, 50000, 30000]], d407: ['Petit bouclier', [10000, 10000, 0]], d408: ['Grand bouclier', [50000, 50000, 0]] };
  // ---------- défense : objectif = butin possible pendant l'absence choisie ----------
  const DEFPL = { d401: 'Lanceurs de missiles', d402: 'Artilleries laser légères', d403: 'Artilleries laser lourdes', d404: 'Canons de Gauss', d405: 'Artilleries à ions', d406: 'Lanceurs de plasma', d407: 'Petit bouclier', d408: 'Grand bouclier' };
  const defShare = () => (S.defShare ?? 20) / 100;
  const defValue = p => Object.keys(DEF).reduce((t, k) => t + (p[k] || 0) * mse(...DEF[k][1]), 0);
  function exposure(p, h) {
    const st0 = stockNowS(p), pr = prodOf(p), cp = [capOf(p.sm), capOf(p.sc), capOf(p.sd)];
    const ret = st0.map((v, i) => v >= cp[i] ? v : Math.min(cp[i], v + Math.max(0, pr[i]) * h));
    return { st0, pr, cp, ret, lootV: mse(...ret.map(v => v * 0.5)) };
  }
  const defDeficit = p => { const ex = exposure(p, Number(S.away) || 8); return ex.lootV > 5000 ? Math.max(0, ex.lootV - defValue(p)) : 0; };
  function defensePlan(p, next) {
    const ex = exposure(p, Number(S.away) || 8), cur = defValue(p), target = ex.lootV;
    if (target <= 5000 || defShare() === 0) return null;
    const deficit = Math.max(0, target - cur);
    const items = [];
    if (deficit > 0) {
      const nLM = Math.ceil(deficit * 0.6 / 2000), nLL = Math.ceil(deficit * 0.4 / mse(1500, 500, 0));
      items.push({ id: 401, key: 'd401', n: nLM, unit: [2000, 0, 0] }, { id: 402, key: 'd402', n: nLL, unit: [1500, 500, 0] });
      if (!p.d407 && target > 40000) items.push({ id: 407, key: 'd407', n: 1, unit: [10000, 10000, 0] });
    }
    // ce qui est possible maintenant, en gardant de quoi lancer la prochaine construction
    let avail = ex.st0.slice();
    if (next && next.start <= 0.0001) avail = avail.map((v, i) => v - next.c[i]);
    items.forEach(it => { let k = 0; while (k < it.n && it.unit.every((u, i) => avail[i] >= u)) { avail = avail.map((v, i) => v - it.unit[i]); k++; } it.now = k; });
    const rate = defShare() * mse(...ex.pr.map(v => Math.max(0, v)));
    return { target, cur, deficit, items, eta: deficit > 0 && rate > 0 ? deficit / rate : 0 };
  }
  function defenseSection(p, next) {
    const d = defensePlan(p, next); if (!d) return '';
    const pct = Math.min(100, d.cur / d.target * 100);
    const head = `<div class="oc-main ${d.deficit > 0 ? 'wait' : ''}" style="border-left-width:4px"><div style="display:flex;justify-content:space-between;font-size:11px"><span class="mute">Défense / butin possible (${Number(S.away) || 8} h)</span><span>${kf(d.cur)} / ${kf(d.target)}</span></div>
      <div class="oc-bar" style="height:8px"><i style="height:8px;width:${pct.toFixed(0)}%;background:${d.deficit > 0 ? '#ffb347' : '#5fbf3f'}"></i></div>
      <div style="font-size:11px;margin-top:6px" class="${d.deficit > 0 ? 'mute' : 'go'}">${d.deficit > 0 ? `Objectif atteint vers ${clock(d.eta)} en y consacrant ${Math.round(defShare() * 100)} % de ta production.` : 'Défense suffisante : un raid te coûterait plus qu’il ne rapporte.'}</div></div>`;
    const rows = d.items.map(it => `<div class="oc-row">${thumb(it.id, '+' + it.n, 42)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:#e9eef3">${it.n > 1 ? DEFPL[it.key] : DEF[it.key][0]}</div><div class="mute" style="font-size:11px">${kf(it.unit[0] * it.n)} M${it.unit[1] ? ' · ' + kf(it.unit[1] * it.n) + ' C' : ''}</div></div><div class="oc-rt"><div class="${it.now ? 'go' : 'mute'}">${it.now ? it.now + ' maintenant' : 'plus tard'}</div></div></div>`).join('');
    return `<div class="sec"><h4>Défense <span class="oc-tag" style="background:#7a4a2a;color:#ffe0cc">D</span> <span class="mute" style="font-weight:normal">chantier spatial, en parallèle des bâtiments</span></h4>${head}${rows ? `<div class="oc-list" style="margin-top:6px">${rows}</div>` : ''}</div>`;
  }

  function awaySection(p, next) {
    const h = Number(S.away) || 8, st0 = stockNowS(p), pr = prodOf(p), cp = [capOf(p.sm), capOf(p.sc), capOf(p.sd)];
    const ret = st0.map((v, i) => v >= cp[i] ? v : Math.min(cp[i], v + Math.max(0, pr[i]) * h));
    const loot = ret.map(v => v * 0.5), lootV = mse(...loot);
    // capacité de transport : +5 % par niveau d'hyperespace, +25 % pour le Collecteur
    const bonus = (1 + 0.05 * (S.hyper || 0)) * (isCol() ? 1.25 : 1), capGT = 25000 * bonus, capPT = 5000 * bonus;
    const total = st0[0] + st0[1] + st0[2], haveCap = (p.gt || 0) * capGT + (p.pt || 0) * capPT;
    const needGT = Math.ceil(Math.max(0, total - haveCap) / capGT);
    const defV = Object.keys(DEF).reduce((t, k) => t + (p[k] || 0) * mse(...DEF[k][1]), 0);
    const bar = (lab, i, col) => { const full = ret[i] >= cp[i]; return `<div style="margin-top:5px;font-size:11px"><div style="display:flex;justify-content:space-between"><span>${lab}</span><span style="${full ? 'color:#ff7b7b' : ''}">${kf(ret[i])}${full ? ' · plein' : ''}</span></div><div class="oc-bar"><i style="width:${Math.min(100, ret[i] / cp[i] * 100).toFixed(0)}%;background:${full ? '#ff7b7b' : col}"></i></div></div>`; };
    const todo = [];
    if (next && next.start <= 0.0001) todo.push({ id: techOf(next), q: LVL(next.act), name: nameOf(next), sub: `à lancer maintenant · dépense ${kf(mse(...next.c))}` });
    if (total > 10000) todo.push({ id: 203, q: haveCap >= total ? (p.gt || 0) : needGT, name: 'Grands transporteurs', sub: haveCap >= total ? `ta flotte suffit pour tout emporter (${kf(haveCap)})` : `il en manque ${needGT} pour un fleetsave complet${p.gt == null && p.pt == null ? ' · ouvre le Chantier spatial' : ''}` });
    if (lootV > 5000) {
      if (defV >= lootV) todo.push({ id: 401, q: p.d401 || 0, name: 'Défense suffisante', sub: `${kf(defV)} éq. métal pour ${kf(lootV)} de butin possible` });
      else { const miss = lootV - defV, nLM = Math.ceil(miss * 0.6 / 2000), nLL = Math.ceil(miss * 0.4 / mse(1500, 500, 0));
        todo.push({ id: 401, q: nLM, name: 'Lanceurs de missiles', sub: `+ ${nLL} artilleries laser légères${!p.d407 && lootV > 40000 ? ', puis un petit bouclier' : ''}${Object.keys(DEF).every(k => p[k] == null) ? ' · ouvre la page Défense' : ''}` }); }
    }
    return `<details${isOpen('away', false) ? ' open' : ''} data-d="away"><summary>Je me déconnecte</summary>
      <div class="oc-main wait" style="margin-top:6px;border-left-width:1px"><div style="display:flex;justify-content:space-between;align-items:center"><span class="mute" style="font-size:11px">Sur la planète à ton retour</span>
      <label class="mute" style="font-size:11px">pendant <select data-k="away">${[1, 2, 4, 6, 8, 10, 12, 24].map(v => `<option value="${v}"${v === h ? ' selected' : ''}>${v} h</option>`).join('')}</select></label></div>
      ${bar('Métal', 0, '#b9c2cc')}${bar('Cristal', 1, '#5fb6f0')}${bar('Deutérium', 2, '#4fd6b0')}
      <div class="oc-raid${lootV > 20000 ? '' : ' safe'}">Un raid pourrait emporter environ <b>${kf(lootV)} éq. métal</b> (50 % du stock).</div></div>
      ${todo.length ? `<h4 style="margin-top:8px">Avant de partir</h4><div class="oc-list">${todo.map(t => `<div class="oc-row">${thumb(t.id, t.q, 42)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:#e9eef3">${esc(t.name)}</div><div class="mute" style="font-size:11px">${esc(t.sub)}</div></div></div>`).join('')}</div>` : ''}
      <div class="mute" style="font-size:10px;margin-top:6px">Calculs uniquement : c'est toi qui lances les constructions et la flotte. 70 % des défenses détruites se reconstruisent.</div></details>`;
  }


  // ---------- fiche ouverte (bâtiment, recherche, forme de vie) : coût et bonus lus dans le jeu ----------
  function openDetail() {
    let box2 = document.querySelector('#technologydetails, .technologydetails, #technologydetails_wrapper');
    if (!box2 || !/N[ée]cessaire pour le niveau/i.test(box2.textContent)) {
      box2 = [...document.querySelectorAll('div')].filter(d => !d.closest('#ogc') && /N[ée]cessaire pour le niveau\s*\d+/i.test(d.textContent)).sort((a, b) => a.textContent.length - b.textContent.length)[0];
      // remonter jusqu'au bloc qui contient aussi le titre et la description
      while (box2 && box2.parentElement && !/Niveau\s*\d+/.test(box2.textContent.replace(/N[ée]cessaire pour le niveau\s*\d+/i, ''))) box2 = box2.parentElement;
    }
    if (!box2) return null;
    const txt = box2.innerText || box2.textContent;
    const lvl = intOf((txt.match(/N[ée]cessaire pour le niveau\s*(\d+)/i) || [])[1]);
    const name = (box2.querySelector('h3, h2, .title, [class*="title"]')?.textContent || txt.split('\n').find(l => l.trim()) || '').replace(/Niveau\s*\d+/i, '').trim().slice(0, 60);
    // coûts : éléments marqués métal / cristal / deutérium / énergie
    const cost = [0, 0, 0]; let energy = 0, found = false;
    box2.querySelectorAll('[class*="metal"], [class*="crystal"], [class*="deuterium"], [class*="energy"]').forEach(e => {
      const c = e.className, v = Number(e.getAttribute('data-value')) || intOf(e.getAttribute('title')) || intOf(e.textContent); if (!v) return;
      if (/metal/.test(c)) cost[0] = Math.max(cost[0], v); else if (/crystal/.test(c)) cost[1] = Math.max(cost[1], v);
      else if (/deuterium/.test(c)) cost[2] = Math.max(cost[2], v); else if (/energy/.test(c)) energy = Math.max(energy, v);
      found = true;
    });
    // bonus de production dans la description : « … production de métal … 1,5 % »
    let bonus = null;
    const m = txt.match(/production[^.%]{0,60}?(m[ée]tal|cristal|deut[ée]rium|ressources)[^%]{0,40}?(\d+(?:[.,]\d+)?)\s*%/i) || txt.match(/(\d+(?:[.,]\d+)?)\s*%[^.]{0,40}?production[^.]{0,30}?(m[ée]tal|cristal|deut[ée]rium|ressources)/i);
    if (m) { const pct = parseFloat((/\d/.test(m[2]) ? m[2] : m[1]).replace(',', '.')), res = (/\d/.test(m[2]) ? m[1] : m[2]).toLowerCase(); bonus = { pct, res }; }
    return { name, lvl, cost, energy, found, bonus };
  }
  function detailSection(p) {
    const d = openDetail(); if (!d || !d.lvl) return '';
    const pr = prodOf(p), hourV = mse(...pr.map(v => Math.max(0, v))), cV = mse(...d.cost);
    const lines = [];
    if (d.found) lines.push(`Coût : ${kf(d.cost[0])} M · ${kf(d.cost[1])} C · ${kf(d.cost[2])} D${d.energy ? ' · ' + kf(d.energy) + ' énergie' : ''} = <b>${hourV > 0 ? dur(cV / hourV) : '—'}</b> de production.`);
    else lines.push('<span class="mute">Je n’arrive pas à lire le coût sur cette fiche : envoie une capture à Claude.</span>');
    if (d.bonus) {
      const i = /m[ée]tal/.test(d.bonus.res) ? [0] : /cristal/.test(d.bonus.res) ? [1] : /deut/.test(d.bonus.res) ? [2] : [0, 1, 2];
      const gain = mse(...[0, 1, 2].map(k => i.includes(k) ? Math.max(0, pr[k]) * d.bonus.pct / 100 : 0));
      if (gain > 0 && d.found) lines.push(`Bonus lu : +${d.bonus.pct} % ${esc(d.bonus.res)} → +${kf(gain * 24)} éq. métal/jour, <b>rentable en ${dur(cV / gain)}</b> (une mine se rentabilise ici en ${dur(Math.min(...['mm', 'cm', 'dm'].map(k => mse(...COST[k](p[k])) / Math.max(1e-9, pm({ ...p, [k]: p[k] + 1 }) - pm(p)))))}).`);
    } else if (d.found) {
      lines.push('Pas de bonus de production direct : ce bâtiment sert à la population, à la nourriture ou à débloquer d’autres éléments.');
      if (hourV > 0 && cV < hourV) lines.push('<span class="go">Quasi gratuit</span> (moins d’une heure de production) : construis-le quand sa file est libre.');
    }
    if (/component=lf/.test(location.search)) lines.push('<span class="mute">Les formes de vie ont leur propre file de construction : elles ne retardent pas tes mines.</span>');
    return `<div class="sec"><h4>Fiche ouverte · ${esc(d.name || 'élément')} niveau ${d.lvl}</h4>${lines.map(t => `<div class="al">${t}</div>`).join('')}</div>`;
  }

  function tabTitle(a) {
    let pre = '';
    if (a) pre = a.start <= 0.0001 ? '✓ Prêt · ' : '⏳ ' + dur(a.start) + ' · ';
    document.title = pre + baseTitle;
  }
  function empire() {
    const ids = Object.keys(D.planets).filter(id => complete(D.planets[id])); if (!ids.length) return '';
    let T = [0, 0, 0], ST = [0, 0, 0];
    const rows = ids.map(id => { const st = status(id); st.prod.forEach((v, i) => T[i] += v); st.st.forEach((v, i) => ST[i] += v);
      const x = D.planets[id], nx = st.build ? '🔨 ' + clock((st.build.end - Date.now()) / 36e5) : st.next ? (st.next.start <= 0.0001 ? '<span class="go">✓ prêt</span>' : '⏳ ' + clock(st.next.start)) : '';
      return `<tr><td>${esc(x.name)}${st.full ? ' <span class="bad">⚠</span>' : ''}</td><td class="n">${kf(mse(...st.prod))}/h</td><td class="n">${nx}</td></tr>`; }).join('');
    return `<details${isOpen('emp', /component=overview/.test(location.search)) ? ' open' : ''} data-d="emp"><summary>Empire · ${ids.length} planète${ids.length > 1 ? 's' : ''}</summary>
      <div style="margin-top:6px" class="mute">Production : ${kf(T[0])} M · ${kf(T[1])} C · ${kf(T[2])} D /h<br>Par jour : ${kf(T[0] * 24)} M · ${kf(T[1] * 24)} C · ${kf(T[2] * 24)} D<br>En stock : ${kf(ST[0])} M · ${kf(ST[1])} C · ${kf(ST[2])} D</div>
      <table class="emp">${rows}</table></details>`;
  }
  // ---------- images des bâtiments : reprises des tuiles du jeu déjà affichées ----------
  function cacheIcons() {
    D.icons = D.icons || {}; let ch = false;
    document.querySelectorAll('[data-technology]').forEach(li => {
      const id = li.getAttribute('data-technology'); if (!id || D.icons[id]) return;
      const cand = [li, ...li.querySelectorAll('*')].filter(e => !e.closest('#ogc') && !e.classList.contains('ogc-badge') && !e.classList.contains('ogc-det'));
      for (const e of cand) {
        const cs = getComputedStyle(e), bi = cs.backgroundImage, r = e.getBoundingClientRect();
        if (bi && bi !== 'none' && /^url\("https:\/\/[^"]+"\)$/.test(bi) && r.width >= 30 && r.height >= 30) {
          const ic = D.icons[id] = { bi, pos: cs.backgroundPosition, size: cs.backgroundSize, w: r.width, h: r.height }; ch = true;
          // planche d'images (sprite) à sa taille d'origine : on mesure l'image pour pouvoir la réduire
          if (ic.size === 'auto' || ic.size === 'auto auto') { const im = new Image(); im.onload = () => { ic.size = im.naturalWidth + 'px ' + im.naturalHeight + 'px'; save(); safeRender(); }; im.src = bi.slice(5, -2); }
          break;
        }
        if (e.tagName === 'IMG' && /^https:\/\//.test(e.src) && r.width >= 30) { D.icons[id] = { src: e.src, w: r.width, h: r.height }; ch = true; break; }
      }
    });
    if (ch) save();
  }
  const scalePx = (v, f) => String(v).replace(/(-?\d+(?:\.\d+)?)px/g, (_, n) => (Number(n) * f).toFixed(1) + 'px');
  function thumb(id, lvl, size) {
    const ic = (D.icons || {})[id]; let st = `width:${size}px;height:${size}px;`;
    if (ic && ic.bi) { const f = size / Math.max(ic.w, ic.h);
      st += `background-image:${ic.bi};background-repeat:no-repeat;background-position:${ic.size === 'cover' || ic.size === 'contain' ? 'center' : scalePx(ic.pos, f)};background-size:${ic.size === 'auto' ? (ic.w * f).toFixed(1) + 'px ' + (ic.h * f).toFixed(1) + 'px' : /px/.test(ic.size) ? scalePx(ic.size, f) : ic.size};`; }
    else if (ic && ic.src) st += `background-image:url("${ic.src.replace(/"/g, '%22')}");background-size:cover;background-position:center;`;
    return `<div class="oc-th" style="${esc(st)}">${lvl != null ? `<b style="font-size:${size > 50 ? 15 : 12}px">${esc(lvl)}</b>` : ''}</div>`;
  }
  const techOf = x => TECH[x.key === 'energy' ? (/satellite/.test(x.extra) ? 'sats' : 'solar') : x.key];
  const nameOf = x => String(x.act).replace(/\s+\d+\s*$/, '');
  const goHref = x => `${location.pathname}?page=ingame&component=${x.research ? 'research' : 'supplies'}&cp=${encodeURIComponent(pid)}`;

  function alertCard(t) {
    const lvl = /class="bad"|PLEIN|plein</.test(t) || /class="bad"/.test(t) ? 'bad' : /plein dans|Usine|robots/.test(t) ? 'warn' : /class="go"/.test(t) ? 'ok' : '';
    const i = t.indexOf(' : '), title = i > 0 ? t.slice(0, i) : t, text = i > 0 ? t.slice(i + 3) : '';
    return `<div class="oc-al ${lvl}"><div class="h">${title.replace(/<\/?(span|b)[^>]*>/g, '')}</div>${text ? `<div class="x">${text}</div>` : ''}</div>`;
  }

  function render() {
    cacheIcons();
    const p = D.planets[pid], side = S.side === 'left' ? 'l' : 'r';
    box.className = side + (S.open ? '' : ' mini');
    // s'il y a la place, le panneau se met à côté du jeu pour ne pas cacher la liste des planètes
    box.style.left = box.style.right = '';
    const W = Math.min(330, window.innerWidth - 20);
    if (side === 'r') { const r = document.querySelector('#planetList, #rechts')?.getBoundingClientRect(); if (r && window.innerWidth - r.right >= W + 16) box.style.left = (r.right + 8) + 'px'; }
    else { const r = document.querySelector('#links, #menuTable')?.getBoundingClientRect(); if (r && r.left >= W + 16) box.style.left = (r.left - W - 8) + 'px'; }
    const head = `<div class="top"><div class="ttl">OGame Conseil ${S.open ? `<small>· ${esc(p.name)}${p.coords ? ' [' + esc(p.coords) + ']' : ''}</small>` : ''}</div>
      ${S.open ? '<button class="ib" data-a="side" title="Changer de côté">⇆</button>' : ''}<button class="ib" data-a="fold" title="${S.open ? 'Replier' : 'Déplier'}">${S.open ? '—' : '▸'}</button></div>`;
    if (!S.open) {
      const pl0 = complete(p) ? plan(p, 8) : [];
      badges(pl0); defBadges(pl0); tileDetails(); planetList(); resourceBar(); tabTitle(pl0[0]); document.body.classList.toggle('ogc-compact', S.compact === true);
      box.innerHTML = head; return;
    }
    let main = '', planHtml = '', alerts = [], pl = [];
    if (p.type === 'moon') main = '<div class="mute">Lune : pas de mines ici. Passe sur une planète pour voir les conseils.</div>';
    else {
      const miss = missing(p);
      if (miss.length) main = `<div class="mute">Pour calculer, ouvre une fois sur ${esc(p.name)} : <b style="color:#fff">${miss.join(', ')}</b>${S.plasma === 0 ? ', puis Recherche' : ''}.</div>`;
      else {
        pl = plan(p, 8);
        if (!pl.length) main = '<div class="mute">Rien à calculer.</div>';
        else {
          const a = pl[0], ready = a.start <= 0.0001, st = stockNowS(p);
          const chip = (v, i) => v ? `<span class="${st[i] < v ? 'lack' : ''}"><i class="dot" style="background:${['#c7cdd8', '#6cc6ff', '#45dcb4'][i]}"></i>${kf(v)}</span>` : '';
          const cls = a.urgent ? 'urg' : ready ? '' : 'wait';
          main = `<div class="oc-main ${cls}"><div class="oc-pn">${esc(p.name)} <span>[${esc(p.coords || '')}]</span></div>
            <div style="display:flex;gap:10px;margin-top:8px;align-items:flex-start">${thumb(techOf(a), LVL(a.act), 60)}
            <div style="flex:1;min-width:0"><span class="oc-tag ${a.research ? 't-r' : 't-b'}">${a.research ? 'R' : 'B'}</span> <span class="oc-tag ${a.urgent ? 't-urg' : ready ? 't-now' : 't-wait'}">${a.urgent ? 'Urgent' : ready ? 'Maintenant' : 'À ' + clock(a.start)}</span>
            <div class="oc-name">${esc(nameOf(a))}</div>${a.extra ? `<div class="mute" style="font-size:11px">${esc(a.extra)}</div>` : ''}${!ready ? `<div class="mute" style="font-size:11px">dans ${dur(a.start)}</div>` : ''}</div></div>
            <div class="chips" style="margin-top:8px">${a.c.map(chip).join('')}<span class="mute">${dur(a.time)} · rentable en ${dur(a.pay)}</span></div>
            ${S.why ? `<div class="mute" style="font-size:11px;margin-top:6px">Gain : +${kf(a.gain * 24)} éq. métal par jour. C'est l'action qui se rentabilise le plus tôt en comptant l'attente des ressources${a.extra ? ', avec ce qu’il faut en plus pour l’énergie ou les hangars' : ''}.</div>` : ''}
            <div class="oc-btns"><a class="oc-go" data-a="goto" data-t="${esc(techOf(a) || '')}" href="${esc(goHref(a))}">Aller au bâtiment</a><button class="oc-why" data-a="why">${S.why ? 'Masquer' : 'Pourquoi ?'}</button></div></div>`;
          const filt = S.filter || 'all';
          const rows = pl.slice(1).map((x, i) => ({ x, n: i + 2 })).filter(o => filt === 'all' || (filt === 'r' ? o.x.research : !o.x.research));
          const cntB = pl.filter(x => !x.research).length, cntR = pl.filter(x => x.research).length;
          const T = D.timers || {}, lfb = T['lfbuilding:' + pid], lfr = T.lfresearch;
          const st2 = t => t && t.end > Date.now() ? '🔨 ' + clock((t.end - Date.now()) / 36e5) : 'libre';
          planHtml = `<div class="oc-chips" style="margin-bottom:6px"><button class="oc-chip${filt === 'all' ? ' on' : ''}" data-a="filter" data-f="all">Tout</button><button class="oc-chip${filt === 'b' ? ' on' : ''}" data-a="filter" data-f="b"><span class="oc-tag t-b">B</span> ${cntB}</button><button class="oc-chip${filt === 'r' ? ' on' : ''}" data-a="filter" data-f="r"><span class="oc-tag t-r">R</span> ${cntR}</button><span class="oc-chip" title="File des bâtiments de forme de vie"><span class="oc-tag t-bfv">BFV</span> ${st2(lfb)}</span><span class="oc-chip" title="File des recherches de forme de vie"><span class="oc-tag t-rfv">RFV</span> ${st2(lfr)}</span></div>
            <div class="oc-list">${rows.map(o => `<div class="oc-row"><span class="oc-n">${o.n}</span>${thumb(techOf(o.x), LVL(o.x.act), 42)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:#e9eef3">${esc(nameOf(o.x))}</div><div class="mute" style="font-size:11px">${esc(o.x.extra || 'rentable en ' + dur(o.x.pay))}</div></div><div class="oc-rt"><div>${o.x.start <= 0.0001 ? 'prêt' : clock(o.x.start)}</div><div class="mute">${dur(o.x.pay)}</div></div></div>`).join('') || '<div class="mute" style="padding:6px">Rien dans ce filtre.</div>'}</div>`;
          alerts = advice(p, a, ready);
          notifyReady(p, a, ready);
        }
      }
    }
    badges(pl); defBadges(pl); tileDetails(); planetList(); resourceBar(); tabTitle(pl[0]);
    document.body.classList.toggle('ogc-compact', S.compact === true);
    const emp = empire();
    const tm = Object.values(D.timers || {}).filter(t => t.end > Date.now()).sort((x, y) => x.end - y.end);
    const nA = (p.arr || []).filter(x => x.at > Date.now());
    box.innerHTML = head + `<div class="sec">${main}</div>` +
      (planHtml ? `<div class="sec"><h4>Ensuite</h4>${planHtml}</div>` : '') +
      (alerts.length ? `<div class="sec"><h4>Conseils et alertes</h4>${alerts.map(alertCard).join('')}</div>` : '') +
      (tm.length || nA.length ? `<div class="sec">${tm.length ? `<h4>En cours</h4>${tm.map(t => `<div class="al">${esc((t.planet ? t.planet + ' · ' : '') + t.what)} <span class="mute">→ ${clock((t.end - Date.now()) / 36e5)}</span></div>`).join('')}` : ''}${nA.length ? `<h4 style="margin-top:6px">Arrivages</h4>${nA.map(x => `<div class="al">${clock((x.at - Date.now()) / 36e5)} <span class="mute">· ${kf(x.m)} M · ${kf(x.c)} C · ${kf(x.d)} D</span></div>`).join('')}` : ''}</div>` : '') +
      (complete(p) && p.type !== 'moon' ? defenseSection(p, pl[0]) : '') +
      (complete(p) ? detailSection(p) : '') +
      (complete(p) ? `<div class="sec">${awaySection(p, pl[0])}</div>` : '') +
      (emp ? `<div class="sec">${emp}</div>` : '') +
      `<div class="sec"><details${isOpen('set', false) ? ' open' : ''} data-d="set"><summary>Réglages</summary><div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <select data-k="cls" title="Classe"><option value="collector">Collecteur</option><option value="general">Général</option><option value="discoverer">Explorateur</option></select>
        <label class="mute">Dév. x<input data-k="speed" type="number" min="1" max="100" style="width:46px"></label>
        <label class="mute">Recherche x<input data-k="rspeed" type="number" min="1" max="100" style="width:46px"></label>
        <button class="bt" data-a="sound">${S.sound === false ? '🔇 Son coupé' : '🔔 Son activé'}</button>
        <button class="bt" data-a="badges">${S.badges === false ? 'Repères : non' : 'Repères : oui'}</button>
        <label class="mute">Défense <select data-k="defShare">${[0, 10, 20, 30, 50].map(v => `<option value="${v}"${v === (S.defShare ?? 20) ? ' selected' : ''}>${v} %</option>`).join('')}</select></label>
        <button class="bt" data-a="compact">${S.compact ? 'Mode compact : oui' : 'Mode compact : non'}</button>
        <button class="bt" data-a="copy">Copier pour le site</button></div><div class="mute" data-msg style="margin-top:4px"></div>
        <div class="mute" style="margin-top:6px;font-size:11px">Lu sur cette page : planète ✓ · ressources ${DIAG.res ? '✓' : '✗'} · ${DIAG.lv} niveau${DIAG.lv > 1 ? 'x' : ''} · température ${DIAG.temp ? '✓' : '✗'}${DIAG.real ? ' · production réelle ✓' : ''} · v2.6</div>
        ${P.calib ? `<div class="mute" style="font-size:11px">Calibrage : M ×${P.calib[0].toFixed(2)} · C ×${P.calib[1].toFixed(2)} · D ×${P.calib[2].toFixed(2)}</div>` : '<div class="mute" style="font-size:11px">Ouvre « Paramétrage de la production » pour caler les calculs sur ta production réelle.</div>'}
      </details></div>`;
    const sel = box.querySelector('[data-k=cls]'); if (sel) sel.value = S.cls;
    const inp = box.querySelector('[data-k=speed]'); if (inp) inp.value = S.speed || 1;
    const inr = box.querySelector('[data-k=rspeed]'); if (inr) inr.value = rsp();
  }

  // repères sur les tuiles des bâtiments : rang dans le plan, disponibilité, rentabilité
  function defBadges(pl) {
    const p = D.planets[pid]; if (!complete(p) || S.badges === false) return;
    const d = defensePlan(p, pl[0]); if (!d) return;
    d.items.forEach(it => {
      const li = document.querySelector(`[data-technology="${it.id}"]`); if (!li) return;
      relPos(li); const b = document.createElement('div'); b.className = 'ogc-badge';
      b.innerHTML = `<b class="${it.now ? '' : 'w'}">D +${it.n}</b><span>${it.now ? it.now + ' maintenant' : 'plus tard'}</span>`;
      li.appendChild(b); if (it.now) li.classList.add('ogc-on');
    });
  }
  function badges(pl) {
    document.querySelectorAll('.ogc-badge').forEach(e => e.remove());
    document.querySelectorAll('.ogc-on,.ogc-soon').forEach(e => e.classList.remove('ogc-on', 'ogc-soon'));
    if (S.badges === false) return;
    const seen = new Set();
    pl.forEach((x, i) => {
      const key = x.key === 'energy' ? (/satellite/.test(x.extra) ? 'sats' : 'solar') : x.key, id = TECH[key];
      if (!id || seen.has(id)) return; seen.add(id);
      const li = document.querySelector(`[data-technology="${id}"]`); if (!li) return;
      if (getComputedStyle(li).position === 'static') li.style.position = 'relative';
      const ready = x.start <= 0.0001;
      if (i === 0) li.classList.add(ready ? 'ogc-on' : 'ogc-soon');
      const b = document.createElement('div'); b.className = 'ogc-badge';
      const lv = LVL(x.act);
      b.innerHTML = `<b class="${i === 0 ? (ready ? '' : 'w') : 'o'}">#${i + 1}${lv ? ' → ' + lv : ''}</b><span>${ready ? 'prêt' : esc(clock(x.start))}</span><span>rentable ${esc(dur(x.pay))}</span>`;
      li.appendChild(b);
    });
  }

  box.addEventListener('click', e => {
    const act = e.target.closest('[data-a]')?.dataset.a;
    if (act === 'fold') { S.open = !S.open; save(); safeRender(); return; }
    if (act === 'side') { S.side = S.side === 'left' ? 'right' : 'left'; save(); safeRender(); return; }
    if (act === 'badges') { S.badges = S.badges === false; save(); safeRender(); return; }
    if (act === 'compact') { S.compact = !S.compact; save(); safeRender(); return; }
    if (act === 'why') { S.why = !S.why; save(); safeRender(); return; }
    if (act === 'filter') { S.filter = e.target.closest('[data-f]').dataset.f; save(); safeRender(); return; }
    if (act === 'goto') {
      // bâtiment déjà affiché sur cette page : on le montre au lieu de recharger
      const li = document.querySelector(`[data-technology="${e.target.closest('[data-t]').dataset.t}"]`);
      if (li) { e.preventDefault(); li.scrollIntoView({ behavior: 'smooth', block: 'center' }); li.animate([{ outline: '4px solid #5fbf3f' }, { outline: '4px solid transparent' }], { duration: 1200, iterations: 2 }); }
      return;
    }
    if (e.target.dataset.a === 'sound') { S.sound = S.sound === false; save(); if (S.sound) beep(); safeRender(); return; }
    if (e.target.dataset.a === 'copy') {
      const data = JSON.stringify({ ...exportData(D), cur: 'p' + pid });
      const msg = box.querySelector('[data-msg]');
      navigator.clipboard.writeText(data).then(() => { msg.textContent = 'Copié : colle-le dans Sauvegarde > Code texte > Importer sur le site.'; }, () => { msg.textContent = 'Copie impossible dans ce navigateur.'; });
    }
  });
  box.addEventListener('toggle', e => { const d = e.target.dataset && e.target.dataset.d; if (d) { S.secs = S.secs || {}; S.secs[d] = e.target.open; save(); } }, true);
  box.addEventListener('change', e => {
    const k = e.target.dataset.k; if (!k) return;
    S[k] = k === 'speed' || k === 'rspeed' ? Math.max(1, Number(e.target.value) || 1) : k === 'away' ? Number(e.target.value) || 8 : k === 'defShare' ? Number(e.target.value) || 0 : e.target.value; save(); safeRender();
  });

  const safeRender = () => { if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; try { render(); } catch (err) { box.innerHTML = '<div class="b">OGame Conseil · erreur : ' + esc(err && err.message || err) + '</div>'; } };
  safeRender();
  setInterval(safeRender, 60000);
  let rzT = null; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(safeRender, 300); });
  // la liste des flottes se charge après la page : on la relit quand elle change
  let evT = null;
  const mine = n => n && n.nodeType === 1 ? (n.id === 'ogc' || ['ogc-badge', 'ogc-det', 'ogc-pls', 'ogc-rb'].some(c => n.classList?.contains(c)) || !!n.closest?.('#ogc')) : (n?.parentElement ? mine(n.parentElement) : false);
  // fenêtre « Paramètres du serveur » : vitesses de développement et de recherche
  function readServerSettings() {
    const t = document.body.innerText || '';
    const dv = t.match(/Vitesse de d[ée]veloppement\s*:\s*x\s*(\d+)/i), rv = t.match(/Vitesse de recherche\s*:\s*x\s*(\d+)/i);
    let ch = false;
    if (dv && Number(dv[1]) !== S.speed) { S.speed = Number(dv[1]); ch = true; }
    if (rv && Number(rv[1]) !== S.rspeed) { S.rspeed = Number(rv[1]); ch = true; }
    if (ch) { save(); safeRender(); }
  }
  let ssT = null;
  let lastDetail = '';
  const detailSig = () => { const d = document.querySelector('#technologydetails, .technologydetails'); const t = d ? d.textContent : ''; const m = t.match(/N[ée]cessaire pour le niveau\s*\d+/i); return m ? (t.slice(0, 80) + m[0]) : (/N[ée]cessaire pour le niveau/i.test(document.body.innerText) ? 'x' + (document.body.innerText.match(/N[ée]cessaire pour le niveau\s*\d+/i) || [''])[0] : ''); };
  const evObs = new MutationObserver(recs => { clearTimeout(ssT); ssT = setTimeout(() => { readServerSettings(); const sg = detailSig(); if (sg !== lastDetail) { lastDetail = sg; safeRender(); } }, 400); });
  evObs.observe(document.body, { childList: true, subtree: true });
  const evObs2 = new MutationObserver(recs => { if (recs.every(r => mine(r.target) || [...r.addedNodes, ...r.removedNodes].every(mine))) return; clearTimeout(evT); evT = setTimeout(() => { if (readEvents()) safeRender(); }, 500); });
  evObs2.observe(document.body, { childList: true, subtree: true });
  if (readEvents()) safeRender();
  readCountdowns(); safeRender(); setTimeout(() => { readCountdowns(); safeRender(); }, 2000);
  setInterval(checkTimers, 5000);
})();
