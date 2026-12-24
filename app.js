"use strict";
const DEPOT = "mathchat900/manage-your-city-stats", GH = "https://github.com/" + DEPOT;
const DISTANT = `https://raw.githubusercontent.com/${DEPOT}/main/data/donnees.json`;
const app = document.getElementById("app"), bulle = document.getElementById("bulle");
const J = 864e5;
let coffre = null, cleAes = null, D = null, CFG = {}, periode = 30;

// ---------- petits outils ----------
function el(nom, attrs, ...enfants) {
  const svg = ["svg", "path", "line", "rect", "circle", "text", "g"].includes(nom);
  const e = svg ? document.createElementNS("http://www.w3.org/2000/svg", nom) : document.createElement(nom);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "c") e.style.setProperty("--c", v);
    else if (k === "larg") e.style.width = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const x of enfants.flat()) if (x != null && x !== false) e.append(x);
  return e;
}
const lien = (t, url, cls) => el("a", { href: /^https:\/\//.test(url || "") ? url : null, target: "_blank", rel: "noopener noreferrer", class: cls }, t);
const nb = (x, d = 0) => x == null ? "–" : x.toLocaleString("fr-FR", { maximumFractionDigits: d });
const court = x => Math.abs(x) >= 1e4 ? x.toLocaleString("fr-FR", { notation: "compact", maximumFractionDigits: 1 }) : nb(x, Math.abs(x) < 10 ? 1 : 0);
const pct = x => nb(x, 1) + " %", minutes = x => nb(x, 1) + " min", robux = x => nb(x) + " R$";
const jour = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const jourUTC = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const heure = t => new Date(t).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function ilYa(t) {
  const m = Math.round((Date.now() - new Date(t)) / 6e4);
  return m < 2 ? "à l'instant" : m < 60 ? `il y a ${m} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} jours`;
}
const memoire = { lire: k => { try { return localStorage.getItem(k); } catch { return null; } }, ecrire: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const oct = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));

// ---------- données chiffrées ----------
async function charger() {
  for (const u of [DISTANT, "data/donnees.json"]) {
    try {
      const r = await fetch(u + "?t=" + Math.floor(Date.now() / 6e4), { cache: "no-store" });
      if (r.ok) return coffre = await r.json();
    } catch {}
  }
  return null;
}
async function deriver(mdp) {
  const m = await crypto.subtle.importKey("raw", new TextEncoder().encode(mdp.normalize("NFC").trim()), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: oct(coffre.sel), iterations: coffre.it }, m, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
}
async function ouvrir(k) {
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: oct(coffre.iv) }, k, oct(coffre.d));
  D = JSON.parse(new TextDecoder().decode(clair)); cleAes = k;
}

// ---------- entrée ----------
function porte(message) {
  D = cleAes = null;
  const champ = el("input", { type: "password", id: "mdp", autocomplete: "current-password", required: true });
  const garder = el("input", { type: "checkbox", id: "garder" }), err = el("p", { class: "erreur", role: "alert" }, message || "");
  const ok = el("button", { class: "plein", type: "submit" }, "Ouvrir");
  app.replaceChildren(el("div", { class: "porte" }, el("img", { src: "img/icone.png", alt: "" }), el("h1", {}, "Statistiques de Manage Your City"),
    el("form", { onsubmit: async e => {
      e.preventDefault(); ok.disabled = true; ok.textContent = "Ouverture…"; err.textContent = "";
      try {
        await charger();
        const k = await deriver(champ.value); await ouvrir(k);
        memoire.ecrire("cle", garder.checked ? btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("raw", k)))) : null);
        afficher(); window.scrollTo(0, 0);
      } catch { err.textContent = "Mot de passe incorrect."; ok.disabled = false; ok.textContent = "Ouvrir"; champ.select(); }
    } }, el("label", { for: "mdp" }, "Mot de passe"), champ, el("label", { class: "coche" }, garder, "Rester connecté sur cet appareil"), err, ok)));
  champ.focus();
}
function installation() {
  app.replaceChildren(el("div", { class: "porte" }, el("img", { src: "img/icone.png", alt: "" }), el("h1", {}, "Statistiques de Manage Your City"), el("p", {}, "Le panel est en ligne. Il manque encore le mot de passe.")),
    el("div", { class: "carte guide", style: "max-width:620px;margin:28px auto 0" }, el("h3", {}, "Mise en route"),
      el("ol", {}, el("li", {}, "Ouvre la page des secrets et crée ", el("code", {}, "PANEL_PASSWORD"), " avec un mot de passe de 12 caractères au moins."),
        el("li", {}, "Ouvre la page « Statistiques » et clique sur « Run workflow »."), el("li", {}, "Attends une minute, puis recharge cette page.")),
      el("div", { class: "rangee" }, lien("1. Créer le mot de passe", GH + "/settings/secrets/actions/new", "btn plein"), lien("2. Lancer le relevé", GH + "/actions/workflows/stats.yml", "btn"))));
}

// ---------- graphiques ----------
function graduations(min, max) {
  if (min === max) max = min + 1;
  const brut = (max - min) / 3, p = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 5, 10].map(k => k * p).find(s => s >= brut), l = [];
  for (let v = Math.floor(min / pas) * pas; v < max + pas * .999; v += pas) l.push(+v.toFixed(10));
  return l;
}
function montrerBulle(x, y, titre, lignes) {
  bulle.replaceChildren(el("div", { class: "gris" }, titre), ...lignes.map(l => el("div", { c: l.c }, lignes.length > 1 && el("i"), el("b", {}, l.v), el("span", {}, l.n))));
  bulle.hidden = false;
  const b = bulle.getBoundingClientRect();
  bulle.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, x - b.width / 2)) + "px";
  bulle.style.top = (y - b.height - 14 < 8 ? y + 18 : y - b.height - 14) + "px";
}
const cacher = () => { bulle.hidden = true; };
// series : [{ nom, c, pts: [[temps, valeur]…] }]
function dessiner(zone, { series, barres, fmt, date, zero, entier }) {
  const W = Math.max(240, zone.clientWidth), H = 190, ts = [...new Set(series.flatMap(s => s.pts.map(p => p[0])))].sort((a, b) => a - b);
  const vals = series.flatMap(s => s.pts.map(p => p[1])), base = barres || zero;
  let g = graduations(base ? 0 : Math.min(...vals), Math.max(...vals, base ? 1e-9 : -Infinity));
  if (entier) g = g.filter(Number.isInteger).length > 1 ? g.filter(Number.isInteger) : [Math.floor(g[0]), Math.floor(g[0]) + 1];
  const y0 = g[0], y1 = g[g.length - 1], ga = 10 + Math.max(...g.map(v => fmt.axe(v).length)) * 7, dr = 14, ht = 20, ba = 24;
  const t0 = ts[0], t1 = ts[ts.length - 1], pas = barres ? (W - ga - dr) / (Math.round((t1 - t0) / J) + 1) : 0;
  const X = t => barres ? ga + pas * (Math.round((t - t0) / J) + .5) : t1 === t0 ? (ga + W - dr) / 2 : ga + (t - t0) / (t1 - t0) * (W - ga - dr), Y = v => H - ba - (v - y0) / (y1 - y0) * (H - ht - ba);
  const s = el("svg", { viewBox: `0 0 ${W} ${H}`, height: H, tabindex: 0, role: "img", "aria-label": series.map(q => `${q.nom} : ${fmt.val(q.pts[q.pts.length - 1][1])} (dernière valeur)`).join(", ") });
  for (const v of g) s.append(el("line", { x1: ga, x2: W - dr, y1: Y(v), y2: Y(v), stroke: "var(--grille)" }), el("text", { x: ga - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt.axe(v)));
  s.append(el("text", { x: ga, y: H - 5, "text-anchor": t1 === t0 ? "start" : "start" }, date(t0)));
  if (t1 !== t0 && date(t0) !== date(t1)) s.append(el("text", { x: W - dr, y: H - 5, "text-anchor": "end" }, date(t1)));
  const repere = el("line", { y1: ht, y2: H - ba, stroke: "var(--gris)", visibility: "hidden" }), traits = [];
  s.append(repere);
  for (const q of series) {
    if (barres) {
      const l = Math.min(24, Math.max(1.5, pas - 2));
      for (const [t, v] of q.pts) {
        const h = Math.max(0, H - ba - Y(v)), r = Math.min(4, h, l / 2), x = X(t) - l / 2;
        if (h <= 0) continue;
        const p = el("path", { fill: q.c, d: `M${x},${H - ba}v${-(h - r)}q0,${-r} ${r},${-r}h${l - 2 * r}q${r},0 ${r},${r}v${h - r}z` });
        p.t = t; traits.push(p); s.append(p);
      }
    } else {
      const d = q.pts.map(([t, v], i) => (i ? "L" : "M") + X(t).toFixed(1) + "," + Y(v).toFixed(1)).join("");
      if (series.length === 1 && q.pts.length > 1) s.append(el("path", { d: `${d}L${X(q.pts[q.pts.length - 1][0])},${H - ba}L${X(q.pts[0][0])},${H - ba}z`, fill: q.c, "fill-opacity": .1 }));
      s.append(el("path", { d, fill: "none", stroke: q.c, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      const [t, v] = q.pts[q.pts.length - 1];
      s.append(el("circle", { cx: X(t), cy: Y(v), r: 4.5, fill: q.c, stroke: "var(--carte)", "stroke-width": 2 }));
    }
  }
  const ronds = series.map(q => { const c = el("circle", { r: 4.5, fill: q.c, stroke: "var(--carte)", "stroke-width": 2, visibility: "hidden" }); if (!barres) s.append(c); return c; });
  let ici = -1;
  const viser = i => {
    ici = i; const t = ts[i], b = s.getBoundingClientRect(), k = b.width / W, lignes = [];
    series.forEach((q, n) => {
      const p = q.pts.find(a => a[0] === t); ronds[n].setAttribute("visibility", p ? "visible" : "hidden");
      if (p) { ronds[n].setAttribute("cx", X(t)); ronds[n].setAttribute("cy", Y(p[1])); lignes.push({ v: fmt.val(p[1]), n: q.nom, c: q.c, y: Y(p[1]) }); }
    });
    if (barres) traits.forEach(p => p.setAttribute("opacity", p.t === t ? 1 : .55)); else { repere.setAttribute("x1", X(t)); repere.setAttribute("x2", X(t)); repere.setAttribute("visibility", "visible"); }
    montrerBulle(b.left + X(t) * k, b.top + Math.min(...lignes.map(l => l.y)) * k, fmt.date ? fmt.date(t) : date(t), lignes);
  };
  const quitter = () => { ici = -1; cacher(); repere.setAttribute("visibility", "hidden"); ronds.forEach(c => c.setAttribute("visibility", "hidden")); traits.forEach(p => p.setAttribute("opacity", 1)); };
  const bouger = e => { const b = s.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W; let m = 0; ts.forEach((t, i) => { if (Math.abs(X(t) - x) < Math.abs(X(ts[m]) - x)) m = i; }); viser(m); };
  s.addEventListener("pointermove", bouger); s.addEventListener("pointerdown", bouger); s.addEventListener("pointerleave", quitter); s.addEventListener("blur", quitter);
  s.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); viser(Math.max(0, Math.min(ts.length - 1, (ici < 0 ? ts.length : ici) + d))); } });
  zone.replaceChildren(s);
}
let aDessiner = [];
function graphique(titre, sous, opt) {
  const debut = periode ? Date.now() - periode * J : 0;
  const series = opt.series.map(s => ({ ...s, pts: s.pts.filter(p => p[0] >= debut && p[1] != null) })).filter(s => s.pts.length);
  const f = opt.fmt || nb, date = opt.utc ? jourUTC : jour, o = { ...opt, series, date, fmt: { val: f, axe: f === pct ? v => court(v) + " %" : court, date: opt.utc ? null : heure } };
  const zone = el("div", { class: "zone" }), tete = el("header", {}, el("div", {}, el("h3", {}, titre), sous && el("p", { class: "gris" }, sous)));
  const carte = el("article", { class: "carte" }, tete);
  if (!series.length || (!opt.barres && new Set(series.flatMap(s => s.pts.map(p => p[0]))).size < 2)) {
    carte.append(el("div", { class: "vide" }, opt.vide || "La courbe apparaîtra après quelques relevés.")); return carte;
  }
  if (opt.series.length > 1) carte.append(el("div", { class: "legende" }, series.map(s => el("span", { c: s.c }, el("i"), s.nom + " : ", el("b", {}, f(s.pts[s.pts.length - 1][1]))))));
  const ts = [...new Set(series.flatMap(s => s.pts.map(p => p[0])))].sort((a, b) => b - a);
  let tableau = false;
  const b = el("button", { type: "button", onclick: () => {
    tableau = !tableau; b.textContent = tableau ? "Courbe" : "Tableau"; cacher();
    if (tableau) zone.replaceChildren(el("div", { class: "defile" }, el("table", {}, el("tr", {}, el("th", {}, "Date"), series.map(s => el("th", {}, s.nom))),
      ts.slice(0, 400).map(t => el("tr", {}, el("td", {}, opt.utc ? date(t) : heure(t)), series.map(s => { const p = s.pts.find(a => a[0] === t); return el("td", {}, p ? f(p[1]) : "–"); }))))));
    else dessiner(zone, o);
  } }, "Tableau");
  tete.append(b);
  if (opt.series.length === 1) { const [t, v] = series[0].pts[series[0].pts.length - 1]; carte.append(el("p", { class: "dernier" }, el("b", {}, f(v)), " le " + date(t))); }
  carte.append(zone); aDessiner.push(() => { if (!tableau && zone.isConnected) dessiner(zone, o); });
  return carte;
}
function classement(titre, sous, lignes, c, noms) {
  const total = lignes.reduce((s, l) => s + l[1], 0) || 1, max = Math.max(...lignes.map(l => l[1]));
  return el("article", { class: "carte" }, el("header", {}, el("div", {}, el("h3", {}, titre), el("p", { class: "gris" }, sous))),
    lignes.map(([n, v]) => el("div", { class: "rang", c }, el("span", {}, noms(n)), el("div", {}, el("i", { larg: v / max * 100 + "%" })), el("b", {}, pct(v / total * 100)))));
}

// ---------- tuiles ----------
function serie(source, champ) { return D.releves.filter(r => r[source] && r[source][champ] != null).map(r => [Date.parse(r.t), r[source][champ]]); }
function evolution(pts, f = nb) {
  const debut = periode ? Date.now() - periode * J : 0, l = pts.filter(p => p[0] >= debut);
  if (l.length < 2) return el("div", { class: "delta" }, "premier relevé");
  const d = l[l.length - 1][1] - l[0][1], quand = "depuis le " + jour(l[0][0]);
  return el("div", { class: "delta" }, d ? el("span", { class: d > 0 ? "monte" : "baisse" }, (d > 0 ? "▲ +" : "▼ −") + f(Math.abs(d)) + " ") : "stable ", quand);
}
const tuile = (nom, val, bas) => el("div", { class: "tuile" }, el("div", { class: "nom" }, nom), el("div", { class: "val" }, val), bas);
const tuileSuivie = (nom, src, champ) => { const p = serie(src, champ); return p.length ? tuile(nom, nb(p[p.length - 1][1]), evolution(p)) : null; };
function videos(l, avecPartages) {
  if (!l || !l.length) return null;
  const tri = [...l].sort((a, b) => b.vues - a.vues);
  return el("article", { class: "carte large" }, el("header", {}, el("div", {}, el("h3", {}, "Les vidéos"), el("p", { class: "gris" }, "De la plus vue à la moins vue"))), el("div", { class: "defile" },
    el("table", {}, el("tr", {}, ["Vidéo", "Vues", "J'aime", "Commentaires", avecPartages && "Partages", "Publiée"].filter(Boolean).map(t => el("th", {}, t))),
      tri.map(v => el("tr", {}, el("td", { class: "long" }, lien(v.titre, v.url)), el("td", {}, nb(v.vues)), el("td", {}, nb(v.jaime)), el("td", {}, nb(v.com)), avecPartages && el("td", {}, nb(v.part)), el("td", {}, jour(v.le)))))));
}
const titre = (t, c, ...liens) => el("div", { class: "titre", c }, el("span", { class: "pastille" }), el("h2", {}, t), liens);
const guide = (t, intro, etapes, boutons) => el("article", { class: "carte guide large" }, el("h3", {}, t), intro && el("p", { class: "gris" }, intro), el("ol", {}, etapes.map(e => el("li", {}, e))), el("div", { class: "rangee" }, boutons));
const alerte = t => el("article", { class: "carte alerte large" }, "⚠ " + t);
const code = t => el("code", {}, t), SECRETS = GH + "/settings/secrets/actions/new", RUN = GH + "/actions/workflows/stats.yml";

// ---------- sections ----------
function sectionRoblox() {
  const c = "var(--roblox)", e = D.etat || {}, a = D.analytics || {}, der = [...D.releves].reverse().find(r => r.roblox), r = der && der.roblox, s = el("section", {}, titre("Le jeu sur Roblox", c, lien("Page du jeu", "https://www.roblox.com/games/" + CFG.placeId)));
  if (e.roblox && e.roblox !== "ok") s.append(alerte("Le dernier relevé Roblox n'a pas marché. Les chiffres affichés sont ceux d'avant."));
  if (r) {
    const votes = (r.plus || 0) + (r.moins || 0), ligne = serie("roblox", "enLigne"), debut = periode ? Date.now() - periode * J : 0, pic = Math.max(...ligne.filter(p => p[0] >= debut).map(p => p[1]), 0);
    s.append(el("div", { class: "tuiles" }, tuile("Joueurs en ligne", nb(r.enLigne), el("div", { class: "delta" }, `record relevé : ${nb(pic)}`)), tuileSuivie("Visites", "roblox", "visites"), tuileSuivie("Favoris", "roblox", "favoris"),
      tuile("Avis positifs", votes ? pct(r.plus / votes * 100) : "–", el("div", { class: "delta" }, `${nb(r.plus)} pour, ${nb(r.moins)} contre`)), tuileSuivie("Abonnés à ton profil", "roblox", "abonnes")));
  }
  const g = el("div", { class: "grille" }, graphique("Total des visites", "Relevé chaque heure", { series: [{ nom: "Visites", c, pts: serie("roblox", "visites") }], entier: true }),
    graphique("Joueurs en ligne", "Au moment de chaque relevé", { series: [{ nom: "En ligne", c, pts: serie("roblox", "enLigne") }], zero: true, entier: true }));
  s.append(g);
  if (e.analytics === "refus") g.append(alerte("Roblox a refusé la clé. Vérifie qu'elle a le droit universe.analytics:read sur ce jeu et qu'elle n'a pas expiré."));
  else if (e.analytics === "panne") g.append(alerte("Le dernier relevé des statistiques détaillées n'a pas marché. Prochain essai dans une heure."));
  if (!a.jours) {
    if (e.analytics === "absent") g.append(guide("Brancher les statistiques détaillées", "Joueurs par jour, retour le lendemain, temps de jeu, Robux gagnés, provenance des joueurs.", [
      ["Crée une clé API Roblox. Donne-lui le système ", code("universe-analytics"), ", le droit ", code("universe.analytics:read"), ", et seulement ce jeu."],
      ["Sur la page des secrets GitHub, crée ", code("ROBLOX_API_KEY"), " et colle la clé dedans. Ne l'envoie à personne."], ["Lance un relevé, attends une minute, puis clique sur Actualiser."]],
      [lien("1. Créer la clé", "https://create.roblox.com/dashboard/credentials", "btn plein"), lien("2. Ajouter le secret", SECRETS, "btn"), lien("3. Lancer un relevé", RUN, "btn")]));
    return s;
  }
  const pts = m => (a.jours[m] || []).map(([d, v]) => [Date.parse(d + "T00:00:00Z"), v]);
  // Roblox peut donner un taux entre 0 et 1 ou entre 0 et 100 : on ramène tout à des %
  const taux = m => { const p = pts(m), f = p.length && Math.max(...p.map(x => x[1])) <= 1 ? 100 : 1; return p.map(([t, v]) => [t, v * f]); };
  const u = { utc: true, vide: "Pas encore assez de joueurs pour que Roblox donne ce chiffre." };
  const carte = (t, sous, m, o) => graphique(t, sous, { ...u, ...o, series: [{ nom: t, c, pts: (o && o.taux ? taux : pts)(m) }] });
  g.append(
    carte("Joueurs par jour", "Joueurs différents", "DailyActiveUsers", { barres: true, entier: true }), carte("Parties par jour", "Nombre de connexions", "Visits", { barres: true, entier: true }),
    graphique("Joueurs qui reviennent", "Part des nouveaux joueurs revenus", { ...u, zero: true, fmt: pct, series: [{ nom: "Le lendemain", c, pts: taux("ForwardD1Retention") }, { nom: "7 jours après", c: "var(--tiktok)", pts: taux("ForwardD7Retention") }] }),
    carte("Durée d'une partie", "Moyenne en minutes", "AverageSessionLengthMinutes", { zero: true, fmt: minutes }), carte("Robux gagnés par jour", null, "DailyRevenue", { barres: true, fmt: robux }), carte("Joueurs qui achètent", "Part des joueurs du jour", "PayingUsersCVR", { zero: true, taux: true, fmt: pct }),
    carte("Personnes qui voient le jeu", "Dans les listes de Roblox, par jour", "UniqueUsersWithImpressions", { barres: true, entier: true }), carte("Clics depuis l'accueil", "Part des personnes qui lancent le jeu après l'avoir vu recommandé", "RFYPlayThroughRate", { zero: true, taux: true, fmt: pct }),
    carte("Départs en moins d'une minute", "Joueurs venus de l'accueil. Plus c'est bas, mieux c'est.", "RFYDuration0To60", { zero: true, taux: true, fmt: pct }), carte("Record de joueurs en même temps", "Par jour", "PeakConcurrentPlayers", { barres: true, entier: true }));
  const p = a.part || {}, mots = { Phone: "Téléphone", Mobile: "Téléphone", Tablet: "Tablette", Computer: "Ordinateur", Desktop: "Ordinateur", Console: "Console" }, sources = { "Home Recommendations": "Recommandations de l'accueil", HomeRecommendations: "Recommandations de l'accueil", Home: "Accueil", Search: "Recherche", Friends: "Amis", Profile: "Profil", External: "Hors de Roblox", Ads: "Publicité", Other: "Autres", Charts: "Classements", "Direct Links": "Liens directs", Notifications: "Notifications" };
  let pays; try { pays = new Intl.DisplayNames("fr", { type: "region" }); } catch {}
  const nomPays = n => { try { return /^[A-Z]{2}$/.test(n) && pays ? pays.of(n) : n; } catch { return n; } }, sous = "Joueurs par jour, sur 28 jours";
  if ((p.AcquisitionSource || []).length) g.append(classement("D'où viennent les joueurs", sous, p.AcquisitionSource, c, n => sources[n] || n));
  if ((p.Platform || []).length) g.append(classement("Sur quel appareil", sous, p.Platform, c, n => mots[n] || n));
  if ((p.Country || []).length) g.append(classement("Dans quel pays", sous, p.Country, c, nomPays));
  if (a.le) s.append(el("p", { class: "gris", style: "margin-top:10px" }, `Statistiques détaillées relevées ${ilYa(a.le)}. Roblox met un à deux jours à compléter les derniers jours.`));
  return s;
}
function sectionTiktok() {
  const c = "var(--tiktok)", e = D.etat || {}, compte = "https://www.tiktok.com/@" + CFG.tiktok, a = serie("tiktok", "abonnes").length || serie("tiktok", "vues").length;
  const s = el("section", {}, titre("TikTok", c, lien("@" + CFG.tiktok, compte)));
  if (e.tiktok === "panne" || e.tiktok === "refus") s.append(alerte("Le dernier relevé TikTok n'a pas marché. Il faut peut-être reconnecter le compte."));
  if (a) s.append(el("div", { class: "tuiles" }, tuileSuivie("Abonnés", "tiktok", "abonnes"), tuileSuivie("Vues", "tiktok", "vues"), tuileSuivie("J'aime", "tiktok", "jaime"), tuileSuivie("Vidéos", "tiktok", "videos")));
  const g = el("div", { class: "grille" }); s.append(g);
  if (a) g.append(graphique("Vues", "Total du compte", { series: [{ nom: "Vues", c, pts: serie("tiktok", "vues") }], entier: true }), graphique("Abonnés", null, { series: [{ nom: "Abonnés", c, pts: serie("tiktok", "abonnes") }], entier: true }), videos(D.videos && D.videos.tiktok, true) || "");
  if (!CFG.tiktokClientKey) {
    const boite = guide(a ? "Mettre à jour les chiffres TikTok" : "Ajouter tes chiffres TikTok", "TikTok ne donne pas ses chiffres librement. Tu peux les saisir ici, même depuis ton téléphone.", [
      "Regarde tes chiffres dans l'application TikTok.", "Ouvre la page de saisie, clique sur « Run workflow » et remplis les cases TikTok.", "Valide, attends une minute, puis clique sur Actualiser."], [lien("Saisir mes chiffres", RUN, "btn plein"), lien("Mon compte TikTok", compte, "btn")]);
    g.append(boite);
  } else if (!a || e.tiktok !== "ok") g.append(guide("Connecter ton compte TikTok", null, ["Clique sur « Connecter » et accepte sur TikTok.", "Tu reviens ici avec un code : copie-le.", "Lance un relevé en collant ce code dans la case « Code de connexion TikTok »."],
    [lien("Connecter", `https://www.tiktok.com/v2/auth/authorize/?client_key=${encodeURIComponent(CFG.tiktokClientKey)}&response_type=code&scope=user.info.basic,user.info.stats,video.list&redirect_uri=${encodeURIComponent(location.origin + location.pathname)}&state=stats`, "btn plein"), lien("Lancer un relevé", RUN, "btn")]));
  return s;
}
function sectionYoutube() {
  const c = "var(--youtube)", e = D.etat || {}, a = serie("youtube", "vues").length, s = el("section", {}, titre("YouTube", c, CFG.youtube && lien("Ma chaîne", CFG.youtube)));
  if (e.youtube === "panne" || e.youtube === "refus") s.append(alerte("Le dernier relevé YouTube n'a pas marché. Vérifie la clé et le lien de la chaîne."));
  const g = el("div", { class: "grille" });
  if (a) {
    s.append(el("div", { class: "tuiles" }, tuileSuivie("Abonnés", "youtube", "abonnes"), tuileSuivie("Vues", "youtube", "vues"), tuileSuivie("Vidéos", "youtube", "videos")));
    g.append(graphique("Vues", "Total de la chaîne", { series: [{ nom: "Vues", c, pts: serie("youtube", "vues") }], entier: true }), graphique("Abonnés", null, { series: [{ nom: "Abonnés", c, pts: serie("youtube", "abonnes") }], entier: true }), videos(D.videos && D.videos.youtube) || "");
  } else g.append(guide("Brancher ta chaîne YouTube", null, [["Écris le lien de ta chaîne dans ", code("config.json"), ", sur la ligne « youtube »."], ["Dans Google Cloud, active « YouTube Data API v3 » et crée une clé API (gratuit)."],
    ["Colle la clé dans un secret GitHub nommé ", code("YOUTUBE_API_KEY"), "."], "Lance un relevé, attends une minute, puis clique sur Actualiser."],
    [lien("1. Ajouter le lien", GH + "/edit/main/config.json", "btn plein"), lien("2. Créer la clé", "https://console.cloud.google.com/apis/library/youtube.googleapis.com", "btn"), lien("3. Ajouter le secret", SECRETS, "btn"), lien("4. Lancer un relevé", RUN, "btn")]));
  s.append(g); return s;
}

// ---------- page ----------
function afficher() {
  aDessiner = []; cacher();
  const vieux = Date.now() - new Date(D.maj) > 4 * 36e5;
  const maj = el("button", { type: "button", onclick: async () => {
    maj.disabled = true; maj.textContent = "…"; await charger();
    try { await ouvrir(cleAes); afficher(); } catch { porte("Le mot de passe a changé. Tape le nouveau."); }
  } }, "Actualiser");
  app.replaceChildren(el("div", { class: "tete" }, el("img", { src: "img/icone.png", alt: "" }), el("div", {}, el("h1", {}, "Manage Your City"), el("p", { class: "gris" }, "Dernier relevé " + ilYa(D.maj))),
    el("div", { class: "actions" }, maj, el("button", { type: "button", onclick: () => { memoire.ecrire("cle", null); porte(); } }, "Verrouiller"))),
    el("nav", { class: "barre", "aria-label": "Période" }, [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"], [0, "Tout"]].map(([n, t]) => el("button", { type: "button", "aria-pressed": String(periode === n), onclick: () => { const y = scrollY; periode = n; afficher(); scrollTo(0, y); } }, t))),
    vieux ? alerte("Le relevé automatique a du retard. Ouvre GitHub, onglet Actions, pour voir ce qui bloque.") : "", sectionRoblox(), sectionTiktok(), sectionYoutube());
  aDessiner.forEach(f => f());
}
let attente; addEventListener("resize", () => { clearTimeout(attente); attente = setTimeout(() => { cacher(); aDessiner.forEach(f => f()); }, 120); });
addEventListener("scroll", cacher, { passive: true });
(async () => {
  const codeTiktok = new URLSearchParams(location.search).get("code");
  if (codeTiktok) {
    history.replaceState(null, "", location.pathname);
    app.replaceChildren(el("div", { class: "carte guide", style: "max-width:620px;margin:8vh auto 0" }, el("h3", {}, "Code de connexion TikTok"), el("p", {}, "Copie ce code, puis colle-le dans la case « Code de connexion TikTok » du relevé. Il ne sert qu'une fois."), el("code", {}, codeTiktok), el("div", { class: "rangee" }, lien("Lancer un relevé", RUN, "btn plein"))));
    return;
  }
  try { CFG = await (await fetch("config.json", { cache: "no-store" })).json(); } catch {}
  if (!await charger()) return installation();
  const garde = memoire.lire("cle");
  if (garde) try { await ouvrir(await crypto.subtle.importKey("raw", oct(garde), "AES-GCM", true, ["decrypt"])); return afficher(); } catch { memoire.ecrire("cle", null); }
  porte();
})();
