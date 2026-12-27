# COLOR CLASH

## Telepítés és indítás
1. Telepítsd a Node.js 18-as vagy újabb verzióját (nodejs.org).
2. A `color-clash` mappában: `npm install`, majd `npm start`.
3. Nyisd meg: http://localhost:3000

Telefonról (azonos Wi-Fi): `http://<a géped IP-címe>:3000`.
Két játékos egy gépen: a második inkognitóablakot vagy másik böngészőt használjon.
Internetes játékhoz tedd fel egy Node.js-t futtató tárhelyre (indítóparancs: `npm start`), HTTPS mögé.

## Szabályok
162 lap: 1–12 (mindegyikből 12) és 18 Joker. Készletpakli: 2 játékosnál 20, 3–4 játékosnál 15 lap.
Körönként 5 lapra húzol, a kézből, a készlet tetejéről és a dobópaklik tetejéről építhetsz.
Ha a kezed kiürül, újra húzol. A kört egy lap eldobása zárja. 60 mp után a gép lép helyetted.

## Felépítés
- server.js: szabályok, szobák, botok, jutalmak
- public/: felület (index.html, style.css, app.js)
- data.json: profilok (automatikusan jön létre)

## Telepítés Vercelre
1. Töltsd fel a mappa tartalmát GitHubra, majd a Vercelen: Add New > Project.
2. Framework Preset: Other. A Build és Output mezőket hagyd alapértelmezetten. Kattints a Deploy gombra.

Korlátok: a szobák és profilok a memóriában vannak. Ha a Vercel újraindítja vagy megsokszorozza a példányt,
a szobák és az eredmények elveszhetnek, a kapcsolat pedig legfeljebb 300 másodpercenként (Hobby) megszakad.
Tartós működéshez külső adattár (pl. Redis) kell. Saját domainnél az app.js első sorában a .vercel.app feltételt módosítani kell.
