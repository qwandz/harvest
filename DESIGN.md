# Harvest Conta — sistem vizual și flux

## Surse open-source evaluate
- [Tabler](https://github.com/tabler/tabler) — model pentru navigarea pe secțiuni, tabele, formulare și stări responsive. Nu a fost importat Bootstrap: interfața existentă Vite poate fi păstrată mai rapidă și mai ușor de întreținut.
- [shadcn-admin](https://github.com/satnaing/shadcn-admin) — inspirație pentru panouri spațioase și ierarhie vizuală, navigare compactă, filtre explicite.
- [Tremor Dashboard OSS](https://github.com/tremorlabs/template-dashboard-oss) — model pentru indicatori, priorități și vizualizarea progresului. Graficul Harvest este calculat exclusiv din datele reale returnate de API, fără date demonstrative în producție.
- [Lucide Static](https://github.com/lucide-icons/lucide) — reutilizat direct prin importuri SVG individuale; ISC/MIT. Simbolul vegetal al brandului rămâne propriu.
- Fontsource: Manrope, inclusiv titlurile cu greutate 800 (SIL Open Font License), găzduite local, inclusiv caracterele românești. Nicio cerere la furnizor extern de fonturi.
- Licențele componentelor utilizate sunt în `public/third-party-notices.txt`.

## Logică și priorități
1. Cabinetul adaugă clientul prin CUI, apoi completează/verifică datele ANAF.
2. Trimite o invitație privată clientului sau încarcă documente în numele lui.
3. Clientul alege tipul de document și fotografiază/încarcă; selecția fișierelor este păstrată când schimbă tipul.
4. Contabilul verifică extragerea și totalurile; lista poate fi filtrată după stare, firmă, tip și luna primirii.
5. Facturile aprobate în RON intră în fluxul de pregătire SAGA. Rapoartele Z rămân separate, în centralizatoare de verificare, fără export contabil automat.
6. Exportul XML nu certifică importul. SAGA WEB rămâne o coadă de import cu confirmarea contabilului.
7. Panoul identifică următorul pas pe baza datelor existente, fără sume inventate, fără statut fals de conectare.

Paletă naturală crem, salvie, verde de pădure, accent auriu pentru atenționări. Spațiu generos, contrast pentru citire, navigare fixă jos pe mobil, animații discrete dezactivate la preferința de mișcare redusă. API-ul, baza D1, fișierele R2 și rolurile rămân neschimbate.
