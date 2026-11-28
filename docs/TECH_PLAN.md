# isobar — Teknik Plan

Son güncelleme: 28 Kasım 2026. Bu belge hangi hazır kiti, SDK'yı ve programı neden seçtiğimizi, sistemin parçalarını ve her parçanın nasıl kurulacağını anlatır. İş sırası ve saatler için [ROADMAP.md](ROADMAP.md).

## 1. Ana karar: sıfırdan yazmıyoruz

| Ne | Kaynak | Ne alıyoruz | Lisans |
|---|---|---|---|
| **Proje iskeleti** | Solana Foundation resmi şablonu [`kit/nextjs-anchor`](https://github.com/solana-foundation/templates/tree/main/kit/nextjs-anchor) | Next.js 16 + React 19 + Tailwind v4, `@solana/kit`, wallet-standard cüzdan bağlantısı, cluster seçici, toast + explorer linkleri, hata çözümleme, Codama ile üretilen tip güvenli istemci, Anchor 1.1.2 workspace, LiteSVM Rust testleri | MIT |
| **Tahmin piyasası çekirdeği** | Solana Foundation [Bootcamp 2026 / 11-prediction-market](https://github.com/solana-foundation/solana-bootcamp-2026/tree/main/11-prediction-market) | `Market` + `UserPosition` PDA'ları, `create_market`, `place_bet`, `resolve_market`, `claim_winnings`, parimutuel ödeme formülü, LiteSVM testleri, piyasa kartı / pozisyon listesi UI bileşenleri | MIT |
| **x402 örneği** (opsiyonel) | Aynı bootcamp, `08-solana-x402-demo` + [solana.com x402 rehberi](https://solana.com/developers/docs/payments/agentic-payments/x402) | Ücretli API uç noktası ve ödeyen istemci | MIT |

Neden bu ikisi: ikisi de Solana Foundation'ın, ikisi de Anchor + Codama + Next.js, ve bootcamp programı bizim piyasa katmanımızın neredeyse aynısı (EVET/HAYIR havuzu, kazanan havuzun kaybedeni paylaşması). Bizim farkımız sadece **sonucun kim tarafından belirlendiği**: bootcamp'te piyasayı açan kişi elle çözüyor; bizde raportör quorum'u çözüyor. Geri kalan her şey yeniden kullanılıyor.

**Dikkat:** bootcamp programı Anchor 0.31 ve `@solana/client` + `@solana/react-hooks` kullanıyor. Şablon ise Anchor 1.1.2 ve doğrudan `@solana/kit` + wallet-standard. Programı şablonun içine taşıyıp Anchor 1.x'e yükseltiyoruz (solana-dev-skill içindeki `anchor/migrating-v0.32-to-v1.md` rehberiyle); UI bileşenlerini şablonun cüzdan katmanına uyarlıyoruz.

## 2. Sürümler (28 Kasım 2026'da kontrol edildi)

| Bileşen | Sürüm | Not |
|---|---|---|
| Anchor (`anchor-lang`, CLI) | **1.1.2** | Resmi kurulum sayfası ve şablon bunu sabitliyor. En yeni kararlı 1.2.2; 2.0 henüz RC, kullanmıyoruz. |
| Solana CLI (Agave) | stable | `release.anza.xyz/stable` |
| `@solana/kit` | 8.6.0 | Şablon `^6.3` ile geliyor; x402 paketleri Kit 8 istiyor. Gerekirse yükseltilecek. |
| `@solana/react`, `@solana/kit-plugin-*` | 8.6.0 / 0.23.0 | Solana'nın Next.js + Kit rehberindeki yeni sağlayıcı yapısı |
| Codama | 1.11.0 | IDL'den TypeScript istemcisi |
| LiteSVM (Rust) | şablonda 0.16.0 (en yeni 0.18.2) | Birim testleri |
| Surfpool | en yeni | Yerel entegrasyon ağı (`solana-test-validator` yerine) |
| Next.js / React | 16.4.3 / 19.2.3 | Şablondan |
| `ai` (Vercel AI SDK) | 7.x | Ajan; Node 22+ ve ESM gerektiriyor |
| `@x402/fetch`, `@x402/svm`, `@x402/next` | 2.32.0 | Opsiyonel x402 katmanı |
| `@privy-io/react-auth` | 3.52.1 | Opsiyonel gömülü cüzdan |
| Node | 22 (makinede v22.23.4 var) | |

## 3. Mimari

```
                ┌──────────────── Next.js (Vercel) ────────────────┐
  Trader ─────► │ /            landing (brand hero)               │
  (Phantom vb.) │ /markets     piyasa listesi, EVET/HAYIR al      │
                │ /markets/:id piyasa + quorum akışı              │
  İnsan ──────► │ /report      mobil raportör sayfası (foto+konum)│
  raportör      │ /vault       LP mevduatı, kredi durumu          │
                │ /network     istasyon haritası                  │
                │ /api/cron/stations  (Vercel Schedules, opsiyonel)│
                └───────────────┬─────────────────────────────────┘
                                │ Codama istemcisi (@solana/kit)
                                ▼
                 ┌─────── isobar Anchor programı (devnet) ───────┐
                 │ Reporter · Market · Position · Request ·     │
                 │ RewardPool · CreditVault · Loan              │
                 └───────────────────────────────────────────────┘
                     ▲                         ▲
   scripts/stations ─┘                         └─ scripts/agent
   6 sanal istasyon: Open-Meteo'dan            Claude + AI SDK 7: piyasa açar,
   sıcaklık okur, kapanışta rapor gönderir,    tahmine göre iki tarafa likidite
   resolve'ü tetikler (1'i bilerek hatalı)     koyar, doğrulama isteği açar
```

İndeksleyici yok: istemci `getProgramAccounts` + Codama decoder'ları ile hesapları okur. Ayrı backend yok: tüm durum zincirde.

**MVP'de para birimi SOL.** Bootcamp programı zaten SOL ile çalışıyor; USDC token hesapları ek iş demek. USDC ileride.

## 4. Anchor programı: `isobar`

Bootcamp'teki `Market`/`UserPosition` mantığı korunur; aşağıdakiler eklenir.

### Hesaplar

| Hesap | Seeds | Alanlar |
|---|---|---|
| `Config` | `["config"]` | admin, fee_bps (örn. 200 = %2), reporter_share_bps, min_stake, slash_bps, report_window_secs |
| `Reporter` | `["reporter", owner]` | owner, kind (`Sensor`/`Human`), cell (H3 res 7, u64), stake, accuracy (doğru/toplam), rewards_owed, loan: Option<Pubkey>, active |
| `Market` | `["market", creator, market_id]` | bootcamp alanları + kind (`Numeric{metric, threshold_milli, cmp}` / `Binary`), cell, close_ts, min_reports, status (`Open/Reporting/Resolved/Void`), reports: `[ReportEntry; 8]`, report_count |
| `ReportEntry` (Market içinde) | — | reporter, value (i64; sıcaklık için milli-°C, evet/hayır için 1/0), ts |
| `UserPosition` | `["position", market, user]` | bootcamp'ten aynen |
| `Request` | `["request", requester, request_id]` | requester, question, cell, bounty, k, deadline, answers `[(Pubkey, bool); 5]`, status |
| `RewardPool` | `["rewards"]` | piyasa ücretleri ve kesilen stake'ler burada birikir |
| `CreditVault` | `["vault"]` | total_deposits, outstanding, repaid |
| `Loan` | `["loan", reporter]` | principal, repaid, share_bps (örn. 5000 = kazancın yarısı) |

Raporları ayrı hesap yerine `Market` içinde sabit 8'lik dizide tutuyoruz: resolve tek hesapla medyanı hesaplar, `remaining_accounts` karmaşası yok.

### Instruction'lar

| Instruction | Kim çağırır | Ne yapar |
|---|---|---|
| `init_config` | admin | Ücret ve ceza parametreleri |
| `register_reporter(kind, cell)` + `stake(amount)` | raportör | Kayıt, min_stake'i karşılayınca `active` |
| `create_market` | herkes / ajan | Bootcamp + kind, cell, eşik, min_reports |
| `place_bet` | trader | Bootcamp'ten aynen |
| `submit_report(value)` | aktif raportör | Kapanıştan sonra `report_window` içinde; aynı hücre ve tür; aynı raportör bir kez |
| `resolve_market` | **herkes** (crank) | `report_count >= min_reports` ise: sayısalda medyan → eşikle karşılaştır; evet/hayırda çoğunluk. Medyandan toleranstan fazla sapanın stake'inin `slash_bps`'i RewardPool'a. Ücret (`fee_bps` × toplam havuz) RewardPool'a, doğru raportörlerin `rewards_owed`'una eşit pay. Pencere dolup yeterli rapor yoksa `Void`. |
| `claim_winnings` | trader | Bootcamp formülü; `Void` ise iki taraf da yatırdığını geri alır; ücret düşülür |
| `create_request(question, cell, bounty, k)` | ajan | Bounty Request PDA'ya kilitlenir |
| `answer_request(yes)` | insan raportör | Cevap kaydı |
| `finalize_request` | herkes | k cevap toplanınca çoğunluk; bounty çoğunluğa bölünür |
| `deposit_lp(amount)` | LP | SOL kasaya |
| `open_loan(amount)` | raportör | Kasadan **doğrudan stake'ine** kredi (cüzdana değil) |
| `claim_rewards` | raportör | `rewards_owed` öder; Loan varsa `share_bps` kadarı önce kasaya, borç bitene kadar |

Bilinen sınırlar (README'de dürüstçe yazılacak): raportör kendi çözdüğü piyasada işlem yapabilir; sybil direnci yok; kredi faizsiz ve temerrüt yönetimi basit; LP çekimi sonraya.

### Güvenlik kontrol listesi (solana.com Anchor sayfasından)
- `overflow-checks = true` workspace'te kalsın; tüm aritmetik `checked_*`.
- Her ilişkiye kısıt: `has_one`, `seeds`, `constraint`. `UncheckedAccount` kullanırsak `/// CHECK:` notu.
- `init_if_needed` (UserPosition) durumu kontrol edilsin.
- Lamport çıkışlarında rent-exempt minimumun altına inilmesin.

## 5. Zincir dışı parçalar

### 5.1 Web uygulaması (şablondan)
- Şablonun cüzdan katmanı (wallet-standard) + Codama istemcisi aynen.
- Bootcamp'in `market-card`, `markets-list`, `create-market-form`, `position-card` bileşenleri şablonun `useWallet()` / `send-transaction` yapısına uyarlanır.
- Tasarım: `brand/` içindeki brand kit (Geist Pixel, renk tokenları, hero animasyonu). Fontlar `brand/fonts/`, logo `brand/logos/`.
- Hücre kimlikleri: `h3-js` (res 7).

### 5.2 İstasyon simülatörü — `scripts/stations`
- Node + `@solana/kit` + Codama istemcisi, `tsx` ile çalışır.
- 6 istasyon, 6 devnet keypair (`.keys/` altında, git'e girmez). Her biri gerçek bir koordinat.
- Veri: [Open-Meteo](https://open-meteo.com) current weather API (anahtar gerektirmiyor), her istasyona ±0.3°C gürültü. **Bir istasyon bilerek 4°C sapar** (demoda ceza kesimini göstermek için).
- Döngü: kapanan piyasaları bul → rapor gönder → `min_reports` dolunca `resolve_market` çağır.
- Çalıştırma: demoda yerelde `npm run stations`. Opsiyonel: Vercel Schedules ile `/api/cron/stations` dakikada bir.

### 5.3 Ajan — `scripts/agent`
- Vercel AI SDK 7 (`ai`) + Claude, araç çağırma (tool calling).
- Araçlar: `getForecast(city)` (Open-Meteo), `createMarket`, `seedLiquidity` (tahmin olasılığına göre iki tarafa SOL), `createRequest`.
- Kendi devnet keypair'i; **kod içinde harcama limiti** (tek işlem ve günlük toplam). Ajan sadece piyasa açar ve likidite koyar; insan kullanıcılar adına işlem yapmaz.
- Opsiyonel: x402 — isobar'ın çözülmüş okumalarını sunan `/api/readings` uç noktası `@x402/next` ile ücretli; ajan `@x402/fetch` ile öder. Devnet facilitator: `https://x402.org/facilitator`.

### 5.4 Cüzdanlar
| Kullanıcı | MVP | Sonra |
|---|---|---|
| Trader | Wallet-standard (Phantom, Solflare, Backpack) — şablondan | — |
| İnsan raportör | Aynı (mobil Phantom tarayıcısı) | Privy gömülü Solana cüzdanı (`@privy-io/react-auth` + `/solana`) |
| Ajan | Yerel keypair + kod içi limit | Privy server wallet + policy (işlem başı / zaman pencereli limit) |
| İstasyonlar | Yerel keypair'ler | — |

**Phantom Connect gömülü (Google/Apple) cüzdanı şu an kullanılamıyor:** Phantom Portal yeni uygulama kabul etmiyor. Sadece eklenti (injected) bağlantı çalışıyor, o da wallet-standard ile zaten geliyor.

## 6. Test ve doğrulama
- **Birim:** LiteSVM (Rust), şablonun `cargo test` düzeni. Bootcamp'in testleri taşınır, quorum / medyan / ceza / void / kredi geri ödeme testleri eklenir.
- **Entegrasyon:** Surfpool yerel ağında uçtan uca: piyasa aç → bahis → 6 rapor → resolve → claim → claim_rewards.
- **Devnet provası:** en az bir tam döngü devnet'te, explorer linkleriyle.

## 7. Kurulum (sırayla)

```bash
# 1. Araç zinciri: Rust, Solana CLI, Anchor, Surfpool, Node, Yarn (resmi tek satır)
curl --proto '=https' --tlsv1.2 -sSfL https://solana-install.solana.workers.dev | bash
# Anchor'ı şablonla aynı sürüme sabitle
avm install 1.1.2 && avm use 1.1.2

# 2. Kod ajanları için Solana skill'i ve MCP (Claude Code + Codex)
npx skills add https://github.com/solana-foundation/solana-dev-skill -y
npx add-mcp https://mcp.solana.com/mcp -n solana-mcp -g -y

# 3. İskelet
npx -y create-solana-dapp@latest isobar -t solana-foundation/templates/kit/nextjs-anchor

# 4. Devnet
solana config set --url devnet
solana-keygen new          # yoksa
solana airdrop 2           # ya da https://faucet.solana.com
```

RPC: herkese açık devnet RPC hız sınırlı. Colosseum kaynaklarında Helius, Triton, Quicknode, RPC Fast ve FluxRPC listeli; Helius ücretsiz katmanı devnet için yeterli.

## 8. İncelenen kaynaklar ve karar

| Kaynak | Karar | Neden |
|---|---|---|
| solana.com/developers (docs) | **Kullanılıyor** | Kurulum, Anchor güvenlik notları, Next.js + Kit, x402, Attestations |
| Solana Dev Skill (solana-foundation) | **Kullanılıyor** | Kod ajanlarına güncel Kit/Anchor/test bilgisi; Claude Code ve Codex'e kurulur |
| Solana MCP (mcp.solana.com) | **Kullanılıyor** | Ajanların dokümantasyonu sorgulaması |
| Solana Developer Templates | **Kullanılıyor** | `kit/nextjs-anchor` iskelet |
| create-solana-dapp | **Kullanılıyor** | Şablonu indirmek için |
| Solana Developer Bootcamp 2026 | **Kullanılıyor** | Tahmin piyasası programı ve UI |
| Solana Web3.js | Hayır | Kit ile değiştirildi; şablon Kit kullanıyor |
| Solana Playground | Hayır | Tarayıcı içi; çok dosyalı Anchor + Next.js projesine uygun değil |
| Phantom Connect | Kısmen | Eklenti bağlantısı wallet-standard ile geliyor; gömülü cüzdan Portal kapalı olduğu için yok |
| Privy | Sonra | Raportörlere seed'siz giriş ve ajan için policy'li cüzdan; MVP'de gerekmiyor |
| Swig | Hayır | Barındırılan servis + API anahtarı + Swig destekli facilitator bağımlılığı; 48 saatte risk |
| x402 on Solana | Opsiyonel | Ücretli okuma API'si; devnet facilitator var |
| pay.sh | Opsiyonel | Ajanın x402 ödemesini terminalden göstermek için; npm sürümü eski (0.26), `brew install pay` gerekiyor |
| Solana Agent Kit / Eliza / GOAT | Hayır | Bizim programımız özel; ajan araçlarını Codama istemcisiyle doğrudan yazmak daha az iş |
| Solana Attestations (SAS) | Sonra | Raportör kimliği / itibar için doğal uzantı |
| Swig, Kora, Mosaic, DvP, Token-2022 | Hayır | Kapsam dışı |
| Awesome Solana AI | Okundu | pnp-markets, switchboard, pyth skill'leri incelendi; quorum tabanlı insan/sensör raporlamasını kapsamıyorlar |
| SendAI Skills / solana.new | Hayır | `curl \| bash` ile 100+ skill kuruyor; resmi skill yeterli |
| Colosseum Copilot | **Kullanıldı** | Fikir ve kategori araştırması |
| Superteam developer stack, NoahAI checklist | Okunamadı | Siteler otomatik okumaya izin vermedi (403/429); tarayıcıdan bakılabilir |
| Firecrawl, ElevenLabs, Pollar, Byte, Supabase | Hayır | Sponsor track'leri hedeflemiyoruz; Solana ana track'ine odak |

Kaynak sayfalar: [Install](https://solana.com/developers/docs/intro/installation/dependencies) · [Anchor](https://solana.com/developers/docs/programs/anchor) · [Next.js + Kit](https://solana.com/developers/docs/frontend/nextjs-solana) · [x402](https://solana.com/developers/docs/payments/agentic-payments/x402) · [Pay.sh](https://solana.com/developers/docs/payments/pay-sh) · [Agent setup](https://solana.com/developers/docs/intro/agent-setup) · [Templates repo](https://github.com/solana-foundation/templates) · [Bootcamp 2026](https://github.com/solana-foundation/solana-bootcamp-2026) · [Solana Dev Skill](https://github.com/solana-foundation/solana-dev-skill)

## 9. Makineye özgü kurulum notları (Faz 0'da karşılaşıldı)

- **Anchor CLI derlemesi:** macOS'taki Xcode Command Line Tools bağlayıcısı (LLVM 17), Rust 1.96'nın LTO bitcode'unu okuyamıyor. Anchor'ı LTO kapalı kur:
  `CARGO_PROFILE_RELEASE_LTO=false cargo install --git https://github.com/solana-foundation/anchor --tag v1.1.2 anchor-cli --locked`
- **`anchor build` kullanılmıyor:** Anchor 1.1.2 platform-tools v1.52'ye sabitli, Solana CLI 4.x ise SBPFv3 hedefliyor; ikisi uyumsuz. Program `cargo build-sbf` (platform-tools v1.57) ile, IDL `anchor idl build` ile üretiliyor. `npm run anchor-build` bunu yapıyor.
- **PATH:** `~/.cargo/bin` Solana'nın `active_release/bin` dizininden önce gelmeli.
- **Devnet airdrop** sık sık hız sınırına takılıyor; https://faucet.solana.com kullan.
- **Deploy:** halka açık devnet RPC'si ve Helius ücretsiz katmanı `solana program deploy` yazmalarını yarıda kesiyor. Kalıcı bir buffer keypair'iyle yaz, sonra buffer'dan deploy et (tekrar denemeler sadece eksik parçaları yazar):
  `solana program write-buffer anchor/target/deploy/isobar.so --buffer .keys/isobar-buffer.json -u $SOLANA_RPC_URL --use-rpc`
  `solana program deploy --buffer .keys/isobar-buffer.json --program-id anchor/target/deploy/isobar-keypair.json -u $SOLANA_RPC_URL`
