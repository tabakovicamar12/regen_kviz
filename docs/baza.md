# Podatkovni model

Shramba ima dve vrsti zapisov: **seje** in **predpomnjene izbire**. Med njima ni tujega ključa. Seja se na izbiro sklicuje samo logično, prek ključa, ki ga izračunamo iz odgovorov. Tako izbira velja za vse seje z enakimi odgovori, zato je kviz ponovljiv.

Isti model ima dve fizični izvedbi:

- **PostgreSQL (Neon)** v trenutni objavi na Vercelu (`backend/internal/store/postgres.go`)
- **DynamoDB** v postavitvi za AWS (`backend/internal/store/dynamo.go`)

## ER diagram (PostgreSQL)

```mermaid
erDiagram
    quiz_sessions {
        text id PK "32 hex znakov, naključno (128 bitov)"
        jsonb data "Session: revision, answers, picks, createdAt, expiresAt"
        integer version "optimistično zaklepanje, +1 ob vsakem zapisu"
        timestamptz expires_at "createdAt + 48 h, indeks za čiščenje"
    }
    quiz_choices {
        text key PK "v1:<reža ali result>:<kanonični odgovori>"
        text value "JSON izbire, prva zapisana zmaga"
    }
    answer {
        text questionId "ključ v data.answers"
        text optionId "vrednost"
    }
    pick {
        text slot "ključ v data.picks: sleep ali final"
        text questionId "izbrano dodatno vprašanje"
        text key "odtis odgovorov, na katerih temelji izbira"
        text chosenBy "rules ali ai"
    }

    quiz_sessions ||--o{ answer : "data.answers (JSON)"
    quiz_sessions ||--o{ pick : "data.picks (JSON, največ 2)"
    pick }o--|| quiz_choices : "logično prek ključa, brez FK"
    quiz_sessions }o--o| quiz_choices : "rezultat: v1:result:<odgovori>"
```

`answer` in `pick` nista ločeni tabeli. Shranjena sta v stolpcu `data` (JSONB), ker se seja vedno bere in piše v celoti, nikoli po posameznem odgovoru. Ena vrstica na sejo omogoča en pogojni `UPDATE` na zahtevek in nobenih transakcij čez več tabel.

## Tabele

### `quiz_sessions`

| Stolpec | Tip | Opis |
|---|---|---|
| `id` | `text` PK | ID seje iz `POST /sessions`, brez povezave z osebo |
| `data` | `jsonb` | celotna seja (primer spodaj) |
| `version` | `integer` | zaklep: `UPDATE ... SET version = version + 1 WHERE id = $1 AND version = $3`; če se ne posodobi nobena vrstica, je nekdo vmes pisal (ponovni poskus, nato `409 STALE_REVISION`) |
| `expires_at` | `timestamptz` | po tem času seja ne obstaja več; indeks `quiz_sessions_expires_at` za občasno brisanje |

`revision` (v `data`) in `version` sta namenoma ločena: `revision` vidi odjemalec in se poveča samo ob sprejetem spremenjenem odgovoru, `version` pa je notranji zaklep, ki se poveča ob vsakem zapisu (tudi ko se izbere samo dodatno vprašanje).

Primer `data`:

```json
{
  "id": "c1d896f67ac3faafb5b00b5296189c2c",
  "revision": 4,
  "answers": { "sleep_quality": "tired", "sleep_regularity": "no", "sleep_hours": "6_7", "sleep_disruptor": "screen" },
  "picks": {
    "sleep": { "questionId": "sleep_disruptor", "key": "sleep_hours=6_7&sleep_quality=tired&sleep_regularity=no", "chosenBy": "rules" }
  },
  "createdAt": "2026-12-21T17:01:20Z",
  "expiresAt": "2026-12-23T17:01:20Z"
}
```

### `quiz_choices`

| Stolpec | Tip | Opis |
|---|---|---|
| `key` | `text` PK | `v1:` + reža in kanonični odgovori, npr. `v1:sleep:sleep_hours=6_7&sleep_quality=tired&sleep_regularity=no`, ali `v1:result:<vsi odgovori>` |
| `value` | `text` | JSON izbire: za režo `{"questionId", "key", "chosenBy"}`, za rezultat `{"insightIds": [...], "suggestionIds": [...]}` |

Zapis je `INSERT ... ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key RETURNING value`: ob sočasnih zapisih obe seji dobita isto, prvo shranjeno izbiro. Predpona `v1:` se poveča ob spremembi banke vprašanj, s čimer stare izbire prenehajo veljati.

Tabeli se ustvarita ob zagonu (`CREATE TABLE IF NOT EXISTS`), ločene migracije niso potrebne.

## DynamoDB (AWS)

Ena tabela s ključem `pk`, oba tipa zapisov v njej (single-table design):

| `pk` | Atributi | Ustreza |
|---|---|---|
| `s#<sessionId>` | `data` (JSON), `version`, `expiresAt` (epoch, **TTL**) | `quiz_sessions` |
| `c#v1:<ključ>` | `value` | `quiz_choices` |

- Zaklep: `ConditionExpression: version = :v` (pri ustvarjanju `attribute_not_exists(pk)`).
- Izbira: `attribute_not_exists(pk)`; ob neuspehu se prebere obstoječa.
- Branje je `ConsistentRead`, da osvežitev strani takoj vidi zadnji odgovor.
- Potekle seje izbriše DynamoDB TTL sam, v PostgreSQL pa jih ob branju izločimo (`expires_at > now()`) in občasno pobrišemo.

## Kaj se ne shranjuje

Ni imen, e-pošte, IP naslovov, starosti ali lokacije. Rezultat se ne shranjuje, ker se ob vsakem `GET /result` izračuna iz odgovorov. Shranjena je samo izbira AI ali pravil, da je rezultat ponovljiv.
