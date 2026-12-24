"""Relève les statistiques (Roblox, TikTok, YouTube) et les range dans data/donnees.json, chiffré par mot de passe.

Le dépôt est public et les journaux aussi : ce script n'affiche JAMAIS un chiffre ni une clé, seulement « ok » ou l'erreur.
"""
import base64, json, os, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FICHIER = os.path.join(RACINE, "data", "donnees.json")
JETONS = os.path.join(RACINE, "data", "jetons.json")
ITERATIONS = 600_000
MAINTENANT = datetime.now(timezone.utc).replace(microsecond=0)


# ---------- chiffrement (le même que dans la page : PBKDF2-SHA256 puis AES-GCM) ----------
def cle(secret, sel):
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=sel, iterations=ITERATIONS).derive(secret.encode())


def ouvrir(chemin, secret):
    if not os.path.exists(chemin):
        return None, os.urandom(16)
    with open(chemin, encoding="utf-8") as f:
        b = json.load(f)
    sel = base64.b64decode(b["sel"])
    clair = AESGCM(cle(secret, sel)).decrypt(base64.b64decode(b["iv"]), base64.b64decode(b["d"]), None)
    return json.loads(clair), sel


def fermer(chemin, secret, donnees, sel):
    iv = os.urandom(12)
    d = AESGCM(cle(secret, sel)).encrypt(iv, json.dumps(donnees, ensure_ascii=False, separators=(",", ":")).encode(), None)
    e = lambda x: base64.b64encode(x).decode()
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"v": 1, "it": ITERATIONS, "sel": e(sel), "iv": e(iv), "d": e(d)}, f)
    os.replace(chemin + ".tmp", chemin)


# ---------- réseau ----------
def appel(url, corps=None, entetes=None, formulaire=False):
    h = {"Accept": "application/json", "User-Agent": "manage-your-city-stats"}
    h.update(entetes or {})
    data = None
    if corps is not None:
        data = urllib.parse.urlencode(corps).encode() if formulaire else json.dumps(corps).encode()
        h["Content-Type"] = "application/x-www-form-urlencoded" if formulaire else "application/json"
    for essai in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as err:
            if err.code in (429, 500, 502, 503, 504) and essai < 2:
                time.sleep(5 * (essai + 1))
                continue
            raise
        except urllib.error.URLError:
            if essai == 2:
                raise
            time.sleep(3)


# ---------- Roblox : chiffres publics ----------
def roblox_public(cfg):
    u = cfg["universeId"]
    jeu = appel(f"https://games.roblox.com/v1/games?universeIds={u}")["data"][0]
    votes = appel(f"https://games.roblox.com/v1/games/votes?universeIds={u}")["data"][0]
    r = {"enLigne": jeu.get("playing"), "visites": jeu.get("visits"), "favoris": jeu.get("favoritedCount"), "plus": votes.get("upVotes"), "moins": votes.get("downVotes")}
    try:
        r["abonnes"] = appel(f"https://friends.roblox.com/v1/users/{cfg['createurId']}/followers/count")["count"]
    except Exception:
        pass
    return r


# ---------- Roblox : API Analytics officielle (clé avec le droit universe.analytics:read) ----------
API = "https://apis.roblox.com/analytics-query-api/"
PAR_JOUR = ["DailyActiveUsers", "Visits", "AverageSessionLengthMinutes", "TotalPlayTimeHours", "PeakConcurrentPlayers", "ForwardD1Retention", "ForwardD7Retention", "DailyRevenue",
            "PayingUsersCVR", "UniqueUsersWithImpressions", "RFYPlayThroughRate", "RFYDuration0To60"]
REPARTITION = ["AcquisitionSource", "Platform", "Country"]


def requete(cfg, k, corps):
    h = {"x-api-key": k}
    r = appel(f"{API}v1/universes/{cfg['universeId']}/metrics", corps, h)
    fin = time.time() + 60
    while not r.get("done") and time.time() < fin:
        time.sleep(2)
        r = appel(API + r["path"].lstrip("/"), None, h)
    if r.get("error") or not r.get("done"):
        raise RuntimeError("réponse incomplète")
    return r["response"].get("values", [])


def analytics(cfg, k, avant):
    iso = lambda d: d.strftime("%Y-%m-%dT00:00:00Z")
    fin = MAINTENANT + timedelta(days=1)
    jours, part, rates = dict(avant.get("jours", {})), dict(avant.get("part", {})), []
    for m in PAR_JOUR:
        try:
            v = requete(cfg, k, {"metric": m, "granularity": "OneDay", "startTime": iso(MAINTENANT - timedelta(days=90)), "endTime": iso(fin)})
            pts = {p[0]: p[1] for p in jours.get(m, [])}
            for s in v:
                for p in s.get("dataPoints", []):
                    if p.get("value") is not None:
                        pts[p["time"][:10]] = p["value"]
            jours[m] = sorted([a, b] for a, b in pts.items())
        except urllib.error.HTTPError as err:
            if err.code in (401, 403):
                raise
            rates.append(m)
        except Exception:
            rates.append(m)
        time.sleep(1.5)
    for dim in REPARTITION:
        try:
            v = requete(cfg, k, {"metric": "DailyActiveUsers", "granularity": "None", "breakdown": [dim], "limit": 8, "startTime": iso(MAINTENANT - timedelta(days=28)), "endTime": iso(fin)})
            l = []
            for s in v:
                b = (s.get("breakdowns") or [{}])[0]
                val = sum(p.get("value") or 0 for p in s.get("dataPoints", []))
                if val:
                    l.append([b.get("displayValue") or b.get("value") or "?", val])
            part[dim] = sorted(l, key=lambda x: -x[1])
        except Exception:
            rates.append(dim)
        time.sleep(1.5)
    return {"le": MAINTENANT.isoformat(), "jours": jours, "part": part, "rates": rates}


# ---------- YouTube : API officielle ----------
def youtube(cfg, k):
    lien = cfg.get("youtube", "").strip().rstrip("/")
    q = {"part": "statistics,contentDetails", "key": k}
    if "/channel/" in lien:
        q["id"] = lien.split("/channel/")[1].split("/")[0]
    else:
        q["forHandle"] = "@" + lien.split("@")[-1].split("/")[0]
    base = "https://www.googleapis.com/youtube/v3/"
    c = appel(base + "channels?" + urllib.parse.urlencode(q))["items"][0]
    s = c["statistics"]
    n = lambda d, x: int(d.get(x, 0) or 0)
    tete = {"abonnes": n(s, "subscriberCount"), "vues": n(s, "viewCount"), "videos": n(s, "videoCount")}
    liste = c["contentDetails"]["relatedPlaylists"]["uploads"]
    ids = [i["contentDetails"]["videoId"] for i in appel(base + "playlistItems?" + urllib.parse.urlencode({"part": "contentDetails", "maxResults": 30, "playlistId": liste, "key": k})).get("items", [])]
    vids = []
    if ids:
        for v in appel(base + "videos?" + urllib.parse.urlencode({"part": "snippet,statistics", "id": ",".join(ids), "key": k})).get("items", []):
            t = v["statistics"]
            vids.append({"titre": v["snippet"]["title"], "url": "https://youtu.be/" + v["id"], "le": v["snippet"]["publishedAt"], "vues": n(t, "viewCount"), "jaime": n(t, "likeCount"), "com": n(t, "commentCount")})
    return tete, vids


# ---------- TikTok : API officielle (Display API), avec l'accord du propriétaire du compte ----------
def tiktok(cfg, secret, code):
    url = "https://open.tiktokapis.com/v2/"
    jetons, sel = ouvrir(JETONS, secret)
    base = {"client_key": cfg["tiktokClientKey"], "client_secret": secret}
    if code:
        proprio, nom = cfg["depot"].split("/")
        corps = {**base, "grant_type": "authorization_code", "code": urllib.parse.unquote(code), "redirect_uri": f"https://{proprio}.github.io/{nom}/"}
    elif jetons:
        corps = {**base, "grant_type": "refresh_token", "refresh_token": jetons["r"]}
    else:
        return None, None
    j = appel(url + "oauth/token/", corps, formulaire=True)
    if "access_token" not in j:
        raise RuntimeError("connexion TikTok refusée")
    fermer(JETONS, secret, {"r": j["refresh_token"]}, sel)
    h = {"Authorization": "Bearer " + j["access_token"]}
    u = appel(url + "user/info/?fields=follower_count,likes_count,video_count", None, h)["data"]["user"]
    vids, curseur = [], None
    for _ in range(5):
        r = appel(url + "video/list/?fields=id,title,share_url,create_time,view_count,like_count,comment_count,share_count", {"max_count": 20, **({"cursor": curseur} if curseur else {})}, h)["data"]
        for v in r.get("videos", []):
            vids.append({"titre": v.get("title") or "Sans titre", "url": v.get("share_url"), "le": datetime.fromtimestamp(v["create_time"], timezone.utc).isoformat(), "vues": v.get("view_count", 0),
                         "jaime": v.get("like_count", 0), "com": v.get("comment_count", 0), "part": v.get("share_count", 0)})
        if not r.get("has_more"):
            break
        curseur = r.get("cursor")
    return {"abonnes": u.get("follower_count"), "jaime": u.get("likes_count"), "videos": u.get("video_count"), "vues": sum(v["vues"] for v in vids)}, vids


def entier(x):
    x = "".join(c for c in str(x or "") if c.isdigit())
    return int(x) if x else None


def alleger(releves):
    """Un relevé par heure pendant 14 jours, puis le dernier de chaque jour."""
    limite = (MAINTENANT - timedelta(days=14)).isoformat()
    vieux = {r["t"][:10]: r for r in releves if r["t"] < limite}
    return [vieux[k] for k in sorted(vieux)] + [r for r in releves if r["t"] >= limite]


def main():
    mdp = unicodedata.normalize("NFC", os.environ.get("PANEL_PASSWORD", "")).strip()
    if not mdp:
        with open(os.path.join(RACINE, "config.json"), encoding="utf-8") as f:
            try:
                r = roblox_public(json.load(f))
                print("Essai des chiffres publics Roblox : ok,", len([1 for x in r.values() if x is not None]), "chiffres sur 6")
            except Exception as err:
                print("Essai des chiffres publics Roblox : erreur", type(err).__name__, getattr(err, "code", ""))
        print("Pas encore de mot de passe : ajoute le secret PANEL_PASSWORD (Settings > Secrets and variables > Actions).")
        return
    if len(mdp) < 12:
        sys.exit("Le mot de passe PANEL_PASSWORD est trop court : 12 caractères au moins.")
    with open(os.path.join(RACINE, "config.json"), encoding="utf-8") as f:
        cfg = json.load(f)
    try:
        d, sel = ouvrir(FICHIER, mdp)
    except InvalidTag:
        sys.exit("Le mot de passe a changé : remets l'ancien, ou supprime data/donnees.json pour repartir de zéro.")
    d = d or {"releves": [], "analytics": {}, "videos": {}}
    entrees = {}
    if os.environ.get("GITHUB_EVENT_PATH"):  # (lu dans le fichier : les journaux publics n'affichent pas ce que tu saisis)
        with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as f:
            entrees = json.load(f).get("inputs") or {}
    r, etat = {"t": MAINTENANT.isoformat()}, {}

    def essayer(nom, f):
        try:
            v = f()
            etat[nom] = "ok"
            print(nom, ": ok")
            return v
        except urllib.error.HTTPError as err:
            etat[nom] = "refus" if err.code in (400, 401, 403) else "panne"
            print(nom, ": erreur HTTP", err.code)
        except Exception as err:
            etat[nom] = "panne"
            print(nom, ": erreur", type(err).__name__)

    v = essayer("roblox", lambda: roblox_public(cfg))
    if v:
        r["roblox"] = v
    k = os.environ.get("ROBLOX_API_KEY")
    if k:
        le = d["analytics"].get("le")
        if not le or MAINTENANT - datetime.fromisoformat(le) > timedelta(hours=5) or d["analytics"].get("rates") or entrees:
            v = essayer("analytics", lambda: analytics(cfg, k.strip(), d["analytics"]))
            if v:
                d["analytics"] = v
        else:
            etat["analytics"] = "ok"
    else:
        etat["analytics"] = "absent"
    k = os.environ.get("YOUTUBE_API_KEY")
    if k and cfg.get("youtube"):
        v = essayer("youtube", lambda: youtube(cfg, k.strip()))
        if v:
            r["youtube"], d["videos"]["youtube"] = v
    else:
        etat["youtube"] = "absent"
    k = os.environ.get("TIKTOK_CLIENT_SECRET")
    etat["tiktok"] = "absent"
    if k and cfg.get("tiktokClientKey"):
        v = essayer("tiktok", lambda: tiktok(cfg, k.strip(), entrees.get("code_tiktok")))
        if v and v[0]:
            r["tiktok"], d["videos"]["tiktok"] = v
        elif etat["tiktok"] == "ok":
            etat["tiktok"] = "absent"
    main_t = {c: entier(entrees.get("tiktok_" + c)) for c in ("abonnes", "vues", "jaime", "videos")}
    main_t = {c: x for c, x in main_t.items() if x is not None}
    if main_t and "tiktok" not in r:
        avant = next((x["tiktok"] for x in reversed(d["releves"]) if x.get("tiktok")), {})
        r["tiktok"] = {**avant, **main_t}
        etat["tiktok"] = "manuel"
    if len(r) > 1:
        d["releves"] = alleger(d["releves"] + [r])
    d["maj"], d["etat"] = MAINTENANT.isoformat(), etat
    fermer(FICHIER, mdp, d, sel)
    print("Données enregistrées.")


if __name__ == "__main__":
    main()
