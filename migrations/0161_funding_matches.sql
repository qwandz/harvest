-- Open Romanian calls that may concern firms, read daily from the national MySMIS list. Public data, no workspace content.
CREATE TABLE national_calls(
 code TEXT PRIMARY KEY CHECK(length(code) BETWEEN 3 AND 57),
 programme TEXT NOT NULL,
 title TEXT NOT NULL,
 opens TEXT NOT NULL DEFAULT '',
 closes TEXT NOT NULL CHECK(length(closes)=16),
 budget INTEGER,
 asked INTEGER,
 part TEXT NOT NULL,
 seen_at INTEGER NOT NULL
);
CREATE INDEX national_calls_closes ON national_calls(closes);
INSERT INTO national_calls(code,programme,title,closes,budget,asked,part,seen_at) VALUES
 ('PAP/1311/PAP_P2/OP2/OS2.1/PAP_A9','Program pentru Acvacultură și Pescuit','Acțiunea 2.1.1 – Investiții în acvacultură-APELUL 4','2027-01-31 17:00',165901591,0,'Acvacultură',1798794000),
 ('PFM/1072/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Achiziția vehiculelor pentru transportul feroviar de mărfuri (unități de tracțiune), astfel încât să se califice ca vehicule cu emisii zero (electrice, electrice cu baterii) - Înlocuirea vehiculelor pentru transportul feroviar de marfă','2027-03-08 23:59',196803750,143614257,'Fondul pentru Modernizare',1798794000),
 ('PFM/1247/PFM_P9/NA/P9_OS3/FM_9.3','Program Fondul pentru Modernizare','Promovarea infrastructurii pentru o mobilitate cu emisii zero în sprijinul întreprinderilor și comunităților (e-MOVE RO) - Submăsura 3','2027-02-15 23:59',404103700,5679437,'Fondul pentru Modernizare',1798794000),
 ('PFM/1187/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Achiziția vehiculelor pentru transportul maritim sau pe căi navigabile interioare de pasageri și marfă, astfel încât să se califice ca vehicule cu emisii zero (electrice)','2027-03-08 23:59',115458200,3794364698,'Fondul pentru Modernizare',1798794000),
 ('PFM/1255/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Achiziția vehiculelor cu emisii zero de către operatori economici ce au înscris în domeniul de activitate activități anexe transportului pe apă - navigație, pilotaj, activități de remorcare și acostare','2027-02-09 23:59',204675900,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1252/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Achiziția vehiculelor cu emisii zero de către operatori economici ce au înscris în domeniul de activitate servicii anexe transportului terestru - operațiuni de manevră feroviară','2027-02-09 23:59',314886000,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1029/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Achiziția vehiculelor pentru transportul maritim sau pe căi navigabile interioare de pasageri și marfă astfel să se califice ca vehicule cu emisii zero-Înlocuirea vehiculelor pentru transportul maritim și pe căi navigabile interioare de pasageri și marfă','2027-03-08 23:59',78721500,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1251/PFM_P9/NA/P9_OS3/FM_9.3','Program Fondul pentru Modernizare','Dezvoltarea infrastructurii de reîncărcare a vehiculelor electrice pe rețeaua națională de autostrăzi, drumuri expres și naționale "e-Mobility RO"  Submăsura 2','2027-02-26 23:59',1044371900,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1234/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Inlocuirea utilajelor și echipamentelor neperformante din punct de vedere al consumului de energie din sectorul transportului naval cu utilaje și echipamente cu emisii zero- Submasura 1','2027-02-09 23:59',682253000,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1258/PFM_P9/NA/P9_OS3/FM_9.3','Program Fondul pentru Modernizare','Promovarea infrastructurii pentru o mobilitate cu emisii zero în sprijinul întreprinderilor și comunităților (e-MOVE RO) Submăsura 1','2027-02-26 23:59',305156022,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1259/PFM_P9/NA/P9_OS3/FM_9.3','Program Fondul pentru Modernizare','Promovarea infrastructurii pentru o mobilitate cu emisii zero în sprijinul întreprinderilor și comunităților (e-MOVE RO) Submăsura 1- achiziția de Unități de Alimentare la Sol (Ground Power Units- GPU-uri)','2027-02-26 23:59',41218577,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1254/PFM_P9/NA/P9_OS3/FM_9.3','Program Fondul pentru Modernizare','Promovarea infrastructurii pentru o mobilitate cu emisii zero în sprijinul întreprinderilor și comunităților (e-MOVE RO) Submăsura 2','2027-02-26 23:59',482825200,0,'Fondul pentru Modernizare',1798794000),
 ('PFM/1206/PFM_P9/NA/P9_OS2/FM_9.2','Program Fondul pentru Modernizare','Înlocuirea de utilaje sau echipamente aeroportuare cu emisii zero - Submăsura 1','2027-02-09 23:59',367367000,0,'Fondul pentru Modernizare',1798794000),
 ('PCIDIF/144/PCIDIF_P1/OP1/RSO1.1/PCIDIF_A3','Program Creștere Inteligentă','Finanțarea proiectelor care vizează sinergii cu acțiunile Orizont Europa și alte programe europene, în cadrul Acțiunii 1.3, pentru regiunile mai dezvoltate','2028-12-29 17:00',44081352,93184450,'Creștere Inteligentă',1798794000),
 ('PCIDIF/146/PCIDIF_P1/OP1/RSO1.1/PCIDIF_A3','Program Creștere Inteligentă','Finanțarea proiectelor care vizează sinergii cu acțiunile Orizont Europa și alte programe europene, în cadrul Acțiunii 1.3','2028-12-29 17:00',153284070,105565243,'Creștere Inteligentă',1798794000),
 ('PRC/1059/PRC_P2/OP1','Program Regional Centru','Acțiunea 2.2 - Întreprinderi digitale pentru o economie avansată, Apel 2','2027-02-02 12:00',74497051,100869262,'Regional Centru',1798794000),
 ('PRC/1289/PRC_P1/OP1','Program Regional Centru','Intervenția 1.2.2 - Clustere inovative, Apel 2','2027-03-01 12:00',22285651,0,'Regional Centru',1798794000),
 ('PRNV/1272/PRNV_P1/OP1/RSO1.3/PRNV_A39','Program Regional Nord-Vest','PRNV/2026/131.I/1 - Sprijin pentru dezvoltarea de tehnologii strategice pentru Europa – STEP','2027-05-03 10:00',43472936,6063169,'Regional Nord-Vest',1798794000),
 ('PRSE/937/PRSE_P1/OP1/RSO1.3/PRSE_A5','Program Regional Sud-Est','PRSE/1.5/ 2026/ Acțiunea 1.5 Sprijinirea companiilor prin intermediul infrastructurilor suport de afaceri/ Parcuri industriale','2027-04-26 14:00',314604000,16848794,'Regional Sud-Est',1798794000),
 ('PRSM/908/PRSM_P4/OP3/RSO3.2/PRSM_A29','Program Regional Sud Muntenia','Finanțarea infrastructurii de reîncărcare destinată vehiculelor electrice în cadrul Programului Regional Sud-Muntenia 2021-2027','2027-03-31 14:00',12587400,3056577,'Regional Sud Muntenia',1798794000),
 ('PRSM/1300/PRSM_P1/OP1/RSO1.3/PRSM_A43','Program Regional Sud Muntenia','Intensificarea creșterii sustenabile și creșterea competitivității prin sprijinirea clusterelor','2027-08-31 14:00',31433529,0,'Regional Sud Muntenia',1798794000),
 ('PRSVO/1065/PRSVO_P9/OP4/RSO1.6/PRSVO_A24','Program Regional Sud-Vest Oltenia','Sprijin pentru dezvoltarea tehnologiilor strategice','2027-03-19 12:00',145855635,0,'Regional Sud-Vest',1798794000),
 ('PS/1280/PS_P9/OP1/RSO1.6/PS_P9_RSO1.6_A13','Program Sănătate','Sprijinirea proiectelor de dezvoltare a soluțiilor de cercetare cu aplicabilitate în domeniul medical în condiții STEP în sectorul biotehnologiilor, tehnologiilor digitale și inovației tehnologice profunde - Măsura a.','2027-03-31 17:00',415445363,0,'Program Sănătate',1798794000),
 ('PS/1327/PS_P9/OP1/RSO1.6/PS_P9_RSO1.6_A13','Program Sănătate','Sprijinirea proiectelor de dezvoltare a soluțiilor de cercetare cu aplicabilitate în domeniul medical în condiții STEP în sectorul biotehnologiilor, tehnologiilor digitale și inovației tehnologice profunde - Măsura b.','2027-03-31 17:00',427864037,0,'Program Sănătate',1798794000),
 ('PTJ/831/PTJ_P2/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 2 Hunedoara','2027-01-28 17:00',120462481,253010214,'Tranziție Justă',1798794000),
 ('PTJ/832/PTJ_P3/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 3 Dolj','2027-01-28 17:00',155248634,127840194,'Tranziție Justă',1798794000),
 ('PTJ/833/PTJ_P4/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 4 Galați','2027-01-28 17:00',114185281,102708352,'Tranziție Justă',1798794000),
 ('PTJ/830/PTJ_P1/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea  capacităților mici de producție din RES, PTJ - Prioritatea 1 Gorj','2027-01-28 17:00',192612926,144312932,'Tranziție Justă',1798794000),
 ('PTJ/835/PTJ_P6/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 6 Mureș','2027-01-28 17:00',91318330,91627923,'Tranziție Justă',1798794000),
 ('PTJ/834/PTJ_P5/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 5 Prahova','2027-01-28 17:00',125842940,44079920,'Tranziție Justă',1798794000),
 ('PTJ/859/PTJ_P2/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 2 Hunedoara ITI VALEA JIULUI','2027-01-28 17:00',64864408,48998830,'Tranziție Justă',1798794000),
 ('PTJ/1079/PTJ_P5/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',70955154,0,'Tranziție Justă',1798794000),
 ('PTJ/1075/PTJ_P1/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',217938009,0,'Tranziție Justă',1798794000),
 ('PTJ/1076/PTJ_P2/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',53196793,0,'Tranziție Justă',1798794000),
 ('PTJ/1229/PTJ_P2/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','ITI V Jiului - Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',28644427,0,'Tranziție Justă',1798794000),
 ('PTJ/1077/PTJ_P3/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',18500467,0,'Tranziție Justă',1798794000),
 ('PTJ/1078/PTJ_P4/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',40622299,0,'Tranziție Justă',1798794000),
 ('PTJ/1080/PTJ_P6/NA/JSO8.1/PTJ_A11','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)','Energie verde accesibilă și mobilitate nepoluantă, RES - Comunități energie','2027-03-31 17:00',109116118,0,'Tranziție Justă',1798794000);
-- What Harvest found for each firm. items = everything that fits now; fresh = what nobody in the cabinet has opened yet.
CREATE TABLE funding_scans(
 client_id TEXT PRIMARY KEY NOT NULL REFERENCES clients(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 items TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(items)),
 fresh TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(fresh)),
 missing INTEGER NOT NULL DEFAULT 0,
 found_at INTEGER NOT NULL DEFAULT 0,
 scanned_at INTEGER NOT NULL
);
CREATE INDEX funding_scans_workspace ON funding_scans(workspace_id,client_id);
CREATE TABLE platform_jobs_next(
 name TEXT PRIMARY KEY CHECK(name IN ('news','forms','eu-calls','ro-calls-1','ro-calls-2','ro-calls-3','funding-match')),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 started_at INTEGER NOT NULL DEFAULT 0,
 finished_at INTEGER,
 success_at INTEGER,
 outcome TEXT NOT NULL DEFAULT 'never' CHECK(outcome IN ('never','running','ok','partial','failed')),
 requests INTEGER NOT NULL DEFAULT 0,
 detail TEXT NOT NULL DEFAULT ''
);
INSERT INTO platform_jobs_next SELECT name,enabled,started_at,finished_at,success_at,outcome,requests,detail FROM platform_jobs;
DROP TABLE platform_jobs;
ALTER TABLE platform_jobs_next RENAME TO platform_jobs;
INSERT INTO platform_jobs(name) VALUES('ro-calls-1'),('ro-calls-2'),('ro-calls-3'),('funding-match');
