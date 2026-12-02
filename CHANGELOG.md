# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) +
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.2] - 2026-12-02

### Naprawione
- Pelny tekst odpowiedzi jest teraz takze w `structuredContent.text`. Claude Code pokazuje modelowi tylko `structuredContent`, gdy jest obecne - tekst z `content` (np. sklad zarzadu, tresc przepisu, uzasadnienie) do niego nie docieral (zgloszone 2026-12-02).

## [1.3.1] - 2026-12-02

### Naprawione
- `get_entity_full`: sklad zarzadu, rada nadzorcza i przewazajace PKD pokazywaly "brak danych".
  Struktura odpisu PELNEGO zmierzona na zywo (ORLEN): `dzial2.reprezentacja` jest LISTA organow,
  `sklad` zawiera tez osoby wykreslone (ORLEN: 69 pozycji), a PKD jest opakowane w `{ pozycja: [...] }`.
  Teraz: biezacy organ, tylko osoby z niewykreslonymi wpisami, PKD rozpakowane.
  Test regresji `test/odpis-pelny-struktura.test.mjs`, smoke sprawdza sklad i PKD na zywo.

## [1.3.0] - 2026-12-01

Repozytorium przeniesione do github.com/pwasniowski/mcp-krs, paczka `@legal-link/mcp-krs`.
Poprawki po zgloszeniu uzytkownika testujacego zywe konektory (KRS 0000028860).
Weryfikacja: testy offline na fiksturach w ksztalcie OdpisPelny/OdpisAktualny (zywe API KRS
niedostepne ze srodowiska, w ktorym przygotowano te zmiane - NIE zweryfikowane na zywo).

### Fixed

- **`get_entity_full`**: stan biezacy liczony z CALEGO odpisu pelnego (`migawka()` w nowym
  `src/odpis.ts`): tylko wpisy bez `nrWpisuWykr`, kolejnosc wg `nrWpisuWprow`, obiekty z kilku
  biezacych wpisow scalane (np. REGON z wpisu 1 i NIP dopisany pozniej - poprzednio brany byl
  tylko ostatni wpis i REGON/NIP mogl zniknac). Adres, kapital, reprezentacja, organy nadzoru,
  prokurenci i PKD sa teraz podawane z historii zamiast "nie sformatowane".
- Kazde pole tekstowe przez `tekst()`: obiekt/tablica nigdy nie drukuje sie jako
  `[object Object]`; pole nieustalone = `brak danych` (zamiast `?` albo zgadywania).
- **Mapowanie osob z dzialu 2**: API KRS podaje `imiona.imie`/`imiona.imieDrugie` i
  `funkcjaWOrganie` - kod czytal nieistniejace `nazwisko.pierwszeImie` i `funkcja`, wiec imiona
  i funkcje nie byly wyswietlane. Dodane `rodzajProkury`, `czyZawieszona`, czlonek-osoba prawna.
- Organ reprezentacji z `nazwaOrganu` (poprzednio `nazwa` - pole puste w API).
- PKD z `kodDzial.kodKlasa.kodPodklasa` (poprzednio nieistniejace `kodPKD`).
- `rejestr` bez wzgledu na wielkosc liter (`s` -> `S`); wartosc spoza P/S -> nowy kod
  `invalid_rejestr` zamiast cichego przelaczenia na rejestr P.

### Added

- **Maskowanie danych osob przez zrodlo**: API KRS zwraca imiona/nazwiska jako pierwsza
  litera + gwiazdki (konektor niczego nie maskuje). Gdy maskowanie wykryte, tekst wyniku mowi
  to wprost i odsyla do oficjalnego odpisu (wyszukiwarka-krs.ms.gov.pl, ekrs.ms.gov.pl);
  `structuredContent.dane_osob_zamaskowane_przez_zrodlo`.
- `get_board` i `get_entity`: organy nadzoru (rada nadzorcza / komisja rewizyjna), status,
  data stanu odpisu; rejestr S: organ sprawujacy nadzor z dzialu 1, status OPP.
- `citations[].odpis_date` (stan na dzien odpisu).
- Status `wykreslony z rejestru`, gdy naglowek odpisu niesie date wykreslenia.
- Testy `test/odpis-parse.test.mjs` + fikstury `test/fixtures/` (odpis pelny duzej spolki z
  historia, odpis aktualny rejestru S).

### Changed

- Paczka `@matematicsolutions/mcp-krs` -> `@legal-link/mcp-krs`; `repository`/`homepage`/`bugs`,
  `server.json` (`io.github.pwasniowski/mcp-krs`), `glama.json`, User-Agent -> pwasniowski.
- README: instalacja `npx -y github:pwasniowski/mcp-krs` + konfiguracja Claude Desktop.
- `release.yml`: tylko reczne uruchomienie (workflow_dispatch); brak sekretu `NPM_TOKEN` =
  publikacja npm pominieta z komunikatem (run zielony), bez publikacji w MCP Registry.
- Dockerfile buduje serwer ze zrodel repo (nie zalezy od wydania na npm).

## [1.2.2] - 2026-10-13

Aktualizacja zaleznosci (bezpieczenstwo). Bez zmian w kodzie serwera i w kontrakcie narzedzi.

### Security

- `npm audit`: 9 doradztw (1 krytyczne, 4 wysokie, 2 srednie, 2 niskie) -> 0. Zadna paczka nie doszla ani nie zniknela (porownanie zbiorow z lockfile'a); `@modelcontextprotocol/sdk` -> 1.32.1 i jego zaleznosci transportow HTTP (hono, proxy-addr, qs, ip-address, fast-uri i inne).
- Ekspozycja przed poprawka (zderzone z kodem): serwer uzywa wylacznie `StdioServerTransport` - zaleznosci HTTP SDK nie sa ladowane; doradztwo SDK dotyczy KLIENTA OAuth. Realna ekspozycja bliska zera - aktualizacja, bo tania i bez zmiany wersji glownej SDK.
- Weryfikacja: build, wszystkie bramki offline, zywy smoke 5/5 na API KRS.

## [1.2.1] - 2026-10-13

Wydanie 1.2.0 zostalo otagowane, ale NIE trafilo na npm: bramka paczki dostala pusta liste z `npm pack --dry-run --json`, bo npm 12 (runner z `npm install -g npm@latest`) oddaje obiekt kluczowany nazwa paczki zamiast tablicy - i slusznie zablokowala (pusta lista = BLOKADA). 1.2.1 = tresc 1.2.0 + poprawka parsera.

### Fixed

- Bramka paczki: `plikiZPack` rozumie oba formaty `npm pack --json` (npm <= 11: tablica, npm 12: obiekt); nieznany ksztalt nadal = pusta lista = BLOKADA. Testy obu formatow + kontrola na prawdziwym wyjsciu npm 12.

## [1.2.0] - 2026-10-13

Odpornosc na ciche awarie zrodla i provenance (wzorce #1, #4 i #7 z oceny soba-labs/krs-mcp,
2026-10-13). Wersja minor: kody bledow sa rozdzielone, ale zaden znany konsument nie rozgalezia sie na nich - PATRON czyta tylko `isError`, prawo-pl-mcp opakowuje bledy konektora we wlasny `upstream_error` (sprawdzone 2026-10-13).
na `upstream_error` przy awarii zrodla dostanie teraz `forbidden`, `rate_limited`,
`upstream_unavailable`, `upstream_shape` albo `internal_error`; `structuredContent` bledu niesie
tez `fault` i `retryable`. Opisy narzedzi (tools/list) bez zmian. Wyszukiwarki po nazwie przez
nieudokumentowany endpoint frontendu (wzorzec #9) NIE bierzemy - konektor uzywa wylacznie
oficjalnego API odpisow.

### Fixed

- **401/403 od API KRS** wychodzilo jako `upstream_error` "Sprobuj ponownie za chwile". Teraz `forbidden` (`retryable: false`, jedno zapytanie, bez ponawiania i bez obchodzenia zabezpieczen).
- **200 + JSON bez obiektu `odpis`** (zmiana kontraktu zrodla) wychodzilo jako `not_found` "sprawdz cyfry". Teraz `upstream_shape`.
- **HTML/200 i uszkodzony JSON** konczyly sie bledem parsera ("Unexpected token <") jako `upstream_error` "sprobuj ponownie". Typ zawartosci jest sprawdzany przed parsowaniem; teraz `upstream_shape`.
- **Klasyfikacja bledu regexem `/404|not found/` na tresci komunikatu** - usunieta; kod wynika ze statusu HTTP.
- **Blad wewnatrz konektora** (np. w formatterze) udawal "Blad komunikacji z API MS KRS". Teraz `internal_error` z wina `server`.
- **Drift test** konczyl tekst INSTRUCTIONS na pierwszym "\`;" i po cichu ucinal reszte instrukcji; teraz konczy na nieescapowanym backticku. Test nie byl tez uruchamiany w CI.

### Added

- Sonda zgodnosci `node test/sonda.mjs` (wzorzec soba-labs/krs-mcp #2): znany rekord KRS 0000028860 (spolka gieldowa): `get_entity` + `get_entity_full` - NIP i status `aktywny`, przez protokol MCP do zbudowanego serwera; trojstan 0 OK / 10 UWAGI / 20 BLOKADA (`retryable: true` = UWAGI; strazni regresji falszywego `rozwiazana`); pusta lista kontroli = BLOKADA. Workflow `sonda-zgodnosci.yml` codziennie (bez automatycznych issue). Testy na atrapie `test/sonda.test.mjs`; na zywo 13.10: OK 2/2.
- `src/krs-http.ts`: jeden katalog kodow (`KODY`: kod -> `fault` caller/upstream/network/server, `retryable`, "co zrobic"). `Retry-After` z sufitem 30 s. Timeout obejmuje tez czytanie ciala odpowiedzi.
- `structuredContent.provenance` w kazdym udanym wyniku: `source` (URL odpisu), `retrieved_at`, `source_produced_at` (czas wytworzenia odpisu `dataCzasOdpisu` z naglowka MS, doslownie w formacie MS; `null`, gdy zrodlo go nie poda), `processing` (warunki ponownego wykorzystania ISP).
- `KRS_BASE_URL` (env) - testy E2E na lokalnej atrapie API KRS przez protokol MCP (`test/e2e-atrapa.test.mjs`, pelny mianownik narzedzi z `tools/list`).
- Zywy smoke `npm run smoke` (`test/smoke.mjs`): kazde narzedzie z przypadkiem zywym, mianownik z `tools/list`; nie wypisuje tresci odpisow.
- Bramka paczki `npm run test:package` (`npm pack --dry-run --json`; wymagane pliki wyprowadzone z `bin` + importow w `dist/`, pusta lista = BLOKADA).
- `release.yml`: krok "Run gates before publishing" (`npm test`, bramka paczki) - do tej pory wydanie szlo bez zadnego testu. `ci.yml`: `npm test` i bramka paczki (wczesniej tylko build).
- Drift test w obie strony dla kodow z `src/krs-http.ts` (typ <-> `KODY` <-> INSTRUCTIONS <-> uzycia; pusta lista = BLOKADA).

### Fixed

- Naprawa odpisu pelnego (falszywy status `rozwiazana`) wydana wczesniej jako hotfix 1.1.2 - patrz nizej.

## [1.1.2] - 2026-10-13

Hotfix: `get_entity_full` podawal falszywe fakty bez bledu.

### Fixed

- **`get_entity_full` dla aktywnej spolki zwracal status `rozwiazana`**, nazwe `[object Object],[object Object]` i NIP/REGON `?` (zmierzone na zywym API KRS 2026-10-13 na spolce gieldowej; `get_entity` dla tego samego KRS: `aktywny`). Przyczyny: (1) odpis pelny trzyma pola jako tablice historii wpisow, a narzedzie formatowalo go szablonem odpisu aktualnego; (2) `dzial6.rozwiazanieUniewaznienie` wystepuje w odpisie pelnym jako PUSTY kontener `{ okreslenieOkolicznosci: [] }`, a `detectStatus` uznawal samo istnienie obiektu za rozwiazanie.
- Status liczony wylacznie z niepustych i niewykreslonych (bez `nrWpisuWykr`) wpisow dzialu 6 - dotyczy takze `get_entity` i `get_board`.
- `get_entity_full` podaje naglowek (nazwa, forma prawna, NIP, REGON, status) z biezacych wpisow historii; wynik niesie `structuredContent.status: "degraded"` i `partial_result`, a tekst zaczyna sie od "Wynik niepelny" - historii wpisow (~430 KB dla duzej spolki) konektor nie formatuje i odsyla do `get_entity`/`get_board` oraz wyszukiwarki KRS.
- Wersja serwera w `initialize` (`1.1.0`) zrownana z paczka.

### Added

- `KRS_BASE_URL` (env) - test regresji na lokalnej atrapie API KRS przez protokol MCP (`test/odpis-pelny.test.mjs`, 6 przypadkow, w tym kontrole pozytywne: biezacy wpis o rozwiazaniu -> `rozwiazana`, wykreslony -> `aktywny`).
- `npm test` (drift + regresja) i krok "Run gates before publishing" w `release.yml` - do tej pory wydanie szlo bez zadnego testu.

## [1.1.0] — 2026-05-25

Retrofit do kanonu MCP MateMatic (pattern z dograh v1.31.0 BSD-2). Backward-compatible.

### Added

- `instructions` w Server (snapshot in time / data odpisu kluczowa, rejestr P vs S, RODO ostrzezenie przy budowie profili osob).
- `ToolAnnotations` per tool (`readOnlyHint`, `openWorldHint=true` bo MS API live).
- Strukturalne `ErrorCode`: `missing_arg`, `invalid_krs`, `not_found`, `upstream_error`. Format `[code] tekst` + `structuredContent.error_code`.
- Walidacja formatu KRS (1-10 cyfr) przed wyslaniem do upstream.
- Routing HTTP 404 -> `not_found` z sugestia spr drugiego rejestru.
- Drift test (`npm run drift`).

## [1.0.0] — 2026-05-20

Initial public release.

Polish company registry (KRS) via official, free Ministry of Justice JSON API. No key required. 3 tools: get_entity / get_entity_full / get_board.

### Highlights

- Node 18+ stdio MCP server, single `dist/index.js` entry.
- LIVE smoke-tested on real data.
- `structuredContent.citations` consumed by [Patron](https://github.com/matematicsolutions/patron)
  and any other MCP-aware legal agent.
- MIT license, 500 ms request throttle, zero secrets required.

[1.0.0]: https://github.com/matematicsolutions/mcp-krs/releases/tag/v1.0.0
