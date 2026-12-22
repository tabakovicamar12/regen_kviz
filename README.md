# Regen kviz

Spletni kviz o treningu in regeneraciji. V 2–3 minutah in brez registracije uporabnik odgovori na 11–12 vprašanj o spanju, treningu, počutju in stresu. Dobi oceno 0–100, ocene po področjih in 2–3 predloge, pri vsakem pa vidi, kateri odgovori so ga sprožili.

- **Aplikacija:** https://regen-kviz.vercel.app
- **API in Swagger:** https://regen-kviz-api.vercel.app (vse končne točke se da preizkusiti v brskalniku)

| Del | Tehnologija | Mapa |
|---|---|---|
| Backend | Go (`net/http`), ista koda za AWS Lambda in Vercel | `backend/` |
| Objavljeno | Vercel Functions (Go) + Neon PostgreSQL | `backend/cmd/server` |
| Pripravljeno za AWS | Lambda + API Gateway (HTTP API) + DynamoDB, AWS SAM (`backend/template.yaml`) | `backend/cmd/lambda` |
| Frontend | React Native + Expo (TypeScript), izvoz za splet, Vercel | `frontend/` |
| Izbira dodatnih vprašanj (pripravljeno, v objavi izklopljeno) | Claude Opus 5.5 na Amazon Bedrock | `backend/internal/ai` |

> Aplikacija ne nadomešča zdravniškega nasveta in ne zbira osebnih podatkov.

### Zakaj je objava na Vercelu in ne na AWS

Naloga zahteva Go na AWS (Lambda + API Gateway). **Koda in infrastruktura za AWS sta v celoti pripravljeni**: `backend/template.yaml` (SAM), vstopna točka `backend/cmd/lambda`, shramba DynamoDB, `sam build` se uspešno izvede. Prevedeno Lambdo sem lokalno pognal v AWS-ovem okolju (`sam local` + DynamoDB Local) in prek nje izvedel cel kviz (glej [Lambda lokalno](#lambda-lokalno-brez-aws-računa)). V pravem AWS pa ni postavljena, ker odprtje AWS računa zahteva potrditev s plačilno kartico, ki je nisem mogel uporabiti.

Zato teče ista Go koda kot strežniška funkcija na Vercelu, seje pa so v PostgreSQL (Neon). Razlika je samo v vstopni točki in shrambi. Logika (`internal/quiz`), primeri uporabe (`internal/service`) in HTTP plast (`internal/api`) so enaki, shramba pa je za vmesnikom `store.Store`, ki ima tri izvedbe: DynamoDB (AWS), PostgreSQL (Vercel/Neon) in pomnilnik (lokalno, testi). Vse tri prestanejo isti test pogodbe, DynamoDB na DynamoDB Local (`internal/store/store_test.go`).

Za postavitev na AWS so potrebni samo še ukazi iz razdelka [Postavitev v AWS](#postavitev-v-aws); nato `ApiUrl` nastaviš kot `EXPO_PUBLIC_API_URL` frontenda.

## Arhitektura

```
 telefon / brskalnik
 ┌──────────────────┐   HTTPS (JSON)   ┌─────────────────────┐      ┌──────────────────────────┐
 │ Expo web (static)│ ───────────────► │ API Gateway HTTP API │ ───► │ Lambda (Go, arm64)       │
 │ samo prikaz      │ ◄─────────────── │ CORS, omejitev hitr. │      │  api      HTTP, validacija│
 └──────────────────┘                  └─────────────────────┘      │  service  seje, ponovitve │
   hrani ID seje, korak                                               │  quiz     pot, točkovanje │
                                                                      └──────┬─────────────┬─────┘
                                                                             │             │ (neobvezno, ≤ 2,5 s)
                                                                  ┌──────────▼───┐   ┌─────▼──────────────────┐
                                                                  │ DynamoDB      │   │ Bedrock: Claude Opus 5.5│
                                                                  │ seje (TTL 48h)│   │ izbere ID s seznama     │
                                                                  │ predpomnilnik │   └────────────────────────┘
                                                                  └──────────────┘
```

Backend je v treh plasteh:

- `internal/quiz`: čista, deterministična logika, brez I/O (vprašanja, pot in razvejanje, preverjanje odgovorov, točkovanje, predlogi).
- `internal/service`: primeri uporabe nad shrambo (nova seja, odgovor, rezultat) z optimističnim zaklepanjem in predpomnjenjem izbir.
- `internal/api`: HTTP (`net/http`). Na Vercelu in lokalno ga poganja navaden strežnik (`cmd/server`), v AWS pa ga Lambda dobi prek majhnega adapterja (`internal/api/lambda.go`, `cmd/lambda`).
- `internal/store`: shramba za vmesnikom `Store` (DynamoDB, PostgreSQL, pomnilnik).

### API

| Metoda | Pot | Opis |
|---|---|---|
| `POST` | `/sessions` | nova anonimna seja |
| `GET` | `/sessions/{id}` | stanje seje (nadaljevanje po osvežitvi) |
| `PUT` | `/sessions/{id}/answers/{questionId}` | `{"optionId": "..."}`, idempotentno |
| `GET` | `/sessions/{id}/result` | rezultat; `409 QUIZ_NOT_FINISHED`, dokler kviz ni končan |
| `DELETE` | `/sessions/{id}` | izbriše sejo (gumb »Izbriši moje odgovore«) |

Opis je v OpenAPI (`backend/internal/api/openapi.yaml`), na korenu API-ja (`GET /`) pa je Swagger UI za preizkus. Test preveri, da opis vsebuje vse poti.

Napake vrnejo `{"code", "message"}`: `SESSION_NOT_FOUND` (404), `INVALID_QUESTION` / `INVALID_OPTION` (400), `STALE_REVISION` / `QUIZ_NOT_FINISHED` (409).

## Zagon

### Lokalno

Potrebuješ Go 1.27+ in Node 22+.

```bash
# backend: http://localhost:8080, shramba v pomnilniku, AI izklopljen
# (z DATABASE_URL=postgres://... uporabi PostgreSQL)
cd backend
go run ./cmd/server

# frontend v drugem terminalu
cd frontend
npm install
cp .env.example .env.local     # EXPO_PUBLIC_API_URL=http://localhost:8080
npx expo start --web
```

Brez `EXPO_PUBLIC_API_URL` frontend uporabi lokalni mock (`frontend/src/api/mock.ts`) z enako pogodbo in logiko kot strežnik. Tako se da oblikovati brez backenda.

### Testi

```bash
cd backend
go test ./...
```

| Paket | Kaj preverja |
|---|---|
| `quiz` (točkovanje) | ročno izračunani primeri (najboljši in najslabši odgovori, zaokroževanje, omejitev na 0–100), pravila kombinacij, dodatna vprašanja nikoli ne spremenijo ocene, ponovljivost, »kaj če« se ujema s ponovnim izračunom, predlogi se sklicujejo samo na dane odgovore, v 2000 naključnih kvizih ni prepovedanih izrazov (zdravila, dodatki, odmerki, diagnoze) |
| `quiz` (razvejanje) | veji po številu treningov, dolžina 8–12, menjava veje počisti stare odgovore, dodatno vprašanje je odvisno od odgovorov, zavrnitev neveljavnih odgovorov, ponovna izbira ob spremembi odgovora, AI: neznan ID, napaka in časovna omejitev vrnejo izbiro pravil |
| `service` | osvežitev, dvojno pošiljanje, 8 hkratnih zahtevkov, potekle in izbrisane seje, predpomnjenje izbire AI med sejami |
| `api` | celoten tok prek HTTP, neveljaven JSON, odvečna polja, prevelik zahtevek, Lambda adapter |
| `store` | ista pogodba za vse shrambe: dvojno ustvarjanje, zastarel zapis (optimistično zaklepanje), brisanje, prva shranjena izbira zmaga. PostgreSQL in DynamoDB potrebujeta bazo (spodaj) |
| `quiz` (enakost) | 150 shranjenih kvizov (`testdata/parity.json`) mora dati enak rezultat; isto datoteko preveri tudi frontend, zato se pravila v Go in TypeScript ne morejo neopazno raziti |

Shramba na pravih bazah (potrebuje Docker):

```bash
cd backend
docker compose up -d
TEST_DATABASE_URL=postgres://postgres:test@localhost:5433/postgres \
TEST_DYNAMODB_ENDPOINT=http://localhost:8000 \
go test ./internal/store
```

Frontend: enakost pravil s strežnikom ter shranjevanje koraka in primerjava s prejšnjim kvizom.

```bash
cd frontend
npm ci
npm test
npm run typecheck
```

### Lambda lokalno (brez AWS računa)

SAM požene isto prevedeno Lambdo, ki bi šla v AWS (`provided.al2023`, arm64), za lokalnim API Gatewayem in z DynamoDB Local. Test `TestE2E` prek HTTP odigra cel kviz: pri vsakem vprašanju pošlje neveljaven odgovor, isti odgovor dvakrat in osveži stanje, na koncu preveri ponovljiv rezultat in brisanje.

```bash
cd backend
docker compose up -d           # DynamoDB Local s tabelo
sam validate --lint --region eu-central-1
sam build
export AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_DEFAULT_REGION=eu-central-1
sam local start-api --warm-containers EAGER \
  --parameter-overrides DynamoEndpoint=http://host.docker.internal:8000

# v drugem terminalu
API_URL=http://127.0.0.1:3000 go test ./internal/api -run E2E -count=1 -v
```

Izpis zadnjega zagona:

```
=== RUN   TestE2E
    e2e_test.go:74: 11 questions, score 66
--- PASS: TestE2E (52.31s)

REPORT RequestId: e908208f-...  Duration: 9.72 ms  Billed Duration: 10 ms  Memory Size: 256 MB
```

Zahtevek v Lambdi traja okrog 10 ms; večino časa testa porabi `sam local`, ki za vsak klic posebej pripravi zagon.

> **GitHub Actions:** testi se trenutno poganjajo lokalno. Potek za Actions je pripravljen (`.github/workflows/testi.yml`: Go testi s PostgreSQL in DynamoDB, SAM in frontend), vendar se še ni izvedel, ker je moj GitHub račun zaklenjen zaradi težave s plačilnimi podatki in GitHub opravil ne zažene. Zato je nastavljen na ročni zagon. Ko bo račun odklenjen, bi ga vklopil ob vsakem pushu in pull requestu.

### Postavitev na Vercel (trenutna objava)

Dva Vercel projekta iz istega repozitorija:

| Projekt | Root Directory | Nastavitve |
|---|---|---|
| `regen-kviz-api` | `backend` | Framework Preset **Go** (zažene `cmd/server`), integracija **Neon** (nastavi `DATABASE_URL`), `ALLOWED_ORIGIN=https://regen-kviz.vercel.app` |
| `regen-kviz` | `frontend` | `vercel.json` (izvoz Expo za splet), `EXPO_PUBLIC_API_URL=https://regen-kviz-api.vercel.app` |

Tabele se ustvarijo same ob zagonu (`CREATE TABLE IF NOT EXISTS`). Ključi so samo v okoljskih spremenljivkah Vercela, ne v repozitoriju.

### Postavitev v AWS

Potrebuješ [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) in nastavljene AWS poverilnice (npr. `aws login`). Privzeta postavitev AI ne uporablja, zato dostop do Bedrocka ni potreben.

```bash
cd backend
sam build
sam deploy --guided            # prvič; potem samo `sam deploy`
```

Izpis `ApiUrl` nastavi kot `EXPO_PUBLIC_API_URL` in izvozi frontend:

```bash
cd frontend
EXPO_PUBLIC_API_URL=https://xxxx.execute-api.eu-central-1.amazonaws.com npx expo export -p web
# mapo dist/ objavi na katerem koli statičnem gostovanju (S3 + CloudFront, Vercel, Netlify)
```

Parametri predloge: `AllowedOrigin` (domena frontenda za CORS), `AiSelector` (`off` ali `bedrock`, privzeto `off`), `BedrockModel`, `BedrockRegion`, `SessionTtlHours`.

Vklop AI izbire (potreben je dostop do Claude Opus 5.5 v Amazon Bedrock, regija `eu-central-1`):

```bash
sam deploy --parameter-overrides AiSelector=bedrock AllowedOrigin=https://<domena-frontenda>
```

**V kodi in repozitoriju ni nobenih ključev.** Lambda dostopa do DynamoDB in Bedrocka prek svoje IAM vloge.

## Glavne odločitve

### Logika je na strežniku, frontend samo prikazuje

Strežnik izbere naslednje vprašanje, preveri vsak odgovor in izračuna rezultat. Frontend dobi celotno stanje (`QuizState`: trenutno vprašanje, položaj, zgodovina), zato ne potrebuje svoje kopije vprašanj ali pravil. Mock v frontendu je namerno enak (TypeScript) in služi samo za razvoj brez strežnika.

### Vprašanja in razvejanje

- 9 ali 10 osnovnih vprašanj in 2 dodatni, skupaj 11 ali 12.
- **Razvejanje:** kdor trenira 0–1-krat na teden, dobi vprašanje »Kaj te ovira?«, drugi pa vprašanji o napornosti in lahkih dnevih.
- **Dodatna vprašanja** (za spanjem in na koncu) so odvisna od dosedanjih odgovorov. Kdor spi 6–7 ur in se zbuja utrujen, dobi »Kaj te zvečer najpogosteje drži pokonci?«. Pod vprašanjem piše, zakaj ga dobi.
- Ko uporabnik z gumbom Nazaj spremeni odgovor, strežnik pot izračuna znova in odstrani odgovore, ki niso več na poti.

Podrobnosti so v [`docs/adaptivna-vprasanja.md`](docs/adaptivna-vprasanja.md).

### Točkovanje (ponovljivo)

- Vsak odgovor nosi 0–100 točk. Ocena področja je povprečje odgovorov na tem področju plus **pravila kombinacij** (npr. »zelo naporni treningi brez lahkega dne«: −15 pri treningu), omejena na 0–100.
- Skupna ocena je tehtano povprečje: spanje 30 %, trening 25 %, stres 25 %, počutje 20 %.
- Dodatna vprašanja nimajo točk, zato nikoli ne spremenijo ocene; samo izostrijo predloge.
- Enaki odgovori dajo vedno enak rezultat. Rezultat vsebuje »kodo odgovorov« (FNV-1a), razdelek »Kako je nastala ocena« pokaže vsako točko, »Kaj če« pa ponovno izračuna oceno z enim spremenjenim odgovorom.
- Predlogi in »povezave v odgovorih« so iz naše knjižnice. Vsak navede odgovore, ki so ga sprožili, in ostaja pri splošnih navadah: brez diagnoz, zdravil, dodatkov in odmerkov.

### Odpornost

| Primer | Rešitev |
|---|---|
| Osvežitev strani | frontend od kviza hrani samo ID seje, stanje dobi z `GET /sessions/{id}` |
| Dvojno poslan odgovor | `PUT` je idempotenten: enak odgovor ne spremeni stanja ali revizije, frontend pa med čakanjem blokira gumb |
| Hkratni zahtevki | optimistično zaklepanje (pogojni zapis `version = :v` v DynamoDB), ob konfliktu se zahtevek ponovi na svežih podatkih |
| Neveljaven vnos | preverjanje oblike (velikost, JSON brez odvečnih polj, vzorec ID-jev) in vsebine (vprašanje obstaja, je na trenutni poti, ni preskočeno, odgovor pripada vprašanju) |
| Napaka ali počasen AI | po 2,5 s ali ob vsaki napaki velja izbira pravil; kviz deluje tudi brez AI |
| Prekinjen zahtevek | če se zahtevek ustavi med shranjevanjem odgovora in izbiro dodatnega vprašanja, `GET` izbiro dokonča |

### AI izbira, pravila odločajo

> **Stanje v objavljeni različici: AI je izklopljen (`AiSelector=off`).** Integracija je v celoti napisana in testirana, vendar Bedrock nima brezplačnega nivoja, kviz pa tudi brez AI deluje enako (izbira pravil). Zato objava teče samo s pravili in brez stroškov za AI. Vklop je en parameter ob postavitvi (glej zgoraj), koda in IAM pravice so že pripravljene.

Claude **ne piše besedil in ne vpliva na oceno**. Pravila pripravijo seznam dovoljenih dodatnih vprašanj (in dovoljenih predlogov za rezultat), Claude izbere ID s seznama, strežnik pa izbiro preveri. Vsaka napaka, zavrnitev, neznan ID ali prepočasen odgovor pomeni izbiro pravil.

- Claude dobi samo besedila izbranih odgovorov in seznam kandidatov. Ne dobi ID-ja seje, IP-ja, časa ali prostega besedila (kviz prostega besedila sploh nima).
- Odgovor je omejen z JSON shemo (structured outputs), kjer so dovoljeni samo ID-ji kandidatov; effort je `low`.
- **Ponovljivost:** izbira se shrani pod ključem iz odgovorov (`v1:sleep:sleep_hours=6_7&...`). Enaki odgovori dobijo isto vprašanje v vsaki seji, AI pa je za iste odgovore poklican samo enkrat.
- Uporabljen je Bedrockov endpoint `bedrock-mantle` (Messages API), ker teče na infrastrukturi AWS (brez dostopa operaterjev modela) in uporablja isti Messages API kot ostali Claude odjemalci. Avtentikacija je prek IAM vloge Lambde (`bedrock-mantle:CreateInference`).
- Z `AiSelector=off` je backend popolnoma determinističen.

### Shramba: DynamoDB (AWS) in PostgreSQL (trenutna objava)

Za AWS sem izbral DynamoDB, ker se najbolje ujema s tem, kako aplikacija bere podatke:

- **Dostop je samo po ključu** (ID seje, ključ izbire). Poizvedb, povezav med tabelami ali poročil ni, zato relacijska baza ne prinese ničesar.
- **Serverless od konca do konca:** plačilo po zahtevku, brez povezav (connection pool) in brez strežnika, ki bi tekel ves čas. PostgreSQL bi v Lambdi potreboval RDS Proxy ali Aurora Serverless, VPC in več stroškov.
- **TTL** samodejno izbriše seje po 48 urah, kar ustreza načelu, da hranimo čim manj.
- **Pogojni zapisi** omogočajo optimistično zaklepanje za odpornost na dvojne in hkratne zahtevke.
- S3 bi za to delovalo slabše (ni pogojnih posodobitev po vrednosti, višja zakasnitev).

Ena tabela, ključ `pk`:

| `pk` | Vsebina |
|---|---|
| `s#<sessionId>` | odgovori, izbrana dodatna vprašanja, revizija, `version` (zaklep), `expiresAt` (TTL) |
| `c#v1:<ključ odgovorov>` | shranjena izbira (dodatno vprašanje ali vrstni red predlogov) |

Na Vercelu teče **PostgreSQL (Neon)**, ker DynamoDB zunaj AWS ni na voljo, Neon pa ima brezplačen nivo in se poveže prek Vercela. Model je enak: tabela `quiz_sessions` (vrstica na sejo, stolpec `version` za optimistično zaklepanje `UPDATE ... WHERE version = $n`) in `quiz_choices` (`INSERT ... ON CONFLICT`, prva izbira zmaga). Ker Postgres nima TTL, se potekle seje ob branju ne vrnejo in se občasno pobrišejo. Povezava gre prek Neonovega poolerja, kar ustreza kratkoživim funkcijam.

```mermaid
erDiagram
    quiz_sessions {
        text id PK "naključni ID seje"
        jsonb data "revision, answers, picks, createdAt, expiresAt"
        integer version "optimistično zaklepanje"
        timestamptz expires_at "48 h"
    }
    quiz_choices {
        text key PK "v1:<reža ali result>:<odgovori>"
        text value "prva zapisana izbira"
    }
    quiz_sessions }o--o{ quiz_choices : "logično prek ključa iz odgovorov, brez FK"
```

Podroben opis tabel, primer zapisa in preslikava v DynamoDB: [`docs/baza.md`](docs/baza.md).

### Moj korak in primerjava

Uporabnik lahko en predlog izbere za svoj korak. Ko kviz reši znova, vidi spremembo ocene in področij. To je edina stvar, ki jo hrani naprava in ne strežnik: ocene, izbrani korak in datum, brez odgovorov. Na strežniku bi za isto potreboval račun ali trajen ID osebe, česar naloga noče. Slabost je, da primerjave ni na drugi napravi.

### Zasebnost

- Ni računov, imen, e-pošte, starosti ali lokacije; ID seje je naključen (128 bitov) in nima povezave z osebo.
- Seja se izbriše po 48 urah ali takoj, ko uporabnik klikne »Izbriši moje odgovore«.
- V brskalniku ostanejo ID seje, ocene zadnjih dveh kvizov in izbrani korak. Izbriše jih isti gumb ali »Pozabi korak in pretekle ocene« na začetnem zaslonu.
- Dnevniki beležijo samo napake, ne odgovorov. Hranijo se 14 dni.
- Na AWS so podatki v EU (`eu-central-1`), DynamoDB je šifriran. Trenutna objava (Vercel `iad1`, Neon `us-east-1`) teče v ZDA; za EU bi izbral regijo `fra1` in Neon bazo v `eu-central-1`. Neon podatke šifrira v mirovanju in prenosu (TLS).

### Kaj bi spremenil za prave zdravstvene podatke (HIPAA)

Ta prototip ne zbira podatkov, ki bi identificirali osebo, zato ne obdeluje PHI. Če bi kviz postal del zdravstvene storitve (prijava, povezava z osebo):

1. **Pogodba BAA z AWS** in uporaba samo storitev, ki so HIPAA eligible (Lambda, API Gateway, DynamoDB, KMS, CloudWatch in Bedrock to so). Za AI bi preveril, ali model in endpoint v BAA spadata; sicer bi AI izklopil (`AiSelector=off`), saj kviz deluje tudi samo s pravili.
2. **Šifriranje s svojim ključem** (KMS customer managed key) za DynamoDB in dnevnike, z rotacijo ključev in omejenim dostopom do ključa.
3. **Avtentikacija in avtorizacija:** prijava (npr. Cognito z MFA), seje vezane na uporabnika, dostop samo do svojih podatkov, kratkotrajni žetoni.
4. **Revizijska sled:** CloudTrail (tudi data events za DynamoDB), beleženje vsakega dostopa do PHI, dnevniki brez vsebine odgovorov, nespremenljiva hramba (S3 Object Lock).
5. **Hramba in brisanje:** dokumentirana politika hrambe, Point-in-Time Recovery in varnostne kopije, preverljivo brisanje na zahtevo.
6. **Omrežje in dostop:** najmanjše potrebne IAM pravice z omejitvijo na konkretne vire, WAF pred API-jem, ločeni AWS računi za razvoj in produkcijo.
7. **Procesi:** ocena tveganj, varnostni pregledi, načrt odziva na incidente, izobraževanje ekipe.

## Nedokončani deli in kaj bi naredil naprej

- **AWS ni postavljen**, preverjen je samo lokalno. Dovoljenj IAM, CORS in omejitve hitrosti v pravem API Gatewayu zato še nisem preizkusil (razlog in postopek v razdelku »Zakaj je objava na Vercelu in ne na AWS«).
- **AI v objavi ni vklopljen** (razlog: stroški, glej »AI izbira, pravila odločajo«). Pred vklopom bi na nekaj sto realnih kombinacijah odgovorov primerjal izbire AI in pravil ter izmeril zakasnitev; izbira mora biti v 2,5 s, sicer velja pravilo.
- **Brez prave povezave do Bedrocka v testih:** izbira AI je testirana z nadomestki (napaka, časovna omejitev, neveljaven ID). Za kakovost izbir bi naredil majhen nabor primerov za ocenjevanje (eval).
- **Predpomnilnik izbir nima roka trajanja.** Ob spremembi banke vprašanj se poveča `choiceVersion`, stari vnosi pa bi lahko dobili TTL.
- **Samodejna postavitev:** potek testov za GitHub Actions je pripravljen, a se še ni izvedel (glej »Testi«), objava pa je ročna. Najprej bi vklopil teste ob vsakem pushu, nato postavitev ob združitvi v glavno vejo, ko testi uspejo.
- **Opazovanje:** metrike (delež izbir AI proti pravilom, zakasnitve, napake) in alarmi v CloudWatch.
