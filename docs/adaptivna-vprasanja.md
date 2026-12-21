# Adaptivna vprašanja in rezultat (AI izbere, pravila določajo)

Kviz na dveh mestih doda **eno dodatno vprašanje**, ki se navezuje na dosedanje odgovore.
Primer: kdo spi 6–7 ur in se včasih zbudi utrujen, dobi vprašanje »Kaj te zvečer najpogosteje drži pokonci?«.

## Kako deluje

```
odgovori ──► pravila (Go) ──► seznam dovoljenih vprašanj ──► izbira (AI ali pravila) ──► preverjanje ──► vprašanje
                                   (banka, followups.ts)          (Claude na Bedrocku)       (ID mora biti na seznamu)
```

| Mesto (slot) | Kdaj | Kandidati (primeri) |
|---|---|---|
| `sleep` | takoj za vprašanjem o urah spanja | kaj drži pokonci, kako se zbudiš, dremež, kaj pomaga pri spanju |
| `final` | na koncu, ko so znani vsi odgovori | čas treninga, vir stresa, navade po treningu, padec energije, želeno gibanje, kaj izboljšati |

- **Banka vprašanj je fiksna** (`backend/internal/quiz/followups.go`, enako v `frontend/src/quiz/followups.ts` za mock): vsa besedila in odgovori so vnaprej napisani in pregledani. AI vprašanj **ne piše**, samo izbere eno s seznama.
- **Seznam dovoljenih vprašanj določijo pravila** (pogoj `eligible`). AI ne more izbrati vprašanja o stresu, če stresa ni.
- **Strežnik preveri izbiro:** neznan ID, napaka, zavrnitev ali odziv po več kot 2,5 s pomenijo, da velja izbira pravil (`priority`). Kviz vedno deluje, tudi brez AI.
- **Ponovljivost:** izbira se shrani pod ključ iz odgovorov, na katerih temelji. Enaki odgovori dajo vedno isto vprašanje, tudi ob osvežitvi strani, v drugi seji in pri dvojnem pošiljanju.
- **Sprememba prejšnjega odgovora** (gumb Nazaj): izbira se naredi znova. Če je izbrano isto vprašanje, njegov odgovor ostane, sicer se odstrani.
- **Ocena 0–100 se ne spremeni:** dodatna vprašanja nimajo točk (`points: null`) in samo izostrijo predloge (npr. »Zadnja ura brez zaslona« namesto splošnega nasveta o spancu).
- **Preglednost:** pod vprašanjem piše, zakaj ga dobiš (»Ker spiš 6–7 ur in se včasih zbudiš utrujeno.«). To besedilo sestavi koda iz odgovorov, ne AI.
- **Dolžina kviza:** 9 ali 10 osnovnih vprašanj in 2 dodatni, skupaj 11 ali 12 (zahteva: 8–12).

## Rezultat: povezave in predlogi

| Del | Kdo določi | Kaj lahko naredi AI |
|---|---|---|
| Ocena 0–100 in ocene področij | samo koda (povprečja, uteži, pravila kombinacij) | nič |
| Povezave v tvojih odgovorih (1–2) | pravila določijo, katere iz knjižnice `insights.ts` veljajo | izbere 2 izmed veljavnih in njun vrstni red |
| Predlogi (2–3) | pravila določijo, kateri iz knjižnice `scoring.ts` veljajo | izbere 3 izmed veljavnih in njihov vrstni red |
| »Zakaj ta predlog« in »Na podlagi« | koda iz dejanskih odgovorov | nič |

- **Strežnik sprejme izbiro AI** samo, če gre za veljavno podmnožico: znani ID-ji, brez ponavljanj in točno pravo število (`validSubset`). Sicer velja vrstni red pravil, rezultat pa pokaže `chosenBy: "rules"`.
- **AI nikoli ne piše besedila.** Vse povezave in predlogi so naša besedila s podlago v polju `basis`.
- **Povezava »v dobrem ravnovesju« se pokaže samo, ko je res:** vsa področja imajo vsaj 70.
  - Sicer rezultat pove, katero področje skupno oceno najbolj zniža (utež × manjkajoče točke, točno tako, kot se računa ocena), in navede odgovore, ki ga znižujejo.
- **Pravila kombinacij v oceni** so vidna v razdelku »Kako je nastala ocena«:

| Pravilo | Področje | Točke |
|---|---|---|
| Zelo naporni treningi brez lahkega dne | trening | −15 |
| Naporni treningi in pogosto zategnjene mišice | trening | −5 |
| Manj kot 6 ur spanja ob 4 ali več treningih na teden | spanje | −8 |
| Dovolj spanja ob rednem ritmu | spanje | +5 |
| Veliko stresa in skoraj nič časa zase | stres | −8 |
| Nizka energija ob manj kot 6 urah spanja | počutje | −5 |

**Preverjeno na 3000 naključnih kombinacijah odgovorov:**
- v nobenem besedilu ni prepovedanih izrazov (zdravila, dodatki, odmerki, diagnoze, ...);
- vsaka povezava se sklicuje samo na odgovore, ki obstajajo;
- izbira AI nikoli ne spremeni ocene;
- strežnik zavrne vsako napačno izbiro (neznan ID, ponovitev, napačno število, napačen tip).

## Kaj dobi AI (in česa ne)

Dobi **samo** besedila izbranih odgovorov in seznam kandidatov (ID, vprašanje, namen):

```json
{
  "answers": [{ "question": "Koliko ur ponavadi spiš med tednom?", "answer": "6–7" }],
  "candidates": [{ "id": "sleep_disruptor", "text": "Kaj te zvečer najpogosteje drži pokonci?", "purpose": "..." }]
}
```

- **Ne dobi:** ID seje, IP naslova, časa, naprave ali prostega besedila. Kviz prostega besedila sploh nima, zato osebnih podatkov ni mogoče vnesti.
- **Odgovori v strogi obliki** (structured outputs, JSON shema), kjer je `questionId` omejen na ID-je kandidatov.
- **Nima interneta ali orodij:** ne išče in ne bere virov. Izbira samo med našimi vprašanji.
- **Model:** Claude Opus 5.5 na Amazon Bedrock (`anthropic.claude-opus-5-5`) z nizkim effortom (`low`). Teče v regiji EU (`eu-central-1`), dostop prek IAM vloge Lambde, **brez ključev v kodi**. Bedrock vnosov ne uporablja za učenje modelov.
- **HIPAA:** Bedrock je primeren za HIPAA, kar pa zahteva pogodbo BAA z AWS. Ker kviz ne zbira osebnih podatkov, za ta prototip ni potrebna.

## Viri in avtorske pravice

- **Vsa besedila vprašanj in predlogov smo napisali sami.** Iz nobenega vira ni prepisan noben odstavek, slika ali logotip.
- **Predlogi temeljijo na splošno znanih javnozdravstvenih priporočilih** in so povzeti s svojimi besedami. Podlaga je pri vsakem pravilu v polju `basis` v `scoring.ts`:
  - trajanje spanja za odrasle (7 ali več ur): skupna priporočila AASM in SRS, 2015;
  - telesna dejavnost in manj dolgega sedenja: smernice SZO (WHO) za telesno dejavnost in sedentarno vedenje, 2020;
  - spalna higiena (zasloni, okolje, redni ritem, dremež) in kratki odmori za obvladovanje stresa: splošna priporočila javnozdravstvenih ustanov (npr. NIJZ).
- **Brez diagnoz, zdravil, prehranskih dopolnil in odmerkov.** Navedene so samo navade (minute gibanja, ura spanja).
- **Plačljivi in zaprti viri ter vsebine drugih aplikacij se ne uporabljajo.**
- **Ilustracije** smo ustvarili sami (Higgsfield). Generacijski prompt je zapisan v vsaki datoteki.

## Testi (minimalno)

- Ocena je enaka ne glede na odgovore na dodatna vprašanja.
- Odgovor na dodatno vprašanje, ki ni na poti, je zavrnjen (`INVALID_QUESTION`), neznan odgovor pa `INVALID_OPTION`.
- AI vrne neznan ID ali se ne odzove pravočasno: velja izbira pravil.
- Enaki odgovori dajo vedno isti ključ in isto vprašanje.
- Sprememba prejšnjega odgovora: ponovna izbira in ohranitev odgovora, če je vprašanje isto.
