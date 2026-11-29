use anchor_lang::prelude::*;

pub const MAX_QUESTION_LEN: usize = 120;
pub const MAX_REPORTS: usize = 8;
pub const BPS: u64 = 10_000;

pub const KIND_NUMERIC: u8 = 0;
pub const KIND_BINARY: u8 = 1;

pub const REPORTER_SENSOR: u8 = 0;
pub const REPORTER_HUMAN: u8 = 1;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_RESOLVED: u8 = 1;
pub const STATUS_VOID: u8 = 2;

pub const MAX_ANSWERS: usize = 5;
pub const REQUEST_OPEN: u8 = 0;
pub const REQUEST_FINALIZED: u8 = 1;
pub const REQUEST_EXPIRED: u8 = 2;

/// Protocol parameters. One per program.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Fee taken from the total pool of a resolved market, paid to accurate reporters.
    pub fee_bps: u16,
    /// Share of an inaccurate reporter's stake moved to the reward pool.
    pub slash_bps: u16,
    /// Minimum stake (lamports) to register as a reporter.
    pub min_stake: u64,
    /// Seconds after a market closes during which reports are accepted.
    pub report_window: i64,
    /// Max distance from the median (in milli-units) for a numeric report to count as accurate.
    pub tolerance_milli: i64,
    pub bump: u8,
}

/// Holds market fees and slashed stake until reporters claim them.
#[account]
#[derive(InitSpace)]
pub struct RewardPool {
    pub total_in: u64,
    pub total_out: u64,
    pub bump: u8,
}

/// A sensor station or a person who reports readings. The stake lives in this account.
#[account]
#[derive(InitSpace)]
pub struct Reporter {
    pub owner: Pubkey,
    pub kind: u8,
    /// H3 cell index (resolution 7) the reporter covers.
    pub cell: u64,
    pub stake: u64,
    pub reports: u32,
    pub correct: u32,
    pub rewards_owed: u64,
    pub slashed: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, Debug, PartialEq)]
pub struct ReportEntry {
    /// Reporter PDA (not the owner wallet).
    pub reporter: Pubkey,
    /// Numeric: reading in milli-units (e.g. 15300 = 15.3 °C). Binary: 1 = yes, 0 = no.
    pub value: i64,
}

/// Binary YES/NO market, parimutuel pools in SOL.
/// Pool and position logic adapted from the Solana Foundation bootcamp
/// (solana-bootcamp-2026/11-prediction-market, MIT).
#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub market_id: u64,
    #[max_len(MAX_QUESTION_LEN)]
    pub question: String,
    pub kind: u8,
    pub cell: u64,
    /// Numeric markets: YES wins if median > threshold (cmp_gt) or median < threshold (!cmp_gt).
    pub threshold: i64,
    pub cmp_gt: bool,
    pub close_ts: i64,
    pub min_reports: u8,
    pub yes_pool: u64,
    pub no_pool: u64,
    pub status: u8,
    pub outcome: Option<bool>,
    /// Median (numeric) or yes-count (binary) the market settled on.
    pub resolved_value: i64,
    /// Lamports moved to the reward pool on resolution.
    pub fee: u64,
    #[max_len(MAX_REPORTS)]
    pub reports: Vec<ReportEntry>,
    pub bump: u8,
    /// Max distance from the median (milli-units) for a report to count as accurate on this market.
    /// 0 means the config default. Kept last so markets created before this field still decode
    /// (their spare space is zeros, which reads as 0).
    pub tolerance_milli: i64,
}

impl Market {
    /// Tolerance this market settles with.
    pub fn tolerance(&self, config: &Config) -> i64 {
        if self.tolerance_milli > 0 { self.tolerance_milli } else { config.tolerance_milli }
    }

    pub fn total_pool(&self) -> Option<u64> {
        self.yes_pool.checked_add(self.no_pool)
    }
}

#[account]
#[derive(InitSpace)]
pub struct UserPosition {
    pub market: Pubkey,
    pub user: Pubkey,
    pub yes_amount: u64,
    pub no_amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, Debug, PartialEq)]
pub struct AnswerEntry {
    /// Reporter PDA of the human who answered.
    pub reporter: Pubkey,
    pub yes: bool,
    /// SHA-256 of the evidence (photo + location + timestamp) kept off-chain.
    pub proof: [u8; 32],
}

/// A one-off verification an agent (or anyone) pays for: "Is the café at X open right now?"
/// The bounty is split among the majority answer once `k` humans in the cell have answered.
#[account]
#[derive(InitSpace)]
pub struct Request {
    pub requester: Pubkey,
    pub request_id: u64,
    #[max_len(MAX_QUESTION_LEN)]
    pub question: String,
    pub cell: u64,
    pub bounty: u64,
    pub k: u8,
    pub deadline: i64,
    pub status: u8,
    pub outcome: Option<bool>,
    #[max_len(MAX_ANSWERS)]
    pub answers: Vec<AnswerEntry>,
    pub bump: u8,
}

/// LP capital that finances reporter stakes. Holds the SOL itself.
#[account]
#[derive(InitSpace)]
pub struct CreditVault {
    pub total_deposits: u64,
    /// Principal currently lent to reporters.
    pub outstanding: u64,
    /// Principal paid back from reporter rewards.
    pub repaid: u64,
    pub loans: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub owner: Pubkey,
    pub deposited: u64,
    pub bump: u8,
}

/// A reporter's stake loan. Repaid automatically: `share_bps` of every reward claim goes to the vault
/// until `repaid == principal`.
#[account]
#[derive(InitSpace)]
pub struct Loan {
    pub reporter: Pubkey,
    pub principal: u64,
    pub repaid: u64,
    pub share_bps: u16,
    pub bump: u8,
}

/// Domain tag of the message a device signs: tag || market (32 bytes) || value (i64 LE).
pub const REPORT_MSG_TAG: &[u8; 16] = b"isobar-report-v1";

/// A station's hardware (or browser) key. The device signs readings with it; anyone can relay the
/// signed reading on-chain and pay the fee, so the device itself never needs SOL.
#[account]
#[derive(InitSpace)]
pub struct Device {
    pub reporter: Pubkey,
    pub device: Pubkey,
    pub reports: u32,
    pub last_report_ts: i64,
    pub bump: u8,
}
