# isobar — 48 Saatlik Roadmap

Teknik ayrıntılar: [TECH_PLAN.md](TECH_PLAN.md). Saatler başlangıçtan itibaren sayılır (S0 = başlangıç).

**Altın kural:** piyasa katmanı her zaman çalışır durumda kalır. Her faz sonunda devnet'te gösterilebilir bir şey olmalı. Bir şey tıkanırsa "Kes" sütunundaki adım atlanır, sonraki faza geçilir.

## Roller

Takım kaç kişi olursa olsun üç iş akışı var. Tek kişiyseniz sırayla, üç kişiyseniz paralel.

| Akış | Sahibi | Kapsam |
|---|---|---|
| **P — Program** | Rust | Anchor programı, LiteSVM testleri, devnet deploy |
| **W — Web** | Frontend | Next.js sayfaları, brand uygulaması, cüzdan akışları |
| **S — Scriptler** | TypeScript | İstasyon simülatörü, ajan, demo verisi, README, video |

## Faz 0 — Kurulum (S0–S2)

| # | İş | Akış | Bitti sayılır |
|---|---|---|---|
| 0.1 | Araç zinciri: Solana CLI, Anchor 1.1.2, Surfpool | hepsi | `solana --version`, `anchor --version` çalışıyor |
| 0.2 | Solana Dev Skill + Solana MCP (Claude Code ve Codex) | hepsi | `npx skills list` içinde `solana-dev` |
| 0.3 | `create-solana-dapp` ile `kit/nextjs-anchor` iskeleti, git repo | W | `npm run setup && npm run dev` vault örneği çalışıyor |
| 0.4 | Devnet keypair'leri (deployer, 6 istasyon, ajan, 2 test trader), airdrop | S | Bakiye > 2 SOL |
| 0.5 | Şablondaki vault programını devnet'e deploy (boru hattını kanıtla) | P | Explorer'da program adresi |

## Faz 1 — Piyasa çekirdeği (S2–S10) · *zorunlu*

| # | İş | Akış | Kes |
|---|---|---|---|
| 1.1 | Bootcamp `prediction_market` programını şablona taşı, Anchor 1.1.2'ye yükselt, `isobar` olarak yeniden adlandır | P | — |
| 1.2 | Bootcamp LiteSVM testlerini çalıştır ve geçir | P | — |
| 1.3 | `Config`, `Reporter` (+ `register_reporter`, `stake`) | P | — |
| 1.4 | `Market`'e kind / cell / eşik / min_reports / reports dizisi; `submit_report` | P | — |
| 1.5 | `resolve_market`: medyan, eşik karşılaştırması, çoğunluk, void | P | — |
| 1.6 | Ceza (slash) + ücretin RewardPool'a, doğru raportörlere `rewards_owed` | P | Ceza sabit yüzde |
| 1.7 | `claim_winnings`'e ücret kesintisi ve void iadesi | P | — |
| 1.8 | Testler: 6 rapor → doğru sonuç; sapan raportör cezalı; az rapor → void | P | — |
| 1.9 | Codama istemcisini üret, devnet'e deploy | P | — |
| 1.10 | Bootcamp UI bileşenlerini şablon cüzdan katmanına taşı: piyasa listesi, piyasa kartı, EVET/HAYIR al, pozisyonlar | W | Brand sonra |
| 1.11 | İstasyon simülatörü v1: Open-Meteo → rapor → resolve | S | Sabit sıcaklık listesi |

**Faz 1 çıkışı:** devnet'te bir sıcaklık piyasası açılıyor, iki cüzdan bahis yapıyor, 6 istasyon raporluyor (biri hatalı), resolve medyanla çözüyor, hatalının stake'i kesiliyor, kazanan claim ediyor.

## Faz 2 — İnsan raportörler ve ajan (S10–S22)

| # | İş | Akış | Kes |
|---|---|---|---|
| 2.1 | `Request`: `create_request`, `answer_request`, `finalize_request` + testler | P | Ceza yok, sadece bounty dağıtımı |
| 2.2 | `/report` mobil sayfa: açık istekler, kamera ile foto, konum, EVET/HAYIR, foto hash'i memo/alanda | W | Foto yerine sadece konum |
| 2.3 | Evet/hayır tipi piyasa (insan raportörlerle çözülen) | P | Sadece Request |
| 2.4 | Ajan: AI SDK 7 + Claude; `getForecast`, `createMarket`, `seedLiquidity`, `createRequest`; kod içi harcama limiti | S | Ajan yerine script |
| 2.5 | `/markets/:id` sayfası: canlı quorum akışı (hangi istasyon ne okudu, medyan, ceza) | W | — |

**Faz 2 çıkışı:** ajan "Londra 14:00'te 15°C üstü" piyasasını açıp likidite koyuyor; ajan "bu kafe açık mı" isteği açıyor, iki telefon cevaplıyor, bounty dağılıyor.

## Faz 3 — Sermaye katmanı (S22–S30)

| # | İş | Akış | Kes |
|---|---|---|---|
| 3.1 | `CreditVault`, `deposit_lp`, `open_loan` (kasadan doğrudan stake'e) | P | — |
| 3.2 | `claim_rewards`: `share_bps` kadarını borç bitene kadar kasaya | P | — |
| 3.3 | Testler: kredi → rapor → ödül → otomatik geri ödeme | P | — |
| 3.4 | `/vault` sayfası: LP mevduatı, açık krediler, geri ödeme çubuğu | W | Tek ekran, salt okunur |

**Faz 3 çıkışı:** yeni bir istasyon kasadan stake kredisi alıyor, ilk ödülünün yarısı otomatik kasaya gidiyor.

## Faz 4 — Ürünleştirme (S30–S40)

| # | İş | Akış | Kes |
|---|---|---|---|
| 4.1 | Landing: brand kit hero animasyonu, kopya, CTA'lar | W | Statik hero |
| 4.2 | Tüm sayfalara brand: Geist Pixel, renkler, ince çizgili paneller | W | — |
| 4.3 | `/network`: istasyon haritası / listesi, doğruluk ve kazanç | W | Liste |
| 4.4 | Hata ve boş durumları, explorer linkleri, mobil kontrol | W | — |
| 4.5 | Vercel deploy (canlı demo linki), RPC olarak Helius devnet | W | — |
| 4.6 | Uçtan uca devnet provası, demo verisini hazırla | S | — |
| 4.7 | Opsiyonel: x402 ile ücretli `/api/readings` + ajan ödemesi | S | Atla |

## Faz 5 — Teslim (S40–S48)

| # | İş | Akış |
|---|---|---|
| 5.1 | README: ne, neden, mimari şeması, **devnet program adresi**, kurulum adımları, bilinen sınırlar | S |
| 5.2 | Demo videosu ≤ 2 dk (senaryo aşağıda) | S |
| 5.3 | Repo public, lisans, `.keys/` ve `.env` git dışında | hepsi |
| 5.4 | Dev3pack "Submit project" formu: isim, açıklama, repo, canlı demo, video | hepsi |
| 5.5 | Son 2 saat: yeni özellik yok, sadece düzeltme | hepsi |

## Demo senaryosu (2 dk)

| Zaman | Ekranda |
|---|---|
| 0:00 | Sorun: hava piyasaları büyüyor ama sadece resmi istasyonu olan şehirlerde; DePIN verisinin alıcısı yok |
| 0:20 | Ajan Londra sıcaklık piyasasını açıyor ve likidite koyuyor; kullanıcı EVET alıyor |
| 0:50 | Kapanışta 6 istasyon raporluyor, biri hatalı; medyanla çözülüyor, hatalının stake'i kesiliyor |
| 1:15 | Ajan "kafe açık mı" soruyor; iki telefon fotoğrafla cevaplıyor, bounty dağılıyor |
| 1:35 | Yeni istasyon kasadan kredi alıyor; ilk ödülünden kesinti kasaya gidiyor |
| 1:50 | Döngü şeması + devnet program adresi |

## Teslim kontrol listesi (Solana Best App Overall)

- [ ] Proje adı ve kısa açıklama
- [ ] Rust ile yazılmış özgün Solana programı, devnet'te
- [ ] Program adresi README'de
- [ ] Public GitHub repo, README + kurulum adımları
- [ ] Demo videosu (< 3 dk; hedef 2 dk)
- [ ] Canlı demo linki
- [ ] Bonus: Solana kütüphanelerinin yoğun kullanımı (Kit, Codama, Anchor, LiteSVM, Surfpool)

## Riskler

| Risk | Etki | Önlem |
|---|---|---|
| Anchor 0.31 → 1.x taşıma beklenenden uzun sürer | Faz 1 gecikir | Skill'deki taşıma rehberi; olmazsa şablonun vault programından başlayıp bootcamp mantığını elle kopyala |
| Devnet RPC hız sınırı | Simülatör ve UI takılır | Helius devnet anahtarı |
| Devnet airdrop kısıtı | Test cüzdanları boş kalır | faucet.solana.com, SOL'u önceden dağıt |
| Kapsam şişmesi | Hiçbir şey bitmez | "Kes" sütunu; Faz 1 bitmeden Faz 2'ye geçilmez |
| Ajan beklenmedik işlem yapar | Demo bozulur | Kod içi harcama limiti, ajanın sadece kendi cüzdanı |
