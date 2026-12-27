# Sorted · România (pilot)
1. În Harvest: Integrări și cabinet → Sorted · gestiune → selectează firma → Generează cod de conectare.
2. În Sorted: Integrations → Accounting → Harvest Conta · Romania → lipește codul (15 minute), verifică denumirea și CUI, confirmă.
3. Testează conexiunea, previzualizează cele două articole fictive și confirmă trimiterea. Actualizează modulul Harvest pentru consultare.
4. Revocă din Harvest sau deconectează în Sorted. Codul/tokenul nu este disponibil după afișarea inițială; tokenul expiră în 90 zile.

## Contract server-to-server
POST exclusiv la /api/sorted-bridge/v1/{inspect,claim,status,snapshot,disconnect}, JSON, fără Cookie sau Origin. Autorizație Bearer hc_pair_… numai inspect/claim; codul de 256 biți este consumat atomic la claim, iar Sorted generează hc_link_… aleator de 256 biți. Harvest stochează numai hash SHA-256, nu tokenul/codul. Sorted criptează tokenul în integration_connections. Niciun CUI/ID furnizat de expeditor nu poate schimba firma legată. Linkurile sunt revocabile și expirabile. Identitatea este minimă (firmă/CUI, scop fix, expirare). Instantaneele izolate (maxim 200 articole, 20 instantanee pe firmă) au cheia de deduplicare calculată din conținutul normalizat, cu data de captură. Mișcări existente, documente și valori contabile nu se ating. Evenimentele automate sunt asociate în audit cu proprietarul care a emis autorizația. Rate limiting, corp limitat, fără redirect/URL din datele utilizatorului.

Transferul real este **dezactivat** dacă oricare server nu activează explicit HARVEST_SORTED_REAL_SYNC_ENABLED=true și rămâne interzis în conturile Harvest pilot; validările de securitate independentă/contabilitate și testarea autorizată sunt necesare înaintea activării. Doar cantități de lucru, fără costuri/monede, TVA, inventar fiscal, date despre comenzi ori clienți. Nicio sincronizare programată.

Test local: bază D1 sintetică, browser 390 și 1440 px, protocolul Sorted real (transport injectat către server local), confirmare, duplicat, revocare, blocare origine/cookie, lipsă acces între firme și fără modificare de stoc. Verificarea producției nu utilizează credențiale reale.
