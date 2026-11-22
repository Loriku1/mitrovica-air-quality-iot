# Komunikimi – Cilësia e ajrit në Mitrovicë (IoT)

## 1. Përmbledhje

Platforma Mitrovica Air Quality IoT përdor arkitekturë me mikroshërbime dhe dy modele kryesore komunikimi:

- **RabbitMQ** për komunikim asinkron përmes ngjarjeve.
- **HTTP REST** për komunikim sinkron ndërmjet shërbimeve.

Ngjarjet përpunohen sipas modelit *at-least-once*. Për këtë arsye, konsumuesit përdorin `event_id` për të parandaluar përpunimin e dyfishtë të të njëjtës ngjarje.

## 2. Lidhjet ndërmjet shërbimeve

| Nga | Te | Lloji | Çka dërgohet | Timeout | Retry | Kur dështon | Çelësi i idempotencës |
|---|---|---|---|---|---|---|---|
| ingestion-service | storage-service | Asinkron (RabbitMQ) | `measurement.received` | — | Nuk është konfiguruar retry limit | Mesazhi mbetet në radhë ose ri-futet në radhë pas dështimit të konsumuesit | `event_id` |
| ingestion-service | alert-service | Asinkron (RabbitMQ) | `measurement.received` | — | Nuk është konfiguruar retry limit | Mesazhi mbetet në radhë ose ri-futet në radhë pas dështimit të konsumuesit | `event_id` |
| alert-service | storage-service | Sinkron (HTTP) | `GET /internal/measurements/latest?sensorId={sensorId}` | 1000 ms | 1 retry (2 tentativa gjithsej) | Përdor cache-in në memorie nëse ekziston; përndryshe kthen gabim | — |

**Shënim:** Dead Letter Queue (DLQ) dhe politika e retry me numër të kufizuar tentativash nuk janë implementuar në këtë version.

## 3. Ngjarjet

Ngjarja kryesore e platformës është `measurement.received`.

Ajo krijohet nga Ingestion Service pasi matja dhe ngjarja përkatëse ruhen në databazë.

| Ngjarja | Prodhuesi | Konsumuesi | Fushat |
|---|---|---|---|
| `measurement.received` | ingestion-service | storage-service | event_id, sensor_id, pm25, pm10, timestamp, location |
| `measurement.received` | ingestion-service | alert-service | event_id, sensor_id, pm25, pm10, timestamp, location |

RabbitMQ përdor exchange-in `measurement.events` të tipit `fanout`, i cili shpërndan ngjarjen në dy radhë:

- `storage.measurements`
- `alert.measurements`

Të dyja radhët janë durable.

## 4. Struktura e ngjarjes

Shembull i një mesazhi `measurement.received`:

```json
{
  "event_id": "574ade3a-5ef1-4307-9502-3e563ea67e4c",
  "sensor_id": "sensor-mitrovica-002",
  "pm25": 42.5,
  "pm10": 78.3,
  "timestamp": "2026-11-22T14:30:00.000Z",
  "location": "Mitrovica"
}
```

`event_id` është identifikues unik për secilën ngjarje dhe përdoret nga konsumuesit për deduplikim.

## 5. Komunikimi sinkron HTTP

Alert Service komunikon me Storage Service përmes HTTP.

Endpoint-i:

`GET /internal/measurements/latest?sensorId={sensorId}`

Parametri `sensorId` identifikon sensorin për të cilin kërkohet matja e fundit.

Konfigurimi i klientit HTTP:

- Timeout: 1000 ms.
- Një retry pas dështimit.
- Gjithsej dy tentativa.
- Nëse të dyja tentativat dështojnë, përdoret cache-i në memorie nëse ekziston një matje e ruajtur më parë.

## 6. Diagrami i sekuencës

```mermaid
sequenceDiagram
    autonumber
    actor Sensor as IoT Sensor
    participant I as Ingestion Service
    participant DB as Ingestion Database
    participant O as Outbox Publisher
    participant R as RabbitMQ
    participant S as Storage Service
    participant SD as Storage Database
    participant A as Alert Service
    participant AD as Alert Database

    Sensor->>I: POST /measurements
    I->>I: Validate measurement
    I->>DB: BEGIN
    I->>DB: Insert measurement
    I->>DB: Insert outbox event
    I->>DB: COMMIT
    I-->>Sensor: HTTP 201 Created

    O->>DB: Read unpublished events
    O->>R: Publish measurement.received
    R->>S: Deliver to storage.measurements
    R->>A: Deliver to alert.measurements

    S->>SD: Check event_id
    S->>SD: Insert measurement and processed event
    S-->>R: ACK after commit

    A->>AD: Check event_id
    A->>AD: Evaluate thresholds and create alerts
    A-->>R: ACK after commit

    A->>S: GET latest measurement
    S-->>A: HTTP JSON response
```
## 7. Sjellja gjatë dështimit të shërbimeve

### 7.1. Dështimi i Alert Service

Nëse Alert Service ndalet, RabbitMQ vazhdon t'i ruajë mesazhet në radhën durable `alert.measurements`.

Mesazhet mbeten në radhë derisa konsumuesi të rikthehet. Pas rinisjes së Alert Service, mesazhet e papërpunuara përpunohen automatikisht.

Gjatë ndërprerjes nuk krijohen alarme të reja nga ky shërbim.

### 7.2. Dështimi i Ingestion Service

Nëse Ingestion Service ndalet, matjet e reja nuk mund të pranohen përmes API-së së tij.

Matjet që janë ruajtur më parë në databazë dhe ngjarjet e papublikuara në tabelën `outbox_events` mbeten të ruajtura.

Pas rikthimit të shërbimit, Outbox Publisher vazhdon publikimin e ngjarjeve të papublikuara në RabbitMQ.

### 7.3. Dështimi i Storage Service

Nëse Storage Service ndalet, mesazhet e publikuara mbeten në radhën durable `storage.measurements`.

Kur shërbimi rikthehet, konsumuesi vazhdon përpunimin e mesazheve të mbetura dhe i ruan matjet në databazë.

Gjatë ndërprerjes, endpoint-et HTTP të Storage Service nuk janë të disponueshme.

Nëse Alert Service tenton të komunikojë me Storage Service gjatë kësaj kohe, klienti HTTP provon përsëri kërkesën dhe përdor cache-in në memorie nëse ka të dhëna të ruajtura më parë.

## 8. Transactional Outbox Pattern

Transactional Outbox është implementuar në Ingestion Service për të siguruar që matjet dhe ngjarjet përkatëse të ruhen në mënyrë konsistente.

Kur pranohet një matje përmes endpoint-it `POST /measurements`, dy veprime kryhen brenda të njëjtit transaksion të databazës:

1. Matja ruhet në tabelën `ingestion_measurements`.
2. Ngjarja përkatëse ruhet në tabelën `outbox_events`.

Nëse njëri prej veprimeve dështon, transaksioni anulohet përmes `ROLLBACK`, duke parandaluar ruajtjen e pjesshme të të dhënave.

Pas përfundimit të suksesshëm të transaksionit (`COMMIT`), Outbox Publisher lexon ngjarjet që kanë `published_at IS NULL` dhe i publikon në RabbitMQ.

Pas konfirmimit të publikimit nga RabbitMQ, fusha `published_at` përditësohet për të shënuar ngjarjen si të publikuar.

Publikimi kryhet gjithashtu periodikisht përmes një procesi që kontrollon ngjarjet e papublikuara çdo dy sekonda.

Në rast se publikimi në RabbitMQ dështon, ngjarja mbetet në Outbox dhe mund të provohet përsëri gjatë kontrollit të ardhshëm.

**Përparësitë e kësaj qasjeje:**

- Zvogëlon rrezikun e humbjes së ngjarjeve.
- Siguron konsistencë ndërmjet matjeve dhe ngjarjeve të krijuara.
- Mundëson ripublikimin e ngjarjeve të papublikuara.
- Mbështet modelin e komunikimit `at-least-once`.

Meqenëse një ngjarje mund të publikohet më shumë se një herë në raste të caktuara, Storage Service dhe Alert Service përdorin idempotencën për të parandaluar efektet e dyfishta.
## 9. Idempotenca e konsumuesve

Storage Service dhe Alert Service përdorin tabelën `processed_events` për të identifikuar dhe parandaluar përpunimin e dyfishtë të ngjarjeve.

Secila ngjarje identifikohet përmes fushës unike `event_id`.

Për çdo mesazh të pranuar nga RabbitMQ, konsumuesi kryen këto veprime:

1. Kontrollon nëse `event_id` ekziston në tabelën `processed_events`.
2. Nëse ekziston, ngjarja konsiderohet dublikatë dhe nuk përpunohet përsëri.
3. Nëse nuk ekziston, regjistron `event_id` dhe kryen veprimin përkatës brenda të njëjtit transaksion të databazës.
4. Nëse transaksioni përfundon me sukses (`COMMIT`), konsumuesi dërgon konfirmimin `ACK` te RabbitMQ.
5. Nëse ndodh gabim gjatë përpunimit, transaksioni anulohet (`ROLLBACK`) dhe mesazhi refuzohet me mundësi ri-dërgimi (`NACK`).

Shembull i logjikës SQL:

```sql
INSERT INTO processed_events (event_id, event_type)
VALUES ($1, $2)
ON CONFLICT (event_id) DO NOTHING
RETURNING event_id;
```

Nëse komanda nuk kthen asnjë rresht, kjo do të thotë se ngjarja është përpunuar më parë.

Në këtë rast, konsumuesi e injoron dublikatën dhe dërgon `ACK`, pa përsëritur veprimin.

**Rezultati:** Edhe nëse RabbitMQ dërgon të njëjtin mesazh më shumë se një herë, databaza garanton që ai të mos krijojë efekte të dyfishta.

### Verifikimi praktik

Për idempotencën u realizua një test integrues:

- E njëjta ngjarje u publikua dy herë në RabbitMQ me të njëjtin `event_id`.
- Storage Service regjistroi vetëm një matje.
- Alert Service krijoi vetëm dy alarme për atë ngjarje.
- Të dy shërbimet regjistruan vetëm një rresht përkatës në `processed_events`.

Testi përfundoi me sukses dhe konfirmoi funksionimin e idempotencës.
## 10. Testimi dhe verifikimi

Komunikimi ndërmjet mikroshërbimeve është verifikuar përmes testeve funksionale dhe integruese.

| Testi | Rezultati |
|---|---|
| Ruajtja e matjes dhe krijimi i Outbox event | Sukses |
| Publikimi i ngjarjes në RabbitMQ | Sukses |
| Përpunimi i ngjarjes nga Storage Service | Sukses |
| Përpunimi i ngjarjes nga Alert Service | Sukses |
| Publikimi i së njëjtës ngjarje dy herë | Sukses – pa efekte të dyfishta |
| Ndalimi i Storage Service dhe dërgimi i matjes | Sukses – mesazhi mbeti në radhën durable |
| Rikthimi i Storage Service | Sukses – mesazhi u përpunua pas rinisjes |
| Testimi i kontratës HTTP | Sukses – kontrata u verifikua |
| Testimi me kontratë të ndryshuar gabimisht | Sukses – testi dështoi siç pritej |

### Përfundim

Platforma përdor RabbitMQ për komunikim asinkron dhe HTTP për komunikim sinkron ndërmjet mikroshërbimeve.

Transactional Outbox siguron ruajtjen e ngjarjeve para publikimit, ndërsa mekanizmi i idempotencës parandalon efektet e dyfishta gjatë përpunimit të mesazheve.

Testet praktike konfirmuan funksionimin e komunikimit, ruajtjen e mesazheve gjatë ndërprerjes së konsumuesit dhe përpunimin korrekt pas rikthimit të shërbimit.