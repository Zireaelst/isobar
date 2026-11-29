//! LiteSVM tests for the isobar program. Build first: `cargo build-sbf` (from `anchor/`).

use crate::state::*;
use crate::{accounts, instruction, ID as PROGRAM_ID};
use anchor_lang::{system_program, AccountDeserialize, InstructionData, ToAccountMetas};
use litesvm::LiteSVM;
use solana_sdk::{
    clock::Clock,
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::Keypair,
    signer::Signer,
    transaction::Transaction,
};

const SOL: u64 = 1_000_000_000;
const CELL: u64 = 0x0872_8308_3fff_ffff;
const START: i64 = 1_800_000_000;
const WINDOW: i64 = 600;
const FEE_BPS: u16 = 200; // 2%
const SLASH_BPS: u16 = 1_000; // 10%
const MIN_STAKE: u64 = SOL / 10;
const TOLERANCE: i64 = 1_500; // 1.5 °C

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"config"], &PROGRAM_ID).0
}
fn pool_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"rewards"], &PROGRAM_ID).0
}
fn reporter_pda(owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"reporter", owner.as_ref()], &PROGRAM_ID).0
}
fn market_pda(creator: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(&[b"market", creator.as_ref(), &id.to_le_bytes()], &PROGRAM_ID).0
}
fn vault_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"vault"], &PROGRAM_ID).0
}
fn loan_pda(reporter: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"loan", reporter.as_ref()], &PROGRAM_ID).0
}
fn lp_pda(owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"lp", owner.as_ref()], &PROGRAM_ID).0
}
fn position_pda(market: &Pubkey, user: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"position", market.as_ref(), user.as_ref()], &PROGRAM_ID).0
}

struct Env {
    svm: LiteSVM,
    admin: Keypair,
}

impl Env {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(PROGRAM_ID, include_bytes!("../../../target/deploy/isobar.so"))
            .unwrap();
        let admin = Keypair::new();
        svm.airdrop(&admin.pubkey(), 100 * SOL).unwrap();
        let mut env = Env { svm, admin };
        env.set_time(START);
        let admin_key = env.admin.pubkey();
        env.send(
            ix(
                accounts::InitConfig {
                    admin: admin_key,
                    config: config_pda(),
                    reward_pool: pool_pda(),
                    system_program: system_program::ID,
                },
                instruction::InitConfig {
                    fee_bps: FEE_BPS,
                    slash_bps: SLASH_BPS,
                    min_stake: MIN_STAKE,
                    report_window: WINDOW,
                    tolerance_milli: TOLERANCE,
                },
            ),
            &[],
            None,
        )
        .unwrap();
        env.send(
            ix(
                accounts::InitVault {
                    admin: admin_key,
                    config: config_pda(),
                    vault: vault_pda(),
                    system_program: system_program::ID,
                },
                instruction::InitVault {},
            ),
            &[],
            None,
        )
        .unwrap();
        env
    }

    fn set_time(&mut self, ts: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = ts;
        self.svm.set_sysvar(&clock);
    }

    fn funded(&mut self, sol: u64) -> Keypair {
        let k = Keypair::new();
        self.svm.airdrop(&k.pubkey(), sol * SOL).unwrap();
        k
    }

    /// Sends one instruction. `signer` = extra signer that also pays; defaults to admin.
    fn send(&mut self, ix: Instruction, extra: &[&Keypair], payer: Option<&Keypair>) -> Result<(), String> {
        let payer = payer.unwrap_or(&self.admin);
        let mut signers: Vec<&Keypair> = vec![payer];
        signers.extend_from_slice(extra);
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(&[ix], Some(&payer.pubkey()), &signers, self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
    }

    fn read<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let acc = self.svm.get_account(key).expect("account exists");
        T::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    fn lamports(&self, key: &Pubkey) -> u64 {
        self.svm.get_account(key).map(|a| a.lamports).unwrap_or(0)
    }

    fn register(&mut self, kind: u8, stake: u64) -> Keypair {
        let owner = self.funded(5);
        let res = self.send(
            ix(
                accounts::RegisterReporter {
                    owner: owner.pubkey(),
                    config: config_pda(),
                    reporter: reporter_pda(&owner.pubkey()),
                    system_program: system_program::ID,
                },
                instruction::RegisterReporter { kind, cell: CELL, stake },
            ),
            &[],
            Some(&owner),
        );
        res.unwrap();
        owner
    }

    fn create_market(&mut self, creator: &Keypair, id: u64, kind: u8, threshold: i64, min_reports: u8) -> Pubkey {
        self.create_market_tol(creator, id, kind, threshold, min_reports, 0)
    }

    fn create_market_tol(&mut self, creator: &Keypair, id: u64, kind: u8, threshold: i64, min_reports: u8, tolerance_milli: i64) -> Pubkey {
        let market = market_pda(&creator.pubkey(), id);
        self.send(
            ix(
                accounts::CreateMarket { creator: creator.pubkey(), market, system_program: system_program::ID },
                instruction::CreateMarket {
                    market_id: id,
                    question: "Will London read above 15.0 C at 14:00?".to_string(),
                    kind,
                    cell: CELL,
                    threshold,
                    cmp_gt: true,
                    close_ts: START + 3_600,
                    min_reports,
                    tolerance_milli,
                },
            ),
            &[],
            Some(creator),
        )
        .unwrap();
        market
    }

    fn bet(&mut self, user: &Keypair, market: Pubkey, amount: u64, yes: bool) -> Result<(), String> {
        self.send(
            ix(
                accounts::PlaceBet {
                    user: user.pubkey(),
                    market,
                    user_position: position_pda(&market, &user.pubkey()),
                    system_program: system_program::ID,
                },
                instruction::PlaceBet { amount, bet_yes: yes },
            ),
            &[],
            Some(user),
        )
    }

    fn report(&mut self, owner: &Keypair, market: Pubkey, value: i64) -> Result<(), String> {
        self.send(
            ix(
                accounts::SubmitReport {
                    owner: owner.pubkey(),
                    config: config_pda(),
                    reporter: reporter_pda(&owner.pubkey()),
                    market,
                },
                instruction::SubmitReport { value },
            ),
            &[],
            Some(owner),
        )
    }

    fn resolve(&mut self, market: Pubkey, reporters: &[Pubkey]) -> Result<(), String> {
        let mut ix = ix(
            accounts::ResolveMarket {
                cranker: self.admin.pubkey(),
                config: config_pda(),
                reward_pool: pool_pda(),
                market,
            },
            instruction::ResolveMarket {},
        );
        ix.accounts.extend(reporters.iter().map(|k| AccountMeta::new(reporter_pda(k), false)));
        self.send(ix, &[], None)
    }

    fn claim(&mut self, user: &Keypair, market: Pubkey) -> Result<(), String> {
        self.send(
            ix(
                accounts::ClaimWinnings { user: user.pubkey(), market, user_position: position_pda(&market, &user.pubkey()) },
                instruction::ClaimWinnings {},
            ),
            &[],
            Some(user),
        )
    }

    fn claim_rewards(&mut self, owner: &Keypair) -> Result<(), String> {
        self.send(
            ix(
                accounts::ClaimRewards {
                    owner: owner.pubkey(),
                    reporter: reporter_pda(&owner.pubkey()),
                    reward_pool: pool_pda(),
                    loan: loan_pda(&reporter_pda(&owner.pubkey())),
                    vault: vault_pda(),
                },
                instruction::ClaimRewards {},
            ),
            &[],
            Some(owner),
        )
    }
}

fn ix(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction { program_id: PROGRAM_ID, accounts: accounts.to_account_metas(None), data: data.data() }
}

#[test]
fn median_handles_odd_and_even() {
    assert_eq!(crate::median(&[3, 1, 2]), 2);
    assert_eq!(crate::median(&[15_400, 15_200, 15_600, 11_000, 15_300, 15_100]), 15_250);
}

#[test]
fn numeric_market_settles_on_median_and_slashes_outlier() {
    let mut env = Env::new();
    let stations: Vec<Keypair> = (0..6).map(|_| env.register(REPORTER_SENSOR, MIN_STAKE)).collect();
    let creator = env.funded(5);
    let market = env.create_market(&creator, 1, KIND_NUMERIC, 15_000, 5);

    let alice = env.funded(10);
    let bob = env.funded(10);
    env.bet(&alice, market, 2 * SOL, true).unwrap();
    env.bet(&bob, market, SOL, false).unwrap();

    // Reporting before close is rejected.
    assert!(env.report(&stations[0], market, 15_400).is_err());

    env.set_time(START + 3_600);
    assert!(env.bet(&alice, market, SOL, true).is_err(), "betting closed");
    let readings = [15_400, 15_200, 15_600, 11_000, 15_300, 15_100];
    for (s, v) in stations.iter().zip(readings) {
        env.report(s, market, v).unwrap();
    }
    assert!(env.report(&stations[0], market, 15_400).is_err(), "duplicate report");

    let keys: Vec<Pubkey> = stations.iter().map(|k| k.pubkey()).collect();
    // Wrong order of reporter accounts is rejected.
    let mut shuffled = keys.clone();
    shuffled.swap(0, 1);
    assert!(env.resolve(market, &shuffled).is_err());
    env.resolve(market, &keys).unwrap();

    let m: Market = env.read(&market);
    assert_eq!(m.status, STATUS_RESOLVED);
    assert_eq!(m.outcome, Some(true));
    assert_eq!(m.resolved_value, 15_250);
    let total = 3 * SOL;
    let fee = total * FEE_BPS as u64 / 10_000;
    assert_eq!(m.fee, fee);

    // Station 4 (11.0 °C) was slashed 10%; the others share fee + slash.
    let outlier: Reporter = env.read(&reporter_pda(&keys[3]));
    let slash = MIN_STAKE * SLASH_BPS as u64 / 10_000;
    assert_eq!(outlier.stake, MIN_STAKE - slash);
    assert_eq!(outlier.correct, 0);
    assert_eq!(outlier.rewards_owed, 0);
    let good: Reporter = env.read(&reporter_pda(&keys[0]));
    assert_eq!(good.correct, 1);
    assert_eq!(good.rewards_owed, (fee + slash) / 5);

    // Alice (only YES bettor) takes the whole pool minus the fee; Bob gets nothing.
    let before = env.lamports(&alice.pubkey());
    env.claim(&alice, market).unwrap();
    assert!(env.lamports(&alice.pubkey()) > before + total - fee - SOL / 100);
    assert!(env.claim(&alice, market).is_err(), "double claim");
    assert!(env.claim(&bob, market).is_err(), "loser has nothing to claim");

    // Accurate station claims its reward.
    let before = env.lamports(&keys[0]);
    env.claim_rewards(&stations[0]).unwrap();
    assert!(env.lamports(&keys[0]) > before);
    assert!(env.claim_rewards(&stations[3]).is_err(), "slashed station earned nothing");
}

#[test]
fn market_tolerance_overrides_config() {
    // Eight real stations across a cell: a few degrees of honest spread plus one broken sensor.
    let mut env = Env::new();
    let stations: Vec<Keypair> = (0..8).map(|_| env.register(REPORTER_SENSOR, MIN_STAKE)).collect();
    let creator = env.funded(5);
    let wide = env.create_market_tol(&creator, 21, KIND_NUMERIC, 10_000, 5, 3_000);
    let default = env.create_market(&creator, 22, KIND_NUMERIC, 10_000, 5);
    assert_eq!(env.read::<Market>(&wide).tolerance_milli, 3_000);
    assert_eq!(env.read::<Market>(&default).tolerance_milli, 0, "0 = config default");

    env.set_time(START + 3_600);
    let readings = [9_900, 7_600, 12_100, 9_800, 16_800, 10_000, 8_400, 11_200]; // median 9_950
    for market in [wide, default] {
        for (s, v) in stations.iter().zip(readings) {
            env.report(s, market, v).unwrap();
        }
    }
    let keys: Vec<Pubkey> = stations.iter().map(|k| k.pubkey()).collect();
    env.resolve(wide, &keys).unwrap();
    // ±3.0 °C: only the 16.8 °C sensor is off.
    let correct: Vec<u32> = keys.iter().map(|k| env.read::<Reporter>(&reporter_pda(k)).correct).collect();
    assert_eq!(correct, vec![1, 1, 1, 1, 0, 1, 1, 1]);

    env.resolve(default, &keys).unwrap();
    // ±1.5 °C from the config: 7.6, 12.1 and 16.8 are off as well.
    let correct: Vec<u32> = keys.iter().map(|k| env.read::<Reporter>(&reporter_pda(k)).correct).collect();
    assert_eq!(correct, vec![2, 1, 1, 2, 0, 2, 1, 2]);
}

#[test]
fn market_voids_without_quorum_and_refunds() {
    let mut env = Env::new();
    let stations: Vec<Keypair> = (0..2).map(|_| env.register(REPORTER_SENSOR, MIN_STAKE)).collect();
    let creator = env.funded(5);
    let market = env.create_market(&creator, 7, KIND_NUMERIC, 15_000, 5);
    let alice = env.funded(10);
    env.bet(&alice, market, SOL, true).unwrap();

    env.set_time(START + 3_600);
    for s in &stations {
        env.report(s, market, 16_000).unwrap();
    }
    let keys: Vec<Pubkey> = stations.iter().map(|k| k.pubkey()).collect();
    assert!(env.resolve(market, &keys).is_err(), "too early: window still open");

    env.set_time(START + 3_600 + WINDOW);
    env.resolve(market, &keys).unwrap();
    let m: Market = env.read(&market);
    assert_eq!(m.status, STATUS_VOID);

    let before = env.lamports(&alice.pubkey());
    env.claim(&alice, market).unwrap();
    assert!(env.lamports(&alice.pubkey()) >= before + SOL - SOL / 100);
}

#[test]
fn binary_market_settles_on_majority_of_humans() {
    let mut env = Env::new();
    let humans: Vec<Keypair> = (0..3).map(|_| env.register(REPORTER_HUMAN, MIN_STAKE)).collect();
    let sensor = env.register(REPORTER_SENSOR, MIN_STAKE);
    let creator = env.funded(5);
    let market = env.create_market(&creator, 2, KIND_BINARY, 0, 3);
    let alice = env.funded(10);
    let bob = env.funded(10);
    env.bet(&alice, market, SOL, false).unwrap();
    env.bet(&bob, market, SOL, true).unwrap();

    env.set_time(START + 3_700);
    assert!(env.report(&sensor, market, 1).is_err(), "sensors cannot answer binary markets");
    assert!(env.report(&humans[0], market, 2).is_err(), "binary value must be 0/1");
    env.report(&humans[0], market, 0).unwrap();
    env.report(&humans[1], market, 0).unwrap();
    env.report(&humans[2], market, 1).unwrap();

    let keys: Vec<Pubkey> = humans.iter().map(|k| k.pubkey()).collect();
    env.resolve(market, &keys).unwrap();
    let m: Market = env.read(&market);
    assert_eq!(m.status, STATUS_RESOLVED);
    assert_eq!(m.outcome, Some(false));
    let minority: Reporter = env.read(&reporter_pda(&keys[2]));
    assert!(minority.slashed > 0);
    env.claim(&alice, market).unwrap();
    assert!(env.claim(&bob, market).is_err());
}

#[test]
fn rejects_low_stake_and_wrong_cell() {
    let mut env = Env::new();
    let owner = env.funded(5);
    let res = env.send(
        ix(
            accounts::RegisterReporter {
                owner: owner.pubkey(),
                config: config_pda(),
                reporter: reporter_pda(&owner.pubkey()),
                system_program: system_program::ID,
            },
            instruction::RegisterReporter { kind: REPORTER_SENSOR, cell: CELL, stake: MIN_STAKE - 1 },
        ),
        &[],
        Some(&owner),
    );
    assert!(res.is_err());

    // A station in another cell cannot report on this market.
    let far = env.funded(5);
    env.send(
        ix(
            accounts::RegisterReporter {
                owner: far.pubkey(),
                config: config_pda(),
                reporter: reporter_pda(&far.pubkey()),
                system_program: system_program::ID,
            },
            instruction::RegisterReporter { kind: REPORTER_SENSOR, cell: CELL + 1, stake: MIN_STAKE },
        ),
        &[],
        Some(&far),
    )
    .unwrap();
    let creator = env.funded(5);
    let market = env.create_market(&creator, 3, KIND_NUMERIC, 15_000, 1);
    env.set_time(START + 3_600);
    assert!(env.report(&far, market, 15_000).is_err());
}

fn request_pda(requester: &Pubkey, id: u64) -> Pubkey {
    Pubkey::find_program_address(&[b"request", requester.as_ref(), &id.to_le_bytes()], &PROGRAM_ID).0
}

impl Env {
    fn create_request(&mut self, requester: &Keypair, id: u64, bounty: u64, k: u8) -> Result<Pubkey, String> {
        let request = request_pda(&requester.pubkey(), id);
        self.send(
            ix(
                accounts::CreateRequest { requester: requester.pubkey(), request, system_program: system_program::ID },
                instruction::CreateRequest {
                    request_id: id,
                    question: "Is the cafe at 41 Rue Oberkampf open right now?".to_string(),
                    cell: CELL,
                    bounty,
                    k,
                    deadline: START + 900,
                },
            ),
            &[],
            Some(requester),
        )
        .map(|_| request)
    }

    fn answer(&mut self, owner: &Keypair, request: Pubkey, yes: bool) -> Result<(), String> {
        self.send(
            ix(
                accounts::AnswerRequest { owner: owner.pubkey(), reporter: reporter_pda(&owner.pubkey()), request },
                instruction::AnswerRequest { yes, proof: [7u8; 32] },
            ),
            &[],
            Some(owner),
        )
    }

    fn finalize(&mut self, request: Pubkey, requester: &Pubkey, reporters: &[Pubkey]) -> Result<(), String> {
        let mut ix = ix(
            accounts::FinalizeRequest {
                cranker: self.admin.pubkey(),
                request,
                requester: *requester,
                reward_pool: pool_pda(),
            },
            instruction::FinalizeRequest {},
        );
        ix.accounts.extend(reporters.iter().map(|k| AccountMeta::new(reporter_pda(k), false)));
        self.send(ix, &[], None)
    }
}

#[test]
fn request_bounty_goes_to_majority() {
    let mut env = Env::new();
    let humans: Vec<Keypair> = (0..3).map(|_| env.register(REPORTER_HUMAN, MIN_STAKE)).collect();
    let sensor = env.register(REPORTER_SENSOR, MIN_STAKE);
    let agent = env.funded(5);
    let bounty = SOL / 10;

    assert!(env.create_request(&agent, 9, bounty, 2).is_err(), "k must be odd");
    let request = env.create_request(&agent, 1, bounty, 3).unwrap();

    assert!(env.answer(&sensor, request, true).is_err(), "sensors cannot answer");
    env.answer(&humans[0], request, true).unwrap();
    assert!(env.answer(&humans[0], request, true).is_err(), "one answer per reporter");
    let keys: Vec<Pubkey> = humans.iter().map(|k| k.pubkey()).collect();
    assert!(env.finalize(request, &agent.pubkey(), &keys[..1]).is_err(), "not enough answers yet");
    env.answer(&humans[1], request, true).unwrap();
    env.answer(&humans[2], request, false).unwrap();

    let wrong_requester = Keypair::new().pubkey();
    assert!(env.finalize(request, &wrong_requester, &keys).is_err(), "requester must match");
    env.finalize(request, &agent.pubkey(), &keys).unwrap();

    let r: Request = env.read(&request);
    assert_eq!(r.status, REQUEST_FINALIZED);
    assert_eq!(r.outcome, Some(true));
    let winner: Reporter = env.read(&reporter_pda(&keys[0]));
    assert_eq!(winner.rewards_owed, bounty / 2);
    let loser: Reporter = env.read(&reporter_pda(&keys[2]));
    assert_eq!(loser.rewards_owed, 0);
    assert_eq!(loser.reports, 1);

    let before = env.lamports(&keys[1]);
    env.claim_rewards(&humans[1]).unwrap();
    assert!(env.lamports(&keys[1]) > before + bounty / 2 - SOL / 1000);
}

#[test]
fn expired_request_refunds_requester() {
    let mut env = Env::new();
    let human = env.register(REPORTER_HUMAN, MIN_STAKE);
    let agent = env.funded(5);
    let bounty = SOL / 10;
    let request = env.create_request(&agent, 2, bounty, 3).unwrap();
    env.answer(&human, request, true).unwrap();

    env.set_time(START + 900);
    assert!(env.answer(&human, request, true).is_err(), "deadline passed");
    let before = env.lamports(&agent.pubkey());
    env.finalize(request, &agent.pubkey(), &[]).unwrap();
    let r: Request = env.read(&request);
    assert_eq!(r.status, REQUEST_EXPIRED);
    assert_eq!(env.lamports(&agent.pubkey()), before + bounty);
}

#[test]
fn stake_loan_is_repaid_from_rewards() {
    let mut env = Env::new();
    // An LP funds the vault.
    let lp = env.funded(5);
    env.send(
        ix(
            accounts::DepositLp { owner: lp.pubkey(), vault: vault_pda(), lp_position: lp_pda(&lp.pubkey()), system_program: system_program::ID },
            instruction::DepositLp { amount: SOL },
        ),
        &[],
        Some(&lp),
    )
    .unwrap();

    // A new human reporter joins with a stake financed by the vault; 50% of rewards repay it.
    let newbie = env.funded(1);
    let newbie_reporter = reporter_pda(&newbie.pubkey());
    let loan = loan_pda(&newbie_reporter);
    let join = |share_bps: u16| {
        ix(
            accounts::RegisterWithLoan {
                owner: newbie.pubkey(),
                config: config_pda(),
                vault: vault_pda(),
                reporter: newbie_reporter,
                loan,
                system_program: system_program::ID,
            },
            instruction::RegisterWithLoan { kind: REPORTER_HUMAN, cell: CELL, share_bps },
        )
    };
    assert!(env.send(join(500), &[], Some(&newbie)).is_err(), "share below 10%");
    env.send(join(5_000), &[], Some(&newbie)).unwrap();
    let r: Reporter = env.read(&newbie_reporter);
    assert_eq!(r.stake, MIN_STAKE);
    let v: CreditVault = env.read(&vault_pda());
    assert_eq!(v.outstanding, MIN_STAKE);

    // It earns a bounty with two other humans.
    let others: Vec<Keypair> = (0..2).map(|_| env.register(REPORTER_HUMAN, MIN_STAKE)).collect();
    let agent = env.funded(5);
    let bounty = SOL / 10;
    let request = env.create_request(&agent, 1, bounty, 3).unwrap();
    env.answer(&newbie, request, true).unwrap();
    env.answer(&others[0], request, true).unwrap();
    env.answer(&others[1], request, true).unwrap();
    let keys = vec![newbie.pubkey(), others[0].pubkey(), others[1].pubkey()];
    env.finalize(request, &agent.pubkey(), &keys).unwrap();

    // Claiming sends half to the vault (capped at what is still owed), the rest to the reporter.
    let earned = bounty / 3;
    let vault_before = env.lamports(&vault_pda());
    env.claim_rewards(&newbie).unwrap();
    let repay = (earned / 2).min(MIN_STAKE);
    let l: Loan = env.read(&loan);
    assert_eq!(l.repaid, repay);
    assert_eq!(env.lamports(&vault_pda()), vault_before + repay);
    let v: CreditVault = env.read(&vault_pda());
    assert_eq!(v.outstanding, MIN_STAKE - repay);

    // A reporter without a loan still claims in full (empty loan PDA).
    let before = env.lamports(&others[0].pubkey());
    env.claim_rewards(&others[0]).unwrap();
    assert!(env.lamports(&others[0].pubkey()) > before + earned - SOL / 1000);
}

// ---- Device-signed reports ----------------------------------------------------

fn device_pda(reporter: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"device", reporter.as_ref()], &PROGRAM_ID).0
}

/// Ed25519 precompile instruction with pubkey, signature and message all inside its own data.
fn ed25519_ix(key: &ed25519_dalek::SigningKey, message: &[u8]) -> Instruction {
    use ed25519_dalek::Signer as _;
    let sig = key.sign(message).to_bytes();
    let pk = key.verifying_key().to_bytes();
    let (pk_off, sig_off, msg_off) = (16u16, 48u16, 112u16);
    let mut data = vec![1u8, 0u8];
    for v in [sig_off, u16::MAX, pk_off, u16::MAX, msg_off, message.len() as u16, u16::MAX] {
        data.extend_from_slice(&v.to_le_bytes());
    }
    data.extend_from_slice(&pk);
    data.extend_from_slice(&sig);
    data.extend_from_slice(message);
    Instruction {
        program_id: "Ed25519SigVerify111111111111111111111111111".parse().unwrap(),
        accounts: vec![],
        data,
    }
}

fn signed_report_ix(relayer: &Pubkey, owner: &Pubkey, market: Pubkey, value: i64) -> Instruction {
    let reporter = reporter_pda(owner);
    ix(
        accounts::SubmitSignedReport {
            relayer: *relayer,
            config: config_pda(),
            reporter,
            device: device_pda(&reporter),
            market,
            instructions: solana_instructions_sysvar::ID,
        },
        instruction::SubmitSignedReport { value },
    )
}

impl Env {
    fn send_many(&mut self, ixs: &[Instruction], payer: &Keypair) -> Result<(), String> {
        self.svm.expire_blockhash();
        let tx = Transaction::new_signed_with_payer(ixs, Some(&payer.pubkey()), &[payer], self.svm.latest_blockhash());
        self.svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
    }

    fn register_device(&mut self, owner: &Keypair, device: &ed25519_dalek::SigningKey) {
        let reporter = reporter_pda(&owner.pubkey());
        self.send(
            ix(
                accounts::RegisterDevice {
                    owner: owner.pubkey(),
                    reporter,
                    device: device_pda(&reporter),
                    system_program: system_program::ID,
                },
                instruction::RegisterDevice { device: Pubkey::new_from_array(device.verifying_key().to_bytes()) },
            ),
            &[],
            Some(owner),
        )
        .unwrap();
    }
}

#[test]
fn relayer_submits_device_signed_reports() {
    let mut env = Env::new();
    let station = env.register(REPORTER_SENSOR, MIN_STAKE);
    let device = ed25519_dalek::SigningKey::from_bytes(&[42u8; 32]);
    env.register_device(&station, &device);

    let creator = env.funded(5);
    let market = env.create_market(&creator, 11, KIND_NUMERIC, 15_000, 1);
    let other = env.create_market(&creator, 12, KIND_NUMERIC, 15_000, 1);
    env.set_time(START + 3_600);

    // The relayer is a stranger with SOL; the station owner never signs.
    let relayer = env.funded(1);
    let value = 15_300i64;

    // No signature instruction: rejected.
    assert!(env.send_many(&[signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value)], &relayer).is_err());

    // Signed by a different key: rejected.
    let impostor = ed25519_dalek::SigningKey::from_bytes(&[7u8; 32]);
    let msg = crate::report_message(&market, value);
    assert!(env
        .send_many(&[ed25519_ix(&impostor, &msg), signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value)], &relayer)
        .is_err());

    // A signature for another market cannot be replayed here.
    let other_msg = crate::report_message(&other, value);
    assert!(env
        .send_many(&[ed25519_ix(&device, &other_msg), signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value)], &relayer)
        .is_err());

    // A different value than the one signed: rejected.
    assert!(env
        .send_many(&[ed25519_ix(&device, &msg), signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value + 1)], &relayer)
        .is_err());

    // Correct device signature: accepted, and counted on the device.
    env.send_many(&[ed25519_ix(&device, &msg), signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value)], &relayer)
        .unwrap();
    let m: Market = env.read(&market);
    assert_eq!(m.reports.len(), 1);
    assert_eq!(m.reports[0].value, value);
    let d: Device = env.read(&device_pda(&reporter_pda(&station.pubkey())));
    assert_eq!(d.reports, 1);

    // Same reading again: duplicate.
    assert!(env
        .send_many(&[ed25519_ix(&device, &msg), signed_report_ix(&relayer.pubkey(), &station.pubkey(), market, value)], &relayer)
        .is_err());
}
