# Centrul de mesaje private

## Decizie tehnică și sisteme examinate

Am comparat proiectele publice de mai jos pentru o experiență de inbox, nu pentru a introduce o nouă platformă sau a transfera datele clienților.

| Proiect | Licență și model tehnic | Decizie |
| --- | --- | --- |
| [Chatwoot](https://github.com/chatwoot/chatwoot) · [licență](https://github.com/chatwoot/chatwoot/blob/develop/LICENSE) | MIT pentru codul din afara directorului enterprise; enterprise are [licență distinctă](https://github.com/chatwoot/chatwoot/blob/develop/enterprise/LICENSE). Platformă de suport cu inbox și conversații, infrastructură Rails și servicii de date proprii. | Referință pentru listă, filtre și previzualizare. Nu importăm cod sau funcții enterprise. |
| [Papercups](https://github.com/papercups-io/papercups) · [licență](https://github.com/papercups-io/papercups/blob/master/LICENSE) | MIT, aplicație Elixir pentru mesagerie de suport; depozitul declară maintenance mode. | Nu adăugăm o infrastructură/runtime separat și nici dependență de proiectul în mentenanță. |
| [Mattermost](https://github.com/mattermost/mattermost) · [licențe](https://github.com/mattermost/mattermost/blob/master/LICENSE.txt) | Distribuții compilate MIT, sursa are condiții AGPL și componente enterprise distincte; Go/React/PostgreSQL. | Nu copiem cod și nu introducem un server de colaborare generalist. |
| [Cloudflare Workers Chat Demo](https://github.com/cloudflare/workers-chat-demo) · [licență](https://github.com/cloudflare/workers-chat-demo/blob/master/LICENSE) | Licență BSD cu 3 clauze; demonstrație WebSocket Hibernation și Durable Objects pentru conversații în timp real. | Referință pentru o posibilă etapă ulterioară; nu preluăm cod și nu configurăm Durable Objects acum. [Tarifarea oficială](https://developers.cloudflare.com/durable-objects/platform/pricing/) include limite și consum contorizat. |

Alegem infrastructura Harvest deja disponibilă: Cloudflare Workers, D1 și autentificarea portalului. Nu există servicii suplimentare, costuri de licență sau configurări ale furnizorilor. Consumul D1/Workers rămâne supus limitelor planului; nu promitem trafic gratuit nelimitat.

## Funcții și limite

- Contabilul vede lista de firme, ultima previzualizare de maximum 120 de caractere, data mesajului și numărul mesajelor necitite pentru propriul cont.
- Filtru după nume/CUI, doar necitite, sortare după activitate sau nume, maximum 30 de firme/pagină. Activitatea din alte sesiuni poate schimba ordinea între pagini; actualizarea manuală revine la început.
- Clientul vede exclusiv conversația firmei sale. Colaboratorul cu drepturi doar de consultare nu primește acces suplimentar.
- Mesajele sunt salvate în D1; formularul confirmă salvarea, nu livrarea prin e-mail sau notificare. Citirea este confirmată manual, monotonic, de cel puțin un cont autorizat din partea opusă. Nu afișăm identitatea destinatarului care a confirmat și nu presupunem că toate persoanele au citit.
- Modelele de mesaje completează exclusiv ciorna din memorie; contabilul verifică și trimite explicit. Documentele asociate păstrează autorizarea existentă pe firmă.
- Linkul intern conține identificatorul firmei, nu text sau cheie. La deschidere, sesiunea trebuie să aibă acces la firmă. Nu ocolește autentificarea.
- Nu există WebSocket, notificări push, e-mail, WhatsApp sau trimitere automată. Lista și conversația se actualizează la cerere.

Tabelele și auditul existent sunt reutilizate; nu este necesară migrare sau schimbare de configurare.
