# Pregătire operativă XML · D100 și D300

Din **Conexiuni → Raportare fiscală**, firma și luna sunt selectate o singură dată.
Editorul pentru XML folosește CUI și denumire din portofoliu, câmpuri goale pentru
adresă/declarant și sume aprobate de contabil. Nu încarcă exemple sau sume fictive,
nu trimite nimic și nu salvează datele în browser. Descărcarea este candidatul
XML, nu o declarație oficial validată. Orice modificare invalidează previzualizarea
și confirmarea; schimbarea firmei/perioadei închide editorul. Pentru D100, se
selectează prin completarea sumelor numai cele patru obligații implementate în
[generator](ANAF_DECLARATION_GENERATION.md). D300: câmpurile oficiale v12
obligatorii și cele necesare controlului, restul separat; funcția de totaluri
calculează exact R32_2/R33_2/R34_2/R37_2/R40_2/R41_2/R42_2 din cele nouă sume
explicit introduse. Nu se presupun valori zero. Nu este calcul integral TVA.

Verificată lista ANAF la 29.12.2026:
- [D100: OPANAF 57/2026, schema, anexă, soft A/J](https://static.anaf.ro/static/10/Anaf/Declaratii_R/100.html).
- [D300: OPANAF 174/2026, schema, anexă, soft A/J](https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html).
- [D300: anexa v12](https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/structura_D300_v12.0.0_10022026.pdf).
Suma de control, regimul fiscal, plată și taxare rămân confirmate de contabil.
Nu este permisă prezentarea unui XML drept acceptat fără validatorul ANAF și
recipisa oficială. Diferențele dintre anexă și XSD sunt afișate, nu ascunse.
