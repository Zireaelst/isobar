//! isobar: prediction markets that settle on the real world.
//!
//! Markets are resolved by a quorum of staked reporters (sensor stations or people)
//! instead of a single authority. The parimutuel market core (pools, positions,
//! payout formula) is adapted from the Solana Foundation bootcamp
//! `solana-bootcamp-2026/11-prediction-market` (MIT) and upgraded to Anchor 1.x.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

mod errors;
pub mod state;

#[cfg(test)]
mod tests;

use errors::IsobarError;
use state::*;

declare_id!("2wMTgambE1cqhGPUQiC4gMoPCNr25AVofUaqWehMnycy");

#[program]
pub mod isobar {
    use super::*;

    /// Create the protocol config and the reward pool. Called once.
    pub fn init_config(
        ctx: Context<InitConfig>,
        fee_bps: u16,
        slash_bps: u16,
        min_stake: u64,
        report_window: i64,
        tolerance_milli: i64,
    ) -> Result<()> {
        require!(
            (fee_bps as u64) <= BPS && (slash_bps as u64) <= BPS && report_window > 0 && tolerance_milli >= 0,
            IsobarError::InvalidConfig
        );
        let config = &mut ctx.accounts.config;
        config.admin = ctx.accounts.admin.key();
        config.fee_bps = fee_bps;
        config.slash_bps = slash_bps;
        config.min_stake = min_stake;
        config.report_window = report_window;
        config.tolerance_milli = tolerance_milli;
        config.bump = ctx.bumps.config;

        let pool = &mut ctx.accounts.reward_pool;
        pool.total_in = 0;
        pool.total_out = 0;
        pool.bump = ctx.bumps.reward_pool;
        Ok(())
    }

    /// Register a sensor or human reporter for one cell and lock its stake.
    pub fn register_reporter(ctx: Context<RegisterReporter>, kind: u8, cell: u64, stake: u64) -> Result<()> {
        require!(kind == REPORTER_SENSOR || kind == REPORTER_HUMAN, IsobarError::InvalidKind);
        require!(stake >= ctx.accounts.config.min_stake, IsobarError::StakeTooLow);

        transfer(
            CpiContext::new(
                System::id(),
                Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.reporter.to_account_info(),
                },
            ),
            stake,
        )?;

        let reporter = &mut ctx.accounts.reporter;
        reporter.owner = ctx.accounts.owner.key();
        reporter.kind = kind;
        reporter.cell = cell;
        reporter.stake = stake;
        reporter.reports = 0;
        reporter.correct = 0;
        reporter.rewards_owed = 0;
        reporter.slashed = 0;
        reporter.bump = ctx.bumps.reporter;
        Ok(())
    }

    /// Open a market. Numeric markets compare the median reading with `threshold`;
    /// binary markets settle on the majority answer of human reporters.
    /// `tolerance_milli` is how far from the median a numeric report may be before it is slashed;
    /// 0 uses the config default. Real stations spread over a cell differ by a few degrees, so a
    /// market fed by them needs a wider band than one fed by calibrated hardware.
    #[allow(clippy::too_many_arguments)]
    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: u64,
        question: String,
        kind: u8,
        cell: u64,
        threshold: i64,
        cmp_gt: bool,
        close_ts: i64,
        min_reports: u8,
        tolerance_milli: i64,
    ) -> Result<()> {
        require!(question.len() <= MAX_QUESTION_LEN, IsobarError::QuestionTooLong);
        require!(tolerance_milli >= 0, IsobarError::InvalidTolerance);
        require!(kind == KIND_NUMERIC || kind == KIND_BINARY, IsobarError::InvalidKind);
        require!(
            min_reports >= 1 && (min_reports as usize) <= MAX_REPORTS,
            IsobarError::InvalidMinReports
        );
        require!(close_ts > Clock::get()?.unix_timestamp, IsobarError::CloseTimeInPast);

        let market = &mut ctx.accounts.market;
        market.creator = ctx.accounts.creator.key();
        market.market_id = market_id;
        market.question = question;
        market.kind = kind;
        market.cell = cell;
        market.threshold = threshold;
        market.cmp_gt = cmp_gt;
        market.close_ts = close_ts;
        market.min_reports = min_reports;
        market.yes_pool = 0;
        market.no_pool = 0;
        market.status = STATUS_OPEN;
        market.outcome = None;
        market.resolved_value = 0;
        market.fee = 0;
        market.reports = Vec::new();
        market.bump = ctx.bumps.market;
        market.tolerance_milli = tolerance_milli;
        Ok(())
    }

    /// Buy YES or NO with SOL before the market closes.
    pub fn place_bet(ctx: Context<PlaceBet>, amount: u64, bet_yes: bool) -> Result<()> {
        require!(amount > 0, IsobarError::InvalidBetAmount);
        let market = &ctx.accounts.market;
        require!(market.status == STATUS_OPEN, IsobarError::MarketNotOpen);
        require!(Clock::get()?.unix_timestamp < market.close_ts, IsobarError::BettingClosed);

        transfer(
            CpiContext::new(
                System::id(),
                Transfer {
                    from: ctx.accounts.user.to_account_info(),
                    to: ctx.accounts.market.to_account_info(),
                },
            ),
            amount,
        )?;

        let market = &mut ctx.accounts.market;
        if bet_yes {
            market.yes_pool = market.yes_pool.checked_add(amount).ok_or(IsobarError::Overflow)?;
        } else {
            market.no_pool = market.no_pool.checked_add(amount).ok_or(IsobarError::Overflow)?;
        }

        let position = &mut ctx.accounts.user_position;
        if position.market == Pubkey::default() {
            position.market = market.key();
            position.user = ctx.accounts.user.key();
            position.bump = ctx.bumps.user_position;
        }
        if bet_yes {
            position.yes_amount = position.yes_amount.checked_add(amount).ok_or(IsobarError::Overflow)?;
        } else {
            position.no_amount = position.no_amount.checked_add(amount).ok_or(IsobarError::Overflow)?;
        }
        Ok(())
    }

    /// A reporter submits its reading after the market closes, inside the report window.
    pub fn submit_report(ctx: Context<SubmitReport>, value: i64) -> Result<()> {
        let window = ctx.accounts.config.report_window;
        let reporter_key = ctx.accounts.reporter.key();
        record_report(&ctx.accounts.reporter, reporter_key, &mut ctx.accounts.market, window, value)
    }

    /// Register the station's device key (hardware or browser). Its signed readings can then be
    /// relayed by anyone with `submit_signed_report`.
    pub fn register_device(ctx: Context<RegisterDevice>, device: Pubkey) -> Result<()> {
        let d = &mut ctx.accounts.device;
        d.reporter = ctx.accounts.reporter.key();
        d.device = device;
        d.reports = 0;
        d.last_report_ts = 0;
        d.bump = ctx.bumps.device;
        Ok(())
    }

    /// Gasless reporting: a relayer submits a reading signed by the station's device key.
    /// The transaction must carry an Ed25519 signature-verify instruction immediately before this one,
    /// over `REPORT_MSG_TAG || market || value`, signed by `device.device`.
    pub fn submit_signed_report(ctx: Context<SubmitSignedReport>, value: i64) -> Result<()> {
        let market_key = ctx.accounts.market.key();
        verify_device_signature(
            &ctx.accounts.instructions.to_account_info(),
            &ctx.accounts.device.device,
            &report_message(&market_key, value),
        )?;
        let window = ctx.accounts.config.report_window;
        let reporter_key = ctx.accounts.reporter.key();
        record_report(&ctx.accounts.reporter, reporter_key, &mut ctx.accounts.market, window, value)?;
        let d = &mut ctx.accounts.device;
        d.reports = d.reports.saturating_add(1);
        d.last_report_ts = Clock::get()?.unix_timestamp;
        Ok(())
    }

    /// Anyone can settle a market once enough reports are in.
    ///
    /// Numeric: YES/NO from the median vs. threshold; reports further than the market's tolerance
    /// from the median are slashed. Binary: majority vote; minority is slashed; a tie voids.
    /// The fee plus slashed stake are split equally among accurate reporters.
    /// If the window ends without `min_reports`, or nobody bet on the winning side, the market voids
    /// and every bettor can take their stake back.
    ///
    /// `remaining_accounts` must be the reporter PDAs, writable, in the order of `market.reports`.
    pub fn resolve_market<'info>(ctx: Context<'info, ResolveMarket<'info>>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let config = &ctx.accounts.config;
        let market = &mut ctx.accounts.market;
        require!(market.status == STATUS_OPEN, IsobarError::MarketNotOpen);
        require!(now >= market.close_ts, IsobarError::ResolutionTooEarly);

        let count = market.reports.len();
        if count < market.min_reports as usize {
            require!(
                now >= market.close_ts.saturating_add(config.report_window),
                IsobarError::ResolutionTooEarly
            );
            market.status = STATUS_VOID;
            return Ok(());
        }

        // 1. Decide the outcome and which reports were accurate.
        let values: Vec<i64> = market.reports.iter().map(|r| r.value).collect();
        let (outcome, settled_value, accurate): (Option<bool>, i64, Vec<bool>) = if market.kind == KIND_NUMERIC {
            let m = median(&values);
            let yes = if market.cmp_gt { m > market.threshold } else { m < market.threshold };
            let tol = market.tolerance(config);
            let acc = values.iter().map(|v| (v - m).abs() <= tol).collect();
            (Some(yes), m, acc)
        } else {
            let yes_votes = values.iter().filter(|v| **v == 1).count();
            let no_votes = count - yes_votes;
            if yes_votes == no_votes {
                (None, yes_votes as i64, vec![true; count])
            } else {
                let yes = yes_votes > no_votes;
                let acc = values.iter().map(|v| (*v == 1) == yes).collect();
                (Some(yes), yes_votes as i64, acc)
            }
        };
        market.resolved_value = settled_value;

        require!(ctx.remaining_accounts.len() == count, IsobarError::ReporterAccountsMismatch);

        // 2. Market fee (only when there is a winning side with bets and a real outcome).
        let total = market.total_pool().ok_or(IsobarError::Overflow)?;
        let winning_pool = match outcome {
            Some(true) => market.yes_pool,
            Some(false) => market.no_pool,
            None => 0,
        };
        let mut distributable: u64 = 0;
        if outcome.is_some() && winning_pool > 0 {
            let fee = (total as u128)
                .checked_mul(config.fee_bps as u128)
                .ok_or(IsobarError::Overflow)?
                .checked_div(BPS as u128)
                .ok_or(IsobarError::Overflow)? as u64;
            move_lamports(&market.to_account_info(), &ctx.accounts.reward_pool.to_account_info(), fee)?;
            market.fee = fee;
            market.status = STATUS_RESOLVED;
            market.outcome = outcome;
            distributable = fee;
        } else {
            market.status = STATUS_VOID;
            market.outcome = outcome;
        }

        // 3. Slash inaccurate reporters and update stats.
        let pool_info = ctx.accounts.reward_pool.to_account_info();
        let mut accurate_count: u64 = 0;
        for (i, info) in ctx.remaining_accounts.iter().enumerate() {
            require!(info.key() == market.reports[i].reporter, IsobarError::ReporterAccountsMismatch);
            let mut reporter: Account<'info, Reporter> = Account::try_from(info)?;
            reporter.reports = reporter.reports.saturating_add(1);
            if accurate[i] {
                reporter.correct = reporter.correct.saturating_add(1);
                accurate_count += 1;
            } else {
                let slash = (reporter.stake as u128)
                    .checked_mul(config.slash_bps as u128)
                    .ok_or(IsobarError::Overflow)?
                    .checked_div(BPS as u128)
                    .ok_or(IsobarError::Overflow)? as u64;
                reporter.stake = reporter.stake.checked_sub(slash).ok_or(IsobarError::Overflow)?;
                reporter.slashed = reporter.slashed.checked_add(slash).ok_or(IsobarError::Overflow)?;
                move_lamports(info, &pool_info, slash)?;
                distributable = distributable.checked_add(slash).ok_or(IsobarError::Overflow)?;
            }
            reporter.exit(&crate::ID)?;
        }

        // 4. Credit accurate reporters with an equal share.
        if accurate_count > 0 && distributable > 0 {
            let share = distributable / accurate_count;
            for (i, info) in ctx.remaining_accounts.iter().enumerate() {
                if accurate[i] {
                    let mut reporter: Account<'info, Reporter> = Account::try_from(info)?;
                    reporter.rewards_owed = reporter.rewards_owed.checked_add(share).ok_or(IsobarError::Overflow)?;
                    reporter.exit(&crate::ID)?;
                }
            }
        }
        let pool = &mut ctx.accounts.reward_pool;
        pool.total_in = pool.total_in.checked_add(distributable).ok_or(IsobarError::Overflow)?;
        Ok(())
    }

    /// Winners take their share of the pool after the fee. On a void market, everyone takes their bets back.
    pub fn claim_winnings(ctx: Context<ClaimWinnings>) -> Result<()> {
        let market = &ctx.accounts.market;
        let position = &ctx.accounts.user_position;
        require!(!position.claimed, IsobarError::AlreadyClaimed);

        let payout = match market.status {
            STATUS_VOID => position.yes_amount.checked_add(position.no_amount).ok_or(IsobarError::Overflow)?,
            STATUS_RESOLVED => {
                let yes_won = market.outcome == Some(true);
                let (user_bet, winning_pool) = if yes_won {
                    (position.yes_amount, market.yes_pool)
                } else {
                    (position.no_amount, market.no_pool)
                };
                if user_bet == 0 {
                    0
                } else {
                    let net_pool = market
                        .total_pool()
                        .ok_or(IsobarError::Overflow)?
                        .checked_sub(market.fee)
                        .ok_or(IsobarError::Overflow)?;
                    ((user_bet as u128)
                        .checked_mul(net_pool as u128)
                        .ok_or(IsobarError::Overflow)?
                        .checked_div(winning_pool as u128)
                        .ok_or(IsobarError::Overflow)?) as u64
                }
            }
            _ => return err!(IsobarError::NotSettled),
        };
        require!(payout > 0, IsobarError::NothingToClaim);

        move_lamports(
            &ctx.accounts.market.to_account_info(),
            &ctx.accounts.user.to_account_info(),
            payout,
        )?;
        ctx.accounts.user_position.claimed = true;
        Ok(())
    }

    /// A reporter withdraws the fees, bounties and slashed stake it earned. If the reporter has a stake
    /// loan, `share_bps` of the claim goes to the credit vault first, until the loan is repaid.
    pub fn claim_rewards(ctx: Context<ClaimRewards>) -> Result<()> {
        let amount = ctx.accounts.reporter.rewards_owed;
        require!(amount > 0, IsobarError::NothingToClaim);

        let mut repay: u64 = 0;
        let loan_info = ctx.accounts.loan.to_account_info();
        if loan_info.owner == &crate::ID && !loan_info.data_is_empty() {
            let mut loan = Loan::try_deserialize(&mut &loan_info.try_borrow_data()?[..])?;
            let outstanding = loan.principal.saturating_sub(loan.repaid);
            if outstanding > 0 {
                let share = (amount as u128)
                    .checked_mul(loan.share_bps as u128)
                    .ok_or(IsobarError::Overflow)?
                    .checked_div(BPS as u128)
                    .ok_or(IsobarError::Overflow)? as u64;
                repay = share.min(outstanding);
                loan.repaid = loan.repaid.checked_add(repay).ok_or(IsobarError::Overflow)?;
                loan.try_serialize(&mut &mut loan_info.try_borrow_mut_data()?[..])?;
                let vault = &mut ctx.accounts.vault;
                vault.repaid = vault.repaid.checked_add(repay).ok_or(IsobarError::Overflow)?;
                vault.outstanding = vault.outstanding.saturating_sub(repay);
            }
        }

        let pool_info = ctx.accounts.reward_pool.to_account_info();
        move_lamports(&pool_info, &ctx.accounts.vault.to_account_info(), repay)?;
        move_lamports(&pool_info, &ctx.accounts.owner.to_account_info(), amount - repay)?;
        ctx.accounts.reporter.rewards_owed = 0;
        let pool = &mut ctx.accounts.reward_pool;
        pool.total_out = pool.total_out.checked_add(amount).ok_or(IsobarError::Overflow)?;
        Ok(())
    }

    /// Admin: create the credit vault that LPs fund.
    pub fn init_vault(ctx: Context<InitVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.total_deposits = 0;
        vault.outstanding = 0;
        vault.repaid = 0;
        vault.loans = 0;
        vault.bump = ctx.bumps.vault;
        Ok(())
    }

    /// An LP adds SOL to the credit vault.
    pub fn deposit_lp(ctx: Context<DepositLp>, amount: u64) -> Result<()> {
        require!(amount > 0, IsobarError::InvalidAmount);
        transfer(
            CpiContext::new(
                System::id(),
                Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                },
            ),
            amount,
        )?;
        let vault = &mut ctx.accounts.vault;
        vault.total_deposits = vault.total_deposits.checked_add(amount).ok_or(IsobarError::Overflow)?;
        let lp = &mut ctx.accounts.lp_position;
        if lp.owner == Pubkey::default() {
            lp.owner = ctx.accounts.owner.key();
            lp.bump = ctx.bumps.lp_position;
        }
        lp.deposited = lp.deposited.checked_add(amount).ok_or(IsobarError::Overflow)?;
        Ok(())
    }

    /// Register as a reporter with the minimum stake financed by the credit vault.
    /// The owner pays only account rent; `share_bps` of future rewards repays the loan.
    pub fn register_with_loan(ctx: Context<RegisterWithLoan>, kind: u8, cell: u64, share_bps: u16) -> Result<()> {
        require!(kind == REPORTER_SENSOR || kind == REPORTER_HUMAN, IsobarError::InvalidKind);
        require!((1_000..=10_000).contains(&share_bps), IsobarError::InvalidShare);
        let stake = ctx.accounts.config.min_stake;
        move_lamports(
            &ctx.accounts.vault.to_account_info(),
            &ctx.accounts.reporter.to_account_info(),
            stake,
        )?;

        let reporter = &mut ctx.accounts.reporter;
        reporter.owner = ctx.accounts.owner.key();
        reporter.kind = kind;
        reporter.cell = cell;
        reporter.stake = stake;
        reporter.reports = 0;
        reporter.correct = 0;
        reporter.rewards_owed = 0;
        reporter.slashed = 0;
        reporter.bump = ctx.bumps.reporter;

        let loan = &mut ctx.accounts.loan;
        loan.reporter = reporter.key();
        loan.principal = stake;
        loan.repaid = 0;
        loan.share_bps = share_bps;
        loan.bump = ctx.bumps.loan;

        let vault = &mut ctx.accounts.vault;
        vault.outstanding = vault.outstanding.checked_add(stake).ok_or(IsobarError::Overflow)?;
        vault.loans = vault.loans.saturating_add(1);
        Ok(())
    }

    /// Lock a bounty for a one-off real-world verification answered by `k` human reporters in `cell`.
    pub fn create_request(
        ctx: Context<CreateRequest>,
        request_id: u64,
        question: String,
        cell: u64,
        bounty: u64,
        k: u8,
        deadline: i64,
    ) -> Result<()> {
        require!(question.len() <= MAX_QUESTION_LEN, IsobarError::QuestionTooLong);
        require!(k == 1 || k == 3 || k == 5, IsobarError::InvalidK);
        require!(bounty > 0, IsobarError::InvalidBounty);
        require!(deadline > Clock::get()?.unix_timestamp, IsobarError::CloseTimeInPast);

        transfer(
            CpiContext::new(
                System::id(),
                Transfer {
                    from: ctx.accounts.requester.to_account_info(),
                    to: ctx.accounts.request.to_account_info(),
                },
            ),
            bounty,
        )?;

        let request = &mut ctx.accounts.request;
        request.requester = ctx.accounts.requester.key();
        request.request_id = request_id;
        request.question = question;
        request.cell = cell;
        request.bounty = bounty;
        request.k = k;
        request.deadline = deadline;
        request.status = REQUEST_OPEN;
        request.outcome = None;
        request.answers = Vec::new();
        request.bump = ctx.bumps.request;
        Ok(())
    }

    /// A human reporter in the request's cell answers yes/no with a hash of its evidence.
    pub fn answer_request(ctx: Context<AnswerRequest>, yes: bool, proof: [u8; 32]) -> Result<()> {
        let reporter = &ctx.accounts.reporter;
        let request = &mut ctx.accounts.request;
        require!(request.status == REQUEST_OPEN, IsobarError::RequestNotOpen);
        require!(Clock::get()?.unix_timestamp < request.deadline, IsobarError::RequestExpired);
        require!(reporter.kind == REPORTER_HUMAN, IsobarError::ReporterKindMismatch);
        require!(reporter.cell == request.cell, IsobarError::ReporterCellMismatch);
        let reporter_key = reporter.key();
        require!(
            !request.answers.iter().any(|a| a.reporter == reporter_key),
            IsobarError::DuplicateReport
        );
        require!(request.answers.len() < request.k as usize, IsobarError::RequestFull);
        request.answers.push(AnswerEntry { reporter: reporter_key, yes, proof });
        Ok(())
    }

    /// Anyone settles a request. With `k` answers the majority shares the bounty (credited as reporter
    /// rewards, paid out by `claim_rewards`). After the deadline without `k` answers the bounty goes back
    /// to the requester. `remaining_accounts` = answering reporter PDAs, writable, in answer order.
    pub fn finalize_request<'info>(ctx: Context<'info, FinalizeRequest<'info>>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let request = &mut ctx.accounts.request;
        require!(request.status == REQUEST_OPEN, IsobarError::RequestNotOpen);

        let count = request.answers.len();
        if count < request.k as usize {
            require!(now >= request.deadline, IsobarError::RequestTooEarly);
            move_lamports(
                &request.to_account_info(),
                &ctx.accounts.requester.to_account_info(),
                request.bounty,
            )?;
            request.status = REQUEST_EXPIRED;
            return Ok(());
        }

        let yes_votes = request.answers.iter().filter(|a| a.yes).count();
        let outcome = yes_votes * 2 > count; // k is odd, so there is no tie
        let winners = if outcome { yes_votes } else { count - yes_votes } as u64;
        let share = request.bounty / winners;

        require!(ctx.remaining_accounts.len() == count, IsobarError::ReporterAccountsMismatch);
        for (i, info) in ctx.remaining_accounts.iter().enumerate() {
            require!(info.key() == request.answers[i].reporter, IsobarError::ReporterAccountsMismatch);
            let mut reporter: Account<'info, Reporter> = Account::try_from(info)?;
            reporter.reports = reporter.reports.saturating_add(1);
            if request.answers[i].yes == outcome {
                reporter.correct = reporter.correct.saturating_add(1);
                reporter.rewards_owed = reporter.rewards_owed.checked_add(share).ok_or(IsobarError::Overflow)?;
            }
            reporter.exit(&crate::ID)?;
        }

        let paid = share.checked_mul(winners).ok_or(IsobarError::Overflow)?;
        move_lamports(&request.to_account_info(), &ctx.accounts.reward_pool.to_account_info(), paid)?;
        // Rounding dust goes back to the requester.
        move_lamports(
            &request.to_account_info(),
            &ctx.accounts.requester.to_account_info(),
            request.bounty - paid,
        )?;
        request.status = REQUEST_FINALIZED;
        request.outcome = Some(outcome);
        let pool = &mut ctx.accounts.reward_pool;
        pool.total_in = pool.total_in.checked_add(paid).ok_or(IsobarError::Overflow)?;
        Ok(())
    }
}


/// Checks shared by `submit_report` and `submit_signed_report`.
fn record_report(reporter: &Reporter, reporter_key: Pubkey, market: &mut Market, window: i64, value: i64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(market.status == STATUS_OPEN, IsobarError::MarketNotOpen);
    require!(
        now >= market.close_ts && now < market.close_ts.saturating_add(window),
        IsobarError::ReportWindowClosed
    );
    let expected_kind = if market.kind == KIND_NUMERIC { REPORTER_SENSOR } else { REPORTER_HUMAN };
    require!(reporter.kind == expected_kind, IsobarError::ReporterKindMismatch);
    require!(reporter.cell == market.cell, IsobarError::ReporterCellMismatch);
    if market.kind == KIND_BINARY {
        require!(value == 0 || value == 1, IsobarError::InvalidBinaryValue);
    }
    require!(
        !market.reports.iter().any(|r| r.reporter == reporter_key),
        IsobarError::DuplicateReport
    );
    require!(market.reports.len() < MAX_REPORTS, IsobarError::TooManyReports);
    market.reports.push(ReportEntry { reporter: reporter_key, value });
    Ok(())
}

pub fn report_message(market: &Pubkey, value: i64) -> Vec<u8> {
    let mut m = Vec::with_capacity(56);
    m.extend_from_slice(REPORT_MSG_TAG);
    m.extend_from_slice(market.as_ref());
    m.extend_from_slice(&value.to_le_bytes());
    m
}

const ED25519_PROGRAM_ID: Pubkey = pubkey!("Ed25519SigVerify111111111111111111111111111");

/// The Ed25519 precompile has already verified the signature if the transaction got this far.
/// Here we check that it verified the right key over the right message, inside that same instruction.
fn verify_device_signature(instructions: &AccountInfo, device: &Pubkey, expected: &[u8]) -> Result<()> {
    use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};
    let current = load_current_index_checked(instructions).map_err(|_| IsobarError::MissingDeviceSignature)?;
    require!(current > 0, IsobarError::MissingDeviceSignature);
    let ix = load_instruction_at_checked((current - 1) as usize, instructions).map_err(|_| IsobarError::MissingDeviceSignature)?;
    require!(ix.program_id == ED25519_PROGRAM_ID, IsobarError::MissingDeviceSignature);

    let d = &ix.data;
    require!(d.len() >= 16 && d[0] == 1, IsobarError::BadDeviceSignature);
    let u16_at = |o: usize| u16::from_le_bytes([d[o], d[o + 1]]);
    let (sig_ix, pk_off, pk_ix) = (u16_at(4), u16_at(6) as usize, u16_at(8));
    let (msg_off, msg_len, msg_ix) = (u16_at(10) as usize, u16_at(12) as usize, u16_at(14));
    // All data must live inside the Ed25519 instruction itself (index u16::MAX).
    require!(sig_ix == u16::MAX && pk_ix == u16::MAX && msg_ix == u16::MAX, IsobarError::BadDeviceSignature);
    require!(d.len() >= pk_off + 32 && d.len() >= msg_off + msg_len, IsobarError::BadDeviceSignature);
    require!(&d[pk_off..pk_off + 32] == device.as_ref(), IsobarError::BadDeviceSignature);
    require!(&d[msg_off..msg_off + msg_len] == expected, IsobarError::BadDeviceSignature);
    Ok(())
}

/// Median of a non-empty slice; the mean of the two middle values for even lengths.
pub fn median(values: &[i64]) -> i64 {
    let mut v = values.to_vec();
    v.sort_unstable();
    let n = v.len();
    if n % 2 == 1 {
        v[n / 2]
    } else {
        (v[n / 2 - 1] + v[n / 2]) / 2
    }
}

/// Move lamports out of a program-owned account. The source keeps its rent-exempt balance.
fn move_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let rent_floor = Rent::get()?.minimum_balance(from.data_len());
    let remaining = from.lamports().checked_sub(amount).ok_or(IsobarError::Overflow)?;
    require!(remaining >= rent_floor, IsobarError::Overflow);
    **from.try_borrow_mut_lamports()? = remaining;
    **to.try_borrow_mut_lamports()? = to.lamports().checked_add(amount).ok_or(IsobarError::Overflow)?;
    Ok(())
}

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + RewardPool::INIT_SPACE, seeds = [b"rewards"], bump)]
    pub reward_pool: Account<'info, RewardPool>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterReporter<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = owner,
        space = 8 + Reporter::INIT_SPACE,
        seeds = [b"reporter", owner.key().as_ref()],
        bump,
    )]
    pub reporter: Account<'info, Reporter>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(market_id: u64)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", creator.key().as_ref(), &market_id.to_le_bytes()],
        bump,
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + UserPosition::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref()],
        bump,
    )]
    pub user_position: Account<'info, UserPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SubmitReport<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        seeds = [b"reporter", owner.key().as_ref()],
        bump = reporter.bump,
        has_one = owner,
    )]
    pub reporter: Account<'info, Reporter>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ResolveMarket<'info> {
    pub cranker: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"rewards"], bump = reward_pool.bump)]
    pub reward_pool: Account<'info, RewardPool>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct ClaimWinnings<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref()],
        bump = user_position.bump,
        has_one = user,
        has_one = market,
    )]
    pub user_position: Account<'info, UserPosition>,
}

#[derive(Accounts)]
pub struct ClaimRewards<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"reporter", owner.key().as_ref()],
        bump = reporter.bump,
        has_one = owner,
    )]
    pub reporter: Account<'info, Reporter>,
    #[account(mut, seeds = [b"rewards"], bump = reward_pool.bump)]
    pub reward_pool: Account<'info, RewardPool>,
    /// CHECK: the reporter's loan PDA. Always required so a loan cannot be skipped; may be empty.
    #[account(mut, seeds = [b"loan", reporter.key().as_ref()], bump)]
    pub loan: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"vault"], bump = vault.bump)]
    pub vault: Account<'info, CreditVault>,
}

#[derive(Accounts)]
pub struct InitVault<'info> {
    #[account(mut, address = config.admin @ IsobarError::Unauthorized)]
    pub admin: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + CreditVault::INIT_SPACE, seeds = [b"vault"], bump)]
    pub vault: Account<'info, CreditVault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositLp<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"vault"], bump = vault.bump)]
    pub vault: Account<'info, CreditVault>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [b"lp", owner.key().as_ref()],
        bump,
    )]
    pub lp_position: Account<'info, LpPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RegisterWithLoan<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"vault"], bump = vault.bump)]
    pub vault: Account<'info, CreditVault>,
    #[account(
        init,
        payer = owner,
        space = 8 + Reporter::INIT_SPACE,
        seeds = [b"reporter", owner.key().as_ref()],
        bump,
    )]
    pub reporter: Account<'info, Reporter>,
    #[account(
        init,
        payer = owner,
        space = 8 + Loan::INIT_SPACE,
        seeds = [b"loan", reporter.key().as_ref()],
        bump,
    )]
    pub loan: Account<'info, Loan>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(request_id: u64)]
pub struct CreateRequest<'info> {
    #[account(mut)]
    pub requester: Signer<'info>,
    #[account(
        init,
        payer = requester,
        space = 8 + Request::INIT_SPACE,
        seeds = [b"request", requester.key().as_ref(), &request_id.to_le_bytes()],
        bump,
    )]
    pub request: Account<'info, Request>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AnswerRequest<'info> {
    pub owner: Signer<'info>,
    #[account(
        seeds = [b"reporter", owner.key().as_ref()],
        bump = reporter.bump,
        has_one = owner,
    )]
    pub reporter: Account<'info, Reporter>,
    #[account(
        mut,
        seeds = [b"request", request.requester.as_ref(), &request.request_id.to_le_bytes()],
        bump = request.bump,
    )]
    pub request: Account<'info, Request>,
}

#[derive(Accounts)]
pub struct FinalizeRequest<'info> {
    pub cranker: Signer<'info>,
    #[account(
        mut,
        seeds = [b"request", request.requester.as_ref(), &request.request_id.to_le_bytes()],
        bump = request.bump,
    )]
    pub request: Account<'info, Request>,
    /// CHECK: receives refunds and rounding dust; must be the request's requester.
    #[account(mut, address = request.requester @ IsobarError::RequesterMismatch)]
    pub requester: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"rewards"], bump = reward_pool.bump)]
    pub reward_pool: Account<'info, RewardPool>,
}

#[derive(Accounts)]
pub struct RegisterDevice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [b"reporter", owner.key().as_ref()], bump = reporter.bump, has_one = owner)]
    pub reporter: Account<'info, Reporter>,
    #[account(
        init,
        payer = owner,
        space = 8 + Device::INIT_SPACE,
        seeds = [b"device", reporter.key().as_ref()],
        bump,
    )]
    pub device: Account<'info, Device>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SubmitSignedReport<'info> {
    /// Pays the fee. Does not need to be the station owner.
    pub relayer: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    pub reporter: Account<'info, Reporter>,
    #[account(mut, seeds = [b"device", reporter.key().as_ref()], bump = device.bump, has_one = reporter)]
    pub device: Account<'info, Device>,
    #[account(
        mut,
        seeds = [b"market", market.creator.as_ref(), &market.market_id.to_le_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
    /// CHECK: the instructions sysvar, checked by address.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}
