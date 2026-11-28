# isobar — 2 dakikalık demo videosu

Hedef: **≤ 2:00** (Solana track < 3 dk istiyor). Ekran kaydı + seslendirme. İngilizce konuşma metni aşağıda; Türkçe notlar sahne yönergesi.

## Kayıttan 10 dakika önce

```bash
npx tsx --env-file=.env.local scripts/demo-setup.ts 4      # piyasa 4 dk sonra kapanır + istek açılır
```

Çıktıdaki market ve request adreslerini not et. Tarayıcıda dört sekme aç:

1. https://isobar-five.vercel.app
2. https://isobar-five.vercel.app/markets
3. https://isobar-five.vercel.app/report
4. https://isobar-five.vercel.app/vault

Terminal: büyük font, koyu tema, iki bölme (istasyonlar / insanlar).

## Senaryo

| Zaman | Ekran | Söylenen (EN) |
|---|---|---|
| 0:00–0:15 | Landing, hero animasyonu | "Weather markets are one of the fastest-growing kinds of prediction market. But they only exist where an official weather station can settle them. And sensor networks collect data that nobody buys. isobar connects the two." |
| 0:15–0:30 | /markets, açık London piyasası, geri sayım | "This is a live market on Solana devnet: will London read above this temperature at close. Traders buy YES or NO with SOL into parimutuel pools." |
| 0:30–0:55 | Terminal: `scripts/stations.ts` çalışır, 7 istasyon raporlar; sonra /markets → Settled sekmesi, quorum listesi | "At close, seven staked sensor stations report their reading. The program settles on the median. Catford is miscalibrated: it reads four degrees low, lands outside the tolerance, and loses ten percent of its stake. The two percent fee and the slashed stake go to the stations that were right." |
| 0:55–1:20 | /report: açık istek; terminal `humans.ts answer … yes,yes,no` + `settle`; sayfada "YES · 3/3" | "Not everything has a sensor. An agent can pay people to check the physical world: is this shopping centre open right now? Three people in that cell answer with a photo; only the hash of the evidence goes on-chain. The majority splits the bounty." |
| 1:20–1:45 | /vault: kasa, açık kredi çubuğu; terminal `vault.ts claim station-7`; çubuk ilerler | "New stations don't need capital. LPs fund a vault, and Greenwich joined with a stake it borrowed. When it claims its rewards, the program sends half to the vault until the loan is repaid. It can't skip it: the loan account is a required input." |
| 1:45–2:00 | /network tablosu, sonra README'deki program adresi | "Markets, a quorum of reporters, and credit, in one Anchor program on devnet. More markets mean more fees, safer loans and more reporters. That's isobar." |

## Çekim ipuçları

- Piyasanın kapanışını beklerken kaydı durdur; geri sayım kısmını kesip birleştir.
- Explorer linklerinden birini (resolve işlemi) 2–3 saniye göster: jüri gerçek zincir işlemini görmek ister.
- Videoda Helius anahtarı veya `.env.local` görünmesin.
